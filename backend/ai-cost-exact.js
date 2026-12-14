#!/usr/bin/env node
'use strict';
// محاسبه‌ی دقیق هزینه از روی مصرف واقعی ثبت‌شده (فایل JSONL که backend می‌نویسد).
// هیچ توکنی تخمین زده نمی‌شود: هر ردیف فقط با usage واقعی همان تماس قیمت‌گذاری می‌شود.
// ردیف‌های بدون usage یا با total مبهم شمرده و گزارش می‌شوند، ولی حدس زده نمی‌شوند.
//
// نمونه:
//   node ai-cost-exact.js --log /path/ai-usage.jsonl --in 0.30 --out 2.50 --cache 0.03 --fx 300000
//
// فلگ‌ها:
//   --log      مسیر فایل JSONL (پیش‌فرض: متغیر AI_USAGE_LOG)
//   --backend  مسیر پوشه‌ی backend برای استفاده از همان منطق قیمت‌گذاری (پیش‌فرض: /home/user/azal/backend)
//   --in       قیمت هر ۱ میلیون توکن ورودی به دلار (پیش‌فرض ۰٫۳۰)
//   --out      قیمت هر ۱ میلیون توکن خروجی (شامل تفکر، اگر جدا گزارش نشود) به دلار (پیش‌فرض ۲٫۵۰)
//   --cache    قیمت هر ۱ میلیون توکن ورودی کش‌شده به دلار (پیش‌فرض ۰٫۰۳)
//   --fx       نرخ تومان به ازای دلار (پیش‌فرض ۳۰۰٬۰۰۰ — مبنای کاربر)
//   --outdir   پوشه‌ی خروجی گزارش‌ها (پیش‌فرض: پوشه‌ی جاری)

const fs = require('fs');
const path = require('path');

function arg(name, dflt) {
  const i = process.argv.indexOf(`--${name}`);
  if (i === -1 || i + 1 >= process.argv.length) return dflt;
  return process.argv[i + 1];
}

const logFile = arg('log', process.env.AI_USAGE_LOG || '');
const backend = arg('backend', '/home/user/azal/backend');
const PRICE_IN = Number(arg('in', '0.30'));
const PRICE_OUT = Number(arg('out', '2.50'));
const PRICE_CACHE = Number(arg('cache', '0.03'));
const FX = Number(arg('fx', '300000'));
const outDir = arg('outdir', process.cwd());

if (!logFile) {
  console.error('خطا: فایل لاگ مشخص نشده. --log <path> یا متغیر AI_USAGE_LOG را تنظیم کنید.');
  process.exit(2);
}
if (![PRICE_IN, PRICE_OUT, PRICE_CACHE, FX].every((n) => Number.isFinite(n) && n >= 0)) {
  console.error('خطا: قیمت‌ها و نرخ باید عدد مثبت باشند.');
  process.exit(2);
}

const { billedFromUsage } = require(path.join(backend, 'utils', 'aiUsageMeter.js'));

const raw = fs.existsSync(logFile) ? fs.readFileSync(logFile, 'utf8') : '';
const lines = raw.split('\n').filter((l) => l.trim());

const perOp = {};
const rowsOut = [];
let badLines = 0;

function bucket(op) {
  if (!perOp[op]) {
    perOp[op] = {
      calls: 0, priced_calls: 0, provider_cost_calls: 0, formula_cost_calls: 0, missing_usage: 0, ambiguous: 0, truncated: 0,
      input_uncached: 0, input_cached: 0, output: 0, reasoning_reported: 0,
      cost_usd: 0, max_output: 0, max_cost_usd: 0,
    };
  }
  return perOp[op];
}

for (const line of lines) {
  let row;
  try { row = JSON.parse(line); } catch (_) { badLines++; continue; }
  const b = bucket(row.op || 'unknown');
  b.calls++;
  const billed = billedFromUsage(row.usage ? {
    prompt_tokens: row.usage.prompt_tokens ?? null,
    completion_tokens: row.usage.completion_tokens ?? null,
    total_tokens: row.usage.total_tokens ?? null,
    reasoning_tokens: row.usage.reasoning_tokens ?? null,
    cached_tokens: row.usage.cached_tokens ?? null,
  } : null);
  if (row.finish_reason === 'length') b.truncated++;
  if (!billed) {
    b.missing_usage++;
    rowsOut.push({ ts: row.ts, op: row.op, status: 'usage_missing' });
    continue;
  }
  if (billed.mode === 'ambiguous') b.ambiguous++;
  // اولویت با هزینه‌ای است که خود سرویس گزارش کرده؛ اگر نبود، از قیمت‌های ورودی حساب می‌شود.
  const providerCost = row.usage && typeof row.usage.provider_cost_usd === 'number' ? row.usage.provider_cost_usd : null;
  const formulaUsd = (billed.input_uncached * PRICE_IN + billed.input_cached * PRICE_CACHE + billed.output * PRICE_OUT) / 1e6;
  const usd = providerCost !== null ? providerCost : formulaUsd;
  if (providerCost !== null) b.provider_cost_calls++; else b.formula_cost_calls++;
  b.priced_calls++;
  b.input_uncached += billed.input_uncached;
  b.input_cached += billed.input_cached;
  b.output += billed.output;
  b.reasoning_reported += billed.mode === 'reasoning_reported_separately' ? billed.reasoning : 0;
  b.cost_usd += usd;
  b.max_output = Math.max(b.max_output, billed.output);
  b.max_cost_usd = Math.max(b.max_cost_usd, usd);
  rowsOut.push({ ts: row.ts, op: row.op, mode: billed.mode, finish_reason: row.finish_reason, input_uncached: billed.input_uncached, input_cached: billed.input_cached, output: billed.output, cost_usd: usd, cost_source: providerCost !== null ? 'provider' : 'formula', formula_cost_usd: formulaUsd });
}

const ops = Object.keys(perOp).sort();
let totalUsd = 0;
let totalCalls = 0;
let totalMissing = 0;
for (const op of ops) {
  totalUsd += perOp[op].cost_usd;
  totalCalls += perOp[op].calls;
  totalMissing += perOp[op].missing_usage;
}
const toman = (usd) => Math.round(usd * FX);
const f6 = (n) => n.toFixed(6);
const avg = (sum, n) => (n ? sum / n : 0);

const report = {
  generated_at: new Date().toISOString(),
  log_file: logFile,
  prices_usd_per_million: { input: PRICE_IN, output: PRICE_OUT, cached_input: PRICE_CACHE },
  fx_toman_per_usd: FX,
  total: { calls: totalCalls, usd: totalUsd, toman: toman(totalUsd), calls_without_usage: totalMissing, bad_lines: badLines },
  per_op: Object.fromEntries(ops.map((op) => {
    const b = perOp[op];
    return [op, {
      ...b,
      cost_usd: b.cost_usd,
      toman: toman(b.cost_usd),
      avg_cost_usd: avg(b.cost_usd, b.priced_calls),
      avg_output: avg(b.output, b.priced_calls),
      avg_input: avg(b.input_uncached + b.input_cached, b.priced_calls),
    }];
  })),
};

fs.mkdirSync(outDir, { recursive: true });
fs.writeFileSync(path.join(outDir, 'ai-cost-exact-report.json'), JSON.stringify({ ...report, rows: rowsOut }, null, 2), 'utf8');

const md = [];
md.push('# هزینه‌ی دقیق هوش مصنوعی از روی مصرف واقعی');
md.push('');
md.push(`- فایل لاگ: \`${logFile}\``);
md.push(`- قیمت‌ها (دلار به ازای ۱ میلیون توکن): ورودی ${PRICE_IN}، خروجی ${PRICE_OUT}، ورودی کش‌شده ${PRICE_CACHE}`);
md.push(`- نرخ تبدیل: ${FX.toLocaleString('en-US')} تومان به ازای دلار (تأییدنشده)`);
md.push(`- تعداد تماس‌ها: ${totalCalls}؛ بدون usage (قیمت‌گذاری نشده): ${totalMissing}؛ خطوط نامعتبر: ${badLines}`);
md.push('');
md.push(`## جمع کل: ${f6(totalUsd)} دلار ≈ ${toman(totalUsd).toLocaleString('en-US')} تومان`);
md.push('');
md.push('| کار (op) | تماس | قیمت‌گذاری‌شده | از هزینه‌ی سرویس | از فرمول | ورودی (کش‌نشده) | ورودی (کش‌شده) | خروجی | تفکر (جدا گزارش‌شده) | کوتاه‌شده (length) | مبهم | بدون usage | دلار | تومان | میانگین دلار هر تماس |');
md.push('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const op of ops) {
  const b = perOp[op];
  md.push(`| ${op} | ${b.calls} | ${b.priced_calls} | ${b.provider_cost_calls} | ${b.formula_cost_calls} | ${b.input_uncached} | ${b.input_cached} | ${b.output} | ${b.reasoning_reported} | ${b.truncated} | ${b.ambiguous} | ${b.missing_usage} | ${f6(b.cost_usd)} | ${toman(b.cost_usd).toLocaleString('en-US')} | ${f6(avg(b.cost_usd, b.priced_calls))} |`);
}
md.push('');
md.push('یادداشت‌ها:');
md.push('- «از هزینه‌ی سرویس» یعنی مبلغ همان است که GapGPT گزارش کرده؛ «از فرمول» یعنی قیمت‌های ورودی حساب شده است.');
md.push('- «کوتاه‌شده» یعنی خروجی به سقف max_tokens رسیده و احتمالاً JSON ناقص است؛ این تماس‌ها باعث تلاش مجدد و هزینه‌ی اضافه می‌شوند.');
md.push('- «مبهم» یعنی مجموع توکن‌ها با ورودی+خروجی+تفکر نمی‌خواند؛ هزینه با خروجی گزارش‌شده حساب شده و باید بررسی شود.');
md.push('- تماس‌هایی که با خطا برگشته‌اند usage ندارند و در هزینه نیامده‌اند. اگر GapGPT برای خطاها هم هزینه بگیرد، این بخش کمتر از واقعیت است.');
fs.writeFileSync(path.join(outDir, 'ai-cost-exact-report.md'), md.join('\n') + '\n', 'utf8');

console.log(`calls=${totalCalls} priced=${totalCalls - totalMissing} missing_usage=${totalMissing} bad_lines=${badLines}`);
console.log(`total_usd=${f6(totalUsd)} total_toman=${toman(totalUsd)}`);
for (const op of ops) console.log(`${op}: calls=${perOp[op].calls} usd=${f6(perOp[op].cost_usd)}`);
console.log(`wrote ${path.join(outDir, 'ai-cost-exact-report.md')} and .json`);
