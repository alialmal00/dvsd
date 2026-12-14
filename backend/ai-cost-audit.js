#!/usr/bin/env node
'use strict';
/*
 * ai-cost-audit.js — بررسی هزینه‌ی هوش مصنوعی آزمونیک (یک فایل، بدون نصب وابستگی)
 *
 * حالت پیش‌نمایش (بدون هزینه و بدون اتصال به API):
 *   node ai-cost-audit.js --backend /path/to/backend
 *
 * حالت اندازه‌گیری زنده (هزینه‌ی واقعی؛ برای هر عملیات حداکثر یک تماس):
 *   node ai-cost-audit.js --backend /path/to/backend --live --booklet booklet.txt
 *
 * گزینه‌ها:
 *   --backend <dir>        پوشه‌ی backend (پیش‌فرض: /home/user/azal/backend)
 *   --booklet <file.txt>   متن جزوه‌ی واقعی (فقط متن؛ اگر ندهید متن ساختگی استفاده می‌شود)
 *   --live                 تماس واقعی با API (بدون این پرچم هیچ هزینه‌ای نیست)
 *   --only <ids>           فقط بعضی عملیات، جدا با کاما (ids را در خروجی ببینید)
 *   --max-calls <n>        سقف تعداد تماس‌ها در یک اجرا (پیش‌فرض ۱۴)
 *   --grade-band <x>       middle | high | other (پیش‌فرض middle)
 *   --history-chars <n>    طول هر پیام در تاریخچه‌ی مشاور برای تست (پیش‌فرض ۳۰۰)
 *
 * خروجی: ai-cost-report.md و ai-cost-report.json در همان پوشه‌ای که اجرا می‌کنید.
 * امنیت: کلید API از backend/.env خوانده می‌شود و هرگز چاپ یا ذخیره نمی‌شود.
 *        متن جزوه و تصاویر در گزارش نمی‌آید؛ فقط تعداد کاراکتر، ابعاد و اعداد usage.
 */

const fs = require('fs');
const path = require('path');

// ---------- تنظیمات قیمت (قابل تغییر با متغیر محیطی) ----------
// منبع: قیمت لیست Gemini 2.5 Flash (دلار در هر یک میلیون توکن). قیمت GapGPT را از داشبورد خودتان بگذارید.
const PRICE = {
  input: Number(process.env.AUDIT_PRICE_IN || 0.30),
  output_incl_thinking: Number(process.env.AUDIT_PRICE_OUT || 2.50),
  cached_input: Number(process.env.AUDIT_PRICE_CACHED || 0.03),
};
const FX_TOMAN_PER_USD = Number(process.env.AUDIT_FX || 300000); // نرخ مبنای کاربر: ۱ دلار = ۳۰۰٬۰۰۰ تومان؛ با AUDIT_FX تغییر دهید

// ---------- آرگومان‌ها ----------
function arg(name, def) {
  const i = process.argv.indexOf(name);
  return i > -1 && process.argv[i + 1] !== undefined ? process.argv[i + 1] : def;
}
function argAll(name) {
  const out = [];
  process.argv.forEach((a, i) => { if (a === name && process.argv[i + 1]) out.push(process.argv[i + 1]); });
  return out;
}
const LIVE = process.argv.includes('--live');
const BACKEND = path.resolve(arg('--backend', '/home/user/azal/backend'));
const BOOKLET_FILE = arg('--booklet', '');
const ONLY = arg('--only', '') ? arg('--only', '').split(',').map((s) => s.trim()) : null;
const MAX_CALLS = Number(arg('--max-calls', 14));
const GRADE_BAND = arg('--grade-band', 'middle');
const HISTORY_CHARS = Number(arg('--history-chars', 300));
// آزمایش: تنظیم تفکر و سقف خروجی برای تست (در محصول تغییری ایجاد نمی‌کند)
const REASONING_EFFORT = arg('--reasoning-effort', '');
const MAX_OUT_OVERRIDE = Number(arg('--max-tokens', 0)) || 0;
// آزمایش: بودجه‌ی تفکر Gemini از طریق فیلد google.thinking_config (0 یعنی خاموش)
const THINKING_BUDGET = arg('--thinking-budget', '');
// آزمایش: تعداد سؤال ساخت آزمون (پیش‌فرض ۱۰، همان نمونه‌ی قبلی)
const QUESTIONS_OVERRIDE = Number(arg('--questions', 0)) || 0;
const OUT_DIR = process.cwd();

// ---------- خواندن .env بدون چاپ مقدار ----------
function loadEnv() {
  const env = {};
  const file = path.join(BACKEND, '.env');
  if (!fs.existsSync(file)) return env;
  for (const line of fs.readFileSync(file, 'utf8').split(/\r?\n/)) {
    const m = line.match(/^([A-Z_][A-Z0-9_]*)=(.*)$/);
    if (m) env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  }
  return env;
}
const FILE_ENV = loadEnv();
function envGet(key, fallback) {
  const v = process.env[key] || FILE_ENV[key];
  return v === undefined || v === '' ? fallback : v;
}
const API_KEY = envGet('GAPGPT_API_KEY', '');
const API_BASE = String(envGet('GAPGPT_BASE_URL', 'https://api.gapgpt.app/v1')).replace(/\/$/, '');
// آزمایش: --model برای تست مدل دیگر (در محصول تغییری ایجاد نمی‌کند)
const MODEL = arg('--model', '') || envGet('GENERATION_MODEL', 'gemini-2.5-flash');
const MAX_OUT_EXAM = Number(envGet('GENERATION_MAX_TOKENS', 8192));
const SOURCE_INTAKE = Number(envGet('GENERATION_SOURCE_MAX_CHARS', 100000));
const SOURCE_SEND = Number(envGet('GENERATION_SOURCE_SEND_CHARS', 14000));

// ---------- ماژول‌های واقعی backend (همان توابعی که در production صدا زده می‌شوند) ----------
let examGeneration = null;
let examStyle = null;
function loadBackendModules() {
  try {
    examGeneration = require(path.join(BACKEND, 'utils', 'examGeneration.js'));
    examStyle = require(path.join(BACKEND, 'services', 'examStyle.js'));
    return true;
  } catch (e) {
    console.error('بارگذاری ماژول‌های backend ناموفق بود:', e.message);
    console.error('مسیر --backend را بررسی کنید:', BACKEND);
    return false;
  }
}

// ---------- ابزارها ----------
function safeSource(value, max) {
  return String(value || '')
    .replace(/\u0000/g, ' ').replace(/\r\n/g, '\n').replace(/\r/g, '\n')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim().slice(0, max);
}
const SYN = 'در این فصل با مفهوم تابع خطی و نمودار آن آشنا می‌شویم. شیب خط نشان می‌دهد که با تغییر یک واحد در متغیر مستقل، متغیر وابسته چقدر تغییر می‌کند. عرض از مبدأ محل برخورد خط با محور عمودی است. ';
function synthetic(n) { return SYN.repeat(Math.ceil(n / SYN.length)).slice(0, n); }
function tokensFromChars(chars) {
  return { low: Math.round(chars / 4.0), mid: Math.round(chars / 3.5), high: Math.round(chars / 3.0) };
}
function usdOf(input, cached, output) {
  const uncached = Math.max(0, input - cached);
  return (uncached * PRICE.input + cached * PRICE.cached_input + output * PRICE.output_incl_thinking) / 1e6;
}
function imageDims(buf) {
  if (buf.length > 24 && buf.slice(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) {
    return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf[0] === 0xff && buf[1] === 0xd8) {
    let i = 2;
    while (i < buf.length - 9) {
      if (buf[i] !== 0xff) { i++; continue; }
      const m = buf[i + 1];
      if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) {
        return { h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      }
      i += 2 + buf.readUInt16BE(i + 2);
    }
  }
  return null;
}
// دو قاعده‌ی منتشرشده برای توکن تصویر در Gemini (منابع با هم یکی نیستند؛ هر دو گزارش می‌شوند)
function imageTokensCropRule(w, h) {
  if (w <= 384 && h <= 384) return 258;
  const cu = Math.floor(Math.min(w, h) / 1.5);
  return Math.ceil(w / cu) * Math.ceil(h / cu) * 258;
}
function imageTokensTileRule(w, h) {
  if (w <= 384 && h <= 384) return 258;
  return Math.ceil(w / 768) * Math.ceil(h / 768) * 258;
}
function redact(s) { return API_KEY ? String(s).split(API_KEY).join('[redacted]') : String(s); }

// ---------- سیستم‌پرامپت واقعی مشاور (از همان فایل منبع، بدون کپی دستی) ----------
function advisorSystemPrompt(role, userName) {
  const src = fs.readFileSync(path.join(BACKEND, 'controllers', 'advisorController.js'), 'utf8');
  const head = 'const getSystemPrompt = ';
  const start = src.indexOf(head);
  const end = src.indexOf('\n};', start);
  if (start < 0 || end < 0) throw new Error('getSystemPrompt not found in advisorController.js');
  const fn = new Function('return ' + src.slice(start + head.length, end + 2))();
  return fn(role, userName);
}

// ---------- ساخت پرامپت‌ها ----------
function examBuild({ booklet, numQuestions, srcLimit, num }) {
  const intake = safeSource(booklet, SOURCE_INTAKE);
  const cfg = {
    num_questions: num || numQuestions, difficulty: 'medium', exam_type: 'mixed', grade: '', time_limit: 60,
    subject: '', chapter_filter: '', chapter_filter_end: '', source_text: intake,
  };
  let prepared = { text: '', subjectKind: 'memory', lang: 'fa', isStem: false };
  try { prepared = examGeneration.prepareSource(cfg); } catch (_) { /* همان رفتار کنترلر */ }
  let src = prepared.text && prepared.text.length >= 10 ? prepared.text : intake;
  src = src.slice(0, SOURCE_SEND);
  if (srcLimit) src = src.slice(0, srcLimit);
  const meta = { ...prepared, styleText: examStyle.examStylePrompt(cfg, {}), gradeBand: GRADE_BAND, bookletNote: '', title: '', chapters: [] };
  const prompt = examGeneration.buildGenerationPrompt(cfg, src, prepared.subjectKind, prepared.lang, meta);
  return {
    prompt,
    temperature: prepared.subjectKind === 'stem' ? 0.45 : 0.3,
    sent_source_chars: src.length,
    subject_kind: prepared.subjectKind,
  };
}

function gradingPrompt(items, languageExam) {
  // کپی دقیق از utils/answerGrade.js (aiGradeOpen)
  const rows = items.slice(0, 10).map((it, i) => (
    `${i + 1}) id=${it.id}\nQ:${String(it.prompt || '').slice(0, 120)}\nE:${String(it.expected || '').slice(0, 80)}\nA:${String(it.answer || '').slice(0, 80)}`
  )).join('\n');
  const rule = languageExam
    ? 'درس فارسی یا زبان خارجی است. اگر املا یا گرامر غلط است correct=false و spelling=true. معنی درست با املای غلط هم غلط است.'
    : 'درس غیرزبان است. اگر معنی پاسخ درست است correct=true حتی با غلط املایی یا حرف اضافه؛ spelling=true اگر نوشتار دقیق نبود.';
  return `داور آزمون هستی. فقط JSON. ${rule} اگر پاسخ نامربوط است correct=false. حدس نزن.\n${rows}\n{"g":[{"id":"q_1","c":true,"s":false,"n":"یادداشت کوتاه"}]}`;
}

function syntheticAnalysisQuestions() {
  return Array.from({ length: 8 }, (_, i) => ({
    prompt: 'سؤال نمونه ' + (i + 1) + ' درباره‌ی شیب و عرض از مبدأ خط؟',
    user_answer: 'پاسخ دانش‌آموز', correct_answer: 'پاسخ درست', concept_tags: ['تابع خطی'], is_correct: i % 3 !== 0,
  }));
}

function syntheticHistory(n, chars) {
  const out = [];
  for (let i = 0; i < n; i++) {
    out.push({ role: i % 2 === 0 ? 'user' : 'assistant', content: synthetic(chars) });
  }
  return out;
}

// ---------- فهرست عملیات‌ها ----------
// هر عملیات: منبع کد، سقف خروجی، و سازنده‌ی پیام‌ها.
// id ها برای --only استفاده می‌شوند.
const ops = [
  {
    id: 'exam_generation', title: 'ساخت آزمون (ساخت سؤال)', file: 'controllers/generationController.js: generateExam (callModel ≈ خط ۷۸۴–۸۰۰)',
    retries: 'تا ۲ تلاش (دومی با ۵۰۰۰ کاراکتر و سؤال کمتر)؛ در خطای ۴۰۰ بودجه‌ی ۴۰۹۶ و ۲۰۴۸؛ fallback به ۳ مدل؛ تماس اضافه برای جبران سؤال‌های ردشده (پنل دانش‌آموز)',
    max: () => MAX_OUT_EXAM,
    build: (ctx) => { const b = examBuild({ booklet: ctx.booklet, numQuestions: QUESTIONS_OVERRIDE || 10 }); return { prompt: b.prompt, temperature: b.temperature, meta: { sent_source_chars: b.sent_source_chars, subject_kind: b.subject_kind } }; },
  },
  {
    id: 'exam_retry', title: 'ساخت آزمون: تلاش دوم (در صورت خطای تلاش اول)', file: 'controllers/generationController.js: attempts[1] (≈ خط ۸۷۸–۸۸۰)',
    retries: 'فقط در صورت شکست تلاش اول', max: () => MAX_OUT_EXAM,
    build: (ctx) => { const b = examBuild({ booklet: ctx.booklet, numQuestions: 10, num: 6, srcLimit: 5000 }); return { prompt: b.prompt, temperature: b.temperature, meta: { sent_source_chars: b.sent_source_chars } }; },
  },
  {
    id: 'exam_replacement', title: 'ساخت آزمون: جبران سؤال‌های ردشده (پنل دانش‌آموز)', file: 'controllers/generationController.js: replacement (≈ خط ۹۰۸–۹۰۹)',
    retries: 'فقط وقتی کمتر از نیمی از سؤال‌ها از کنترل کیفیت عبور کنند', max: () => MAX_OUT_EXAM,
    build: (ctx) => { const b = examBuild({ booklet: ctx.booklet, numQuestions: 10, num: 5, srcLimit: 6000 }); return { prompt: b.prompt, temperature: b.temperature, meta: { sent_source_chars: b.sent_source_chars } }; },
  },
  {
    id: 'exam_analysis_full', title: 'تحلیل آزمون (حالت کامل)', file: 'controllers/generationController.js: analyzeExam (≈ خط ۹۹۴–۱۰۱۵)',
    retries: 'ندارد', max: () => 450,
    build: () => ({ prompt: examGeneration.buildAnalysisPrompt({ exam_title: 'آزمون نمونه', score_percentage: 55, compact: false, profile: null, questions: syntheticAnalysisQuestions() }), temperature: 0.2 }),
  },
  {
    id: 'exam_analysis_compact', title: 'تحلیل آزمون (حالت فشرده با پروفایل)', file: 'controllers/generationController.js: analyzeExam با compact=true',
    retries: 'ندارد', max: () => 450,
    build: () => ({
      prompt: examGeneration.buildAnalysisPrompt({ exam_title: 'آزمون نمونه', score_percentage: 55, compact: true, profile: { pct: 55, h: 'تابع خطی', mix: { mcq: 3, fitb: 2 }, foc: 'شیب', hist: null, ins: ['q_1', 'q_4'], w: [{ n: 1, tp: 'mcq', df: 3, tg: 'شیب', ua: 'الف', ca: 'ب' }] } }),
      temperature: 0.2,
    }),
  },
  {
    id: 'open_grading', title: 'تصحیح پاسخ‌های باز (هر دسته تا ۱۰ پاسخ)', file: 'utils/answerGrade.js: aiGradeOpen (≈ خط ۱۹۶–۲۱۱)',
    retries: 'کلاینت OpenAI با maxRetries=0؛ بدون تلاش مجدد خودکار', max: () => 280,
    build: () => {
      const items = Array.from({ length: 10 }, (_, i) => ({ id: 'q_' + (i + 1), prompt: 'توضیح مفهوم شیب خط در یک جمله؟', expected: 'نسبت تغییر y به x', answer: 'تغییر y تقسیم بر تغییر x' }));
      return { prompt: gradingPrompt(items, false), temperature: 0 };
    },
  },
  {
    id: 'advisor_student', title: 'مشاور آموزشی (نقش دانش‌آموز)', file: 'controllers/advisorController.js: chat (≈ خط ۱۰۶–۱۲۳)',
    retries: 'بدون تلاش مجدد؛ تاریخچه تا ۲۰ پیام', max: () => 1000,
    build: () => ({ messages: [{ role: 'system', content: advisorSystemPrompt('student', 'نمونه') }, ...syntheticHistory(20, HISTORY_CHARS), { role: 'user', content: synthetic(200) }], temperature: 0.7 }),
  },
  {
    id: 'advisor_teacher', title: 'مشاور آموزشی (نقش معلم)', file: 'controllers/advisorController.js (همان مسیر، نقش teacher)',
    retries: 'همان بالا', max: () => 1000,
    build: () => ({ messages: [{ role: 'system', content: advisorSystemPrompt('teacher', 'نمونه') }, ...syntheticHistory(4, HISTORY_CHARS), { role: 'user', content: synthetic(200) }], temperature: 0.7 }),
  },
];

// ---------- پیش‌نمایش و اجرای زنده ----------
async function callApi(messages, temperature, maxTokens) {
  const t0 = Date.now();
  const res = await fetch(API_BASE + '/chat/completions', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + API_KEY },
    body: JSON.stringify(Object.assign({ model: MODEL, messages, temperature, max_tokens: maxTokens },
      REASONING_EFFORT ? { reasoning_effort: REASONING_EFFORT } : {},
      THINKING_BUDGET !== '' ? { extra_body: { google: { thinking_config: { thinking_budget: Number(THINKING_BUDGET) } } } } : {})),
  });
  const raw = await res.text();
  let j = {};
  try { j = JSON.parse(raw); } catch (_) { /* خطای غیرJSON */ }
  return {
    http_status: res.status,
    latency_ms: Date.now() - t0,
    finish_reason: j.choices && j.choices[0] ? j.choices[0].finish_reason : null,
    content_chars: j.choices && j.choices[0] && j.choices[0].message && typeof j.choices[0].message.content === 'string' ? j.choices[0].message.content.length : null,
    usage: j.usage || null,
    error: res.ok ? null : redact((j.error && (j.error.message || j.error)) || raw.slice(0, 200)),
  };
}

function charsOf(messages) {
  return messages.reduce((s, m) => s + (typeof m.content === 'string' ? m.content.length : m.content.reduce((t, p) => t + (p.text ? p.text.length : 0), 0)), 0);
}

function imageTokenInfo(file) {
  const buf = fs.readFileSync(file);
  const d = imageDims(buf);
  if (!d) return { file: path.basename(file), dims: null };
  return { file: path.basename(file), dims: `${d.w}x${d.h}`, tokens_crop_rule: imageTokensCropRule(d.w, d.h), tokens_tile_rule_768: imageTokensTileRule(d.w, d.h), bytes: buf.length };
}

async function main() {
  if (!loadBackendModules()) process.exit(1);

  const booklet = BOOKLET_FILE ? fs.readFileSync(BOOKLET_FILE, 'utf8') : synthetic(15000);
  const ctx = { booklet };
  const selected = ops.filter((o) => !ONLY || ONLY.includes(o.id));

  const report = {
    generated_at: new Date().toISOString(),
    mode: LIVE ? 'live' : 'dry-run',
    model: MODEL,
    test_overrides: { model: arg('--model', '') || null, reasoning_effort: REASONING_EFFORT || null, max_tokens: MAX_OUT_OVERRIDE || null, thinking_budget: THINKING_BUDGET !== '' ? Number(THINKING_BUDGET) : null },
    settings_from_env: { GENERATION_MAX_TOKENS: MAX_OUT_EXAM, GENERATION_SOURCE_MAX_CHARS: SOURCE_INTAKE, GENERATION_SOURCE_SEND_CHARS: SOURCE_SEND, api_key_present: !!API_KEY },
    pricing_usd_per_million: PRICE,
    fx_toman_per_usd: FX_TOMAN_PER_USD,
    booklet_source: BOOKLET_FILE ? { type: 'file', name: path.basename(BOOKLET_FILE), chars: booklet.length } : { type: 'synthetic', chars: booklet.length, note: 'متن ساختگی؛ برای عدد واقعی --booklet بدهید' },
    operations: [],
  };

  // ۱) ورودی جزوه (بدون مدل)
  const bookletIntake = safeSource(booklet, SOURCE_INTAKE);
  report.operations.push({
    id: 'booklet_intake', title: 'آپلود جزوه: متن ارسالی به مدل', file: 'controllers/generationController.js: safeSource + sendMax (≈ خط ۶۹۷–۷۱۳)',
    model_call: false,
    chars: { raw: booklet.length, after_intake_cap: bookletIntake.length, intake_cap: SOURCE_INTAKE, send_cap: SOURCE_SEND, sent_to_model_max: Math.min(bookletIntake.length, SOURCE_SEND) },
    note: 'فایل PDF/متن در مرورگر به متن تبدیل می‌شود (هزینه‌ی توکن ندارد). فقط همین تعداد کاراکتر به مدل می‌رسد.',
  });

  let calls = 0;
  for (const op of selected) {
    let built;
    try { built = op.build(ctx); } catch (e) {
      report.operations.push({ id: op.id, title: op.title, file: op.file, error_building_prompt: redact(e.message) });
      continue;
    }
    const messages = built.messages || [{ role: 'user', content: built.prompt }];
    const inChars = charsOf(messages);
    const tok = tokensFromChars(inChars);
    const maxOut = MAX_OUT_OVERRIDE || op.max();
    const row = {
      id: op.id, title: op.title, file: op.file, retries: op.retries, model: MODEL,
      temperature: built.temperature, max_output_tokens: maxOut,
      input_chars: inChars, input_tokens_estimate: tok,
      worst_case_usd_one_call: +usdOf(tok.high, 0, maxOut).toFixed(5),
      meta: built.meta || undefined,
    };

    if (LIVE) {
      if (calls >= MAX_CALLS) { row.live = { skipped: 'سقف تعداد تماس (--max-calls) رسیده' }; report.operations.push(row); continue; }
      calls++;
      try {
        const r = await callApi(messages, built.temperature, maxOut);
        row.live = r;
        if (r.usage) {
          const u = r.usage;
          const cached = (u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens) || 0;
          const reasoning = (u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens) || null;
          row.live.cost_usd = +usdOf(u.prompt_tokens || 0, cached, u.completion_tokens || 0).toFixed(6);
          row.live.cost_toman = Math.round(row.live.cost_usd * FX_TOMAN_PER_USD);
          row.live.reasoning_tokens = reasoning;
        }
      } catch (e) {
        row.live = { error: redact(e.message) };
      }
    }
    report.operations.push(row);
  }

  // ۲) فهرست ثابت نقاط هزینه‌زا (همه‌ی مسیرهای هوش مصنوعی)
  report.call_points = [
    { feature: 'ساخت آزمون (تک‌نفره و کلاسی هوشمند)', endpoint: 'POST /generation/exam (کلاس هوشمند هم همین مسیر را صدا می‌زند)', model: MODEL, max_output: MAX_OUT_EXAM, file: 'controllers/generationController.js' },
    { feature: 'تحلیل آزمون', endpoint: 'POST /generation/analyze', model: MODEL, max_output: 450, file: 'controllers/generationController.js: analyzeExam' },
    { feature: 'تصحیح پاسخ‌های باز (تک‌نفره و کلاسی)', endpoint: 'POST /generation/grade-open و داخل submit آزمون', model: MODEL, max_output: 280, file: 'utils/answerGrade.js: aiGradeOpen' },
    { feature: 'مشاور آموزشی', endpoint: 'مسیر مشاور (advisorController.chat)', model: 'gemini-2.5-flash (ثابت در کد)', max_output: 1000, file: 'controllers/advisorController.js' },
  ];

  report.not_measured = [
    'مسیر پروژه‌ی کلاسی (textbook_id/grade_id/subject_id): متن از دیتابیس کتاب می‌آید و در این گزارش با متن ساختگی یا فایل شما جایگزین شده است.',
    'سقف حجم فایل آپلود: از داده‌ی پلن می‌آید و در کد ثابت نیست.',
  ];
  report.limitations = [
    'تماس‌های بررسی‌شده تک‌تماسی‌اند. تلاش‌های مجدد و fallback در ستون «retries» و در ستون worst-case حساب نشده‌اند.',
    'پرامپت تصحیح پاسخ باز کپی دقیق است؛ اگر کد آن تغییر کند، این فایل را به‌روز کنید.',
    'تاریخچه‌ی مشاور: کد تاریخچه را محدود نمی‌کند (فقط ۲۰ پیام آخر)؛ محتوای هر پیام سقف ندارد، پس هزینه‌ی هر تماس مشاور می‌تواند با طول گفتگو بالا برود.',
    'اگر --live نباشد، همه‌ی عددهای توکن تخمینی‌اند (نسبت ۳٫۵ کاراکتر به توکن فرض شده).',
  ];

  // ---------- خروجی ----------
  fs.writeFileSync(path.join(OUT_DIR, 'ai-cost-report.json'), JSON.stringify(report, null, 2), 'utf8');
  fs.writeFileSync(path.join(OUT_DIR, 'ai-cost-report.md'), toMarkdown(report), 'utf8');
  console.log(JSON.stringify({
    mode: report.mode,
    operations: report.operations.map((o) => ({ id: o.id, input_chars: o.input_chars, est_input_tokens_mid: o.input_tokens_estimate && o.input_tokens_estimate.mid, worst_case_usd: o.worst_case_usd_one_call, live_usage: o.live && o.live.usage ? o.live.usage : undefined, live_error: o.live && o.live.error ? o.live.error : undefined, live_finish_reason: o.live ? o.live.finish_reason : undefined, live_visible_chars: o.live ? o.live.content_chars : undefined, live_provider_cost_usd: o.live && o.live.usage ? o.live.usage.cost : undefined, live_cost_usd_formula: o.live ? o.live.cost_usd : undefined, live_truncated_warning: o.live && o.live.finish_reason === 'length' ? 'پاسخ به سقف خروجی رسید و احتمالاً ناقص است' : undefined })),
    written: ['ai-cost-report.md', 'ai-cost-report.json'].map((f) => path.join(OUT_DIR, f)),
  }, null, 2));
}

function toMarkdown(r) {
  const L = [];
  L.push('# گزارش هزینه‌ی هوش مصنوعی آزمونیک');
  L.push('');
  L.push(`- زمان: ${r.generated_at}`);
  L.push(`- حالت: ${r.mode === 'live' ? 'زنده (تماس واقعی)' : 'پیش‌نمایش (بدون هزینه؛ توکن‌ها تخمینی‌اند)'}`);
  L.push(`- مدل: ${r.model}`);
  L.push(`- قیمت (دلار/میلیون توکن): ورودی ${PRICE.input}، خروجی با تفکر ${PRICE.output_incl_thinking}، کش ${PRICE.cached_input}`);
  L.push(`- نرخ دلار: ${FX_TOMAN_PER_USD} تومان (باید به‌روز شود)`);
  L.push(`- جزوه: ${r.booklet_source.type === 'file' ? r.booklet_source.name : 'ساختگی'} — ${r.booklet_source.chars} کاراکتر`);
  L.push(`- سقف‌ها از env: خروجی ساخت آزمون ${MAX_OUT_EXAM}، ورودی جزوه ${SOURCE_INTAKE}، ارسال ${SOURCE_SEND}`);
  L.push('');
  L.push('## عملیات‌ها');
  L.push('| عملیات | کاراکتر ورودی | توکن ورودی | سقف خروجی | هزینه‌ی بدترین حالت (دلار، یک تماس) | توکن واقعی (ورودی/خروجی/تفکر) | هزینه‌ی واقعی (دلار / تومان) |');
  L.push('|---|---|---|---|---|---|---|');
  for (const o of r.operations) {
    if (!o.input_chars && !o.chars) { L.push(`| ${o.title} | — | — | — | — | — | ${o.error_building_prompt ? 'خطا: ' + o.error_building_prompt : 'بدون تماس مدل'} |`); continue; }
    if (!o.input_chars) { L.push(`| ${o.title} | ${o.chars.sent_to_model_max} (ارسالی) | — | — | — | — | بدون تماس مدل |`); continue; }
    const live = o.live && o.live.usage;
    const liveTok = live ? `${live.prompt_tokens} / ${live.completion_tokens} / ${o.live.reasoning_tokens ?? '—'}` : (o.live && o.live.error ? 'خطا: ' + o.live.error : (o.live && o.live.skipped ? 'رد شد' : '—'));
    const liveCost = o.live && o.live.cost_usd != null ? `${o.live.cost_usd} / ${o.live.cost_toman}` : '—';
    L.push(`| ${o.title} | ${o.input_chars} | ${o.input_tokens_estimate.mid} (تخمین) | ${o.max_output_tokens} | ${o.worst_case_usd_one_call} | ${liveTok} | ${liveCost} |`);
  }
  L.push('');
  if (r.image_tokens_measured != null) L.push(`- توکن تصویر (اندازه‌گیری): ${r.image_tokens_measured}`);
  if (r.images && r.images.length) {
    L.push('');
    L.push('### تصاویر ورودی (ابعاد و توکن طبق دو قاعده‌ی منتشرشده)');
    for (const im of r.images) L.push(`- ${im.file}: ${im.dims || 'ابعاد خوانده نشد'} — قاعده‌ی برش: ${im.tokens_crop_rule ?? '—'}، قاعده‌ی کاشی ۷۶۸: ${im.tokens_tile_rule_768 ?? '—'}`);
  }
  L.push('');
  L.push('## نقاط هزینه‌زا در کد');
  L.push('| قابلیت | مسیر | مدل | سقف خروجی | فایل |');
  L.push('|---|---|---|---|---|');
  for (const c of r.call_points) L.push(`| ${c.feature} | ${c.endpoint} | ${c.model} | ${c.max_output} | ${c.file} |`);
  L.push('');
  L.push('## اندازه‌گیری نشده');
  for (const s of r.not_measured) L.push(`- ${s}`);
  L.push('');
  L.push('## محدودیت‌ها');
  for (const s of r.limitations) L.push(`- ${s}`);
  L.push('');
  L.push('## تفصیل عملیات‌ها (فایل منبع و تلاش‌های مجدد)');
  for (const o of r.operations) {
    if (!o.file) continue;
    L.push(`- **${o.title}** — ${o.file}`);
    if (o.retries) L.push(`  - تلاش مجدد/fallback: ${o.retries}`);
  }
  L.push('');
  return L.join('\n');
}

main().catch((e) => {
  console.error('ERROR:', redact(e.message));
  process.exit(1);
});
