'use strict';

// اندازه‌گیری دقیق مصرف توکن هر تماس با مدل.
// فعال فقط وقتی متغیر AI_USAGE_LOG تنظیم شده باشد؛ در غیر این صورت هیچ کاری نمی‌کند.
// فقط عدد توکن و اندازه‌ی ورودی ثبت می‌شود؛ متن پرامپت یا پاسخ هرگز ثبت نمی‌شود.
// هر خطایی در این ماژول داخل خود آن گرفته می‌شود تا درخواست کاربر هرگز خراب نشود.

const fs = require('fs');

function toNum(v) {
  if (v === null || v === undefined || v === '') return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

function charsOf(messages) {
  if (!Array.isArray(messages)) return null;
  let n = 0;
  for (const m of messages) {
    const c = m && m.content;
    if (typeof c === 'string') n += c.length;
    else if (Array.isArray(c)) {
      for (const part of c) if (part && part.type === 'text') n += String(part.text || '').length;
    }
  }
  return n;
}

// فیلدهای مصرف را از دو شکل رایج پاسخ می‌خواند: OpenAI-compatible و Gemini-native.
function pickUsage(u) {
  if (!u || typeof u !== 'object') return null;
  return {
    prompt_tokens: toNum(u.prompt_tokens ?? u.promptTokenCount),
    completion_tokens: toNum(u.completion_tokens ?? u.candidatesTokenCount),
    total_tokens: toNum(u.total_tokens ?? u.totalTokenCount),
    reasoning_tokens: toNum(
      (u.completion_tokens_details && u.completion_tokens_details.reasoning_tokens) ?? u.thoughtsTokenCount
    ),
    cached_tokens: toNum(
      (u.prompt_tokens_details && u.prompt_tokens_details.cached_tokens) ?? u.cachedContentTokenCount
    ),
    // هزینه‌ای که خود سرویس (GapGPT) برای این تماس گزارش می‌کند (دلار). اگر نباشد null است.
    provider_cost_usd: toNum(u.cost),
  };
}

// تفکیک توکن‌ها برای قیمت‌گذاری.
// اگر total = prompt + completion + reasoning باشد، تفکر جدا گزارش شده و باید به خروجی اضافه شود.
// اگر total = prompt + completion باشد، تفکر داخل completion است.
// هر حالت دیگری «مبهم» است و با completion حساب می‌شود و علامت می‌خورد.
function billedFromUsage(usage) {
  if (!usage || usage.prompt_tokens === null || usage.completion_tokens === null) {
    return null;
  }
  const prompt = usage.prompt_tokens;
  const completion = usage.completion_tokens;
  const cached = usage.cached_tokens || 0;
  const reasoning = usage.reasoning_tokens || 0;
  let output = completion;
  let mode = 'unknown_total';
  if (usage.total_tokens !== null) {
    const extra = usage.total_tokens - prompt - completion;
    if (reasoning > 0 && extra === reasoning) {
      output = completion + reasoning;
      mode = 'reasoning_reported_separately';
    } else if (extra === 0) {
      mode = 'completion_includes_reasoning';
    } else {
      mode = 'ambiguous';
    }
  }
  return {
    input_uncached: Math.max(0, prompt - cached),
    input_cached: cached,
    output,
    reasoning,
    mode,
  };
}

function recordAiUsage(opts) {
  try {
    const { op, model, requestedMaxTokens, messages, response, finishReason } = opts || {};
    const file = process.env.AI_USAGE_LOG;
    if (!file) return;
    const choice = response && Array.isArray(response.choices) ? response.choices[0] : null;
    const row = {
      ts: new Date().toISOString(),
      op: String(op || 'unknown'),
      model: String(model || (response && response.model) || ''),
      requested_max_tokens: toNum(requestedMaxTokens),
      input_chars: charsOf(messages),
      finish_reason: finishReason || (choice && choice.finish_reason) || null,
      usage: pickUsage(response && response.usage),
    };
    fs.appendFileSync(file, JSON.stringify(row) + '\n', 'utf8');
  } catch (_) {
    // اندازه‌گیری نباید هرگز درخواست را خراب کند.
  }
}

module.exports = { recordAiUsage, pickUsage, billedFromUsage, charsOf };
