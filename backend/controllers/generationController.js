// controllers/generationController.js
const OpenAI = require('openai');
const db = require('../config/db');
const svc = require('../services/subscriptionService');
const logger = require('../utils/logger');
const { prepareSource, buildGenerationPrompt, buildCurriculumAwarePrompt, buildAnalysisPrompt, isDummyOption, isNonLessonQuestion, prepareLatex } = require('../utils/examGeneration');
const { gradeOpenItems } = require('../utils/answerGrade');
const { createGradingGate } = require('../utils/gradingQuota');
const { GENERAL_STANDARDS, policyToPrompt } = require('../services/subjectPolicies');
const { makeBlueprint, blueprintPrompt } = require('../services/examBlueprint');
const { examStylePrompt } = require('../services/examStyle');
const { applyQualityGate } = require('../services/questionQuality');
const curriculum = require('../services/curriculumService');
const { parseModelJson, contentToText } = require('../utils/jsonRepair');
const { parseExamText } = require('../utils/paperParse');
const { recordAiUsage } = require('../utils/aiUsageMeter');

function sanitizeSecret(value) {
  return String(value || '').trim().replace(/^["']+|["']+$/g, '').replace(/\r/g, '');
}

function redactUpstream(text) {
  return String(text || '')
    .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
    .replace(/sk-[A-Za-z0-9_-]+/g, '[redacted]');
}

const client = new OpenAI({
  baseURL: sanitizeSecret(process.env.GAPGPT_BASE_URL || 'https://api.gapgpt.app/v1'),
  apiKey: sanitizeSecret(process.env.GAPGPT_API_KEY),
  timeout: Number(process.env.GENERATION_TIMEOUT_MS || 120000),
  maxRetries: 0,
});

const EXAM_TYPES = ['ترکیبی', 'چهارگزینه‌ای', 'جای‌خالی', 'درست/نادرست', 'پاسخ‌کوتاه'];
const DIFFICULTIES = ['آسان', 'متوسط', 'سخت'];

let aiUsageTableEnsured = false;
async function ensureAiUsageTable() {
  if (aiUsageTableEnsured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS ai_generation_usage (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      period_start DATE NOT NULL,
      requests_used INTEGER NOT NULL DEFAULT 0,
      input_chars_used INTEGER NOT NULL DEFAULT 0,
      questions_requested INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(user_id, period_start)
    )
  `);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_ai_generation_usage_user_period ON ai_generation_usage(user_id, period_start DESC)`);
  aiUsageTableEnsured = true;
}

function aiDailyLimitForRole(role) {
  if (role === 'admin') return Number(process.env.AI_DAILY_GENERATION_LIMIT_ADMIN || 500);
  if (role === 'teacher' || role === 'university') return Number(process.env.AI_DAILY_GENERATION_LIMIT_TEACHER || 80);
  return Number(process.env.AI_DAILY_GENERATION_LIMIT || 40);
}

async function reserveAiGenerationQuota(userId, role, { inputChars, questions }) {
  await ensureAiUsageTable();
  const clientDb = await db.pool.connect();
  const periodStart = new Date();
  periodStart.setHours(0, 0, 0, 0);
  const limit = aiDailyLimitForRole(role);
  try {
    await clientDb.query('BEGIN');
    await clientDb.query(
      `INSERT INTO ai_generation_usage (user_id, period_start, requests_used, input_chars_used, questions_requested)
       VALUES ($1, $2, 0, 0, 0)
       ON CONFLICT (user_id, period_start) DO NOTHING`,
      [userId, periodStart]
    );
    const locked = await clientDb.query(
      `SELECT * FROM ai_generation_usage WHERE user_id = $1 AND period_start = $2 FOR UPDATE`,
      [userId, periodStart]
    );
    const row = locked.rows[0];
    const used = Number(row?.requests_used || 0);
    if (limit >= 0 && used + 1 > limit) {
      await clientDb.query('ROLLBACK');
      return { allowed: false, used, limit, remaining: Math.max(0, limit - used) };
    }
    const updated = await clientDb.query(
      `UPDATE ai_generation_usage
       SET requests_used = requests_used + 1,
           input_chars_used = input_chars_used + $1,
           questions_requested = questions_requested + $2,
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [inputChars, questions, row.id]
    );
    await clientDb.query('COMMIT');
    return { allowed: true, usage: updated.rows[0], limit, remaining: Math.max(0, limit - used - 1) };
  } catch (error) {
    try { await clientDb.query('ROLLBACK'); } catch (_) {}
    throw error;
  } finally {
    clientDb.release();
  }
}

async function refundAiGenerationQuota(userId) {
  try {
    const periodStart = new Date();
    periodStart.setHours(0, 0, 0, 0);
    await db.query(
      `UPDATE ai_generation_usage
       SET requests_used = GREATEST(0, requests_used - 1), updated_at = NOW()
       WHERE user_id = $1 AND period_start = $2`,
      [userId, periodStart]
    );
  } catch (error) {
    logger.warn('AI quota refund failed:', error.message);
  }
}

function examTypeToInternal(examType) {
  return {
    'چهارگزینه‌ای': 'mcq',
    'درست/نادرست': 'tf',
    'جای‌خالی': 'fitb',
    'پاسخ‌کوتاه': 'short',
    'ترکیبی': 'mixed',
  }[examType] || 'mixed';
}

function safeText(value, max) {
  return String(value || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);
}

function latexText(value, max) {
  return prepareLatex(safeText(value, max));
}

// سقف فنی خواندن متن؛ سقف واقعی هر پلن در checkLimit('file_upload_size') اعمال می‌شود
const SOURCE_CHAR_CEILING = 100000;
function safeSource(value, max) {
  return String(value || '')
    .replace(/\u0000/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\r/g, '\n')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, max);
}

function finiteNum(v, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function sanitizeFigure(raw) {
  if (!raw || typeof raw !== 'object') return null;
  const kind = String(raw.kind || raw.type || '').toLowerCase().trim();
  if (!['function', 'scatter', 'bar', 'geometry', 'table', 'number_line', 'circuit', 'pie', 'grid', 'line', 'image', 'passage', 'timeline', 'venn', 'periodic'].includes(kind)) return null;
  const out = { kind };
  if (raw.title) out.title = safeText(raw.title, 80);
  if (raw.label) out.label = safeText(raw.label, 80);
  if (kind === 'function') {
    const fn = String(raw.fn || raw.expr || '').slice(0, 80);
    if (!fn) return null;
    out.fn = fn;
    out.xMin = finiteNum(raw.xMin, -5);
    out.xMax = finiteNum(raw.xMax, 5);
    if (raw.yMin != null) out.yMin = finiteNum(raw.yMin);
    if (raw.yMax != null) out.yMax = finiteNum(raw.yMax);
    return out;
  }
  if (kind === 'scatter') {
    const pts = Array.isArray(raw.points) ? raw.points.slice(0, 40) : [];
    out.points = pts.map((p) => {
      if (Array.isArray(p)) return { x: finiteNum(p[0]), y: finiteNum(p[1]) };
      return { x: finiteNum(p && p.x), y: finiteNum(p && p.y) };
    });
    out.xLabel = safeText(raw.xLabel, 24);
    out.yLabel = safeText(raw.yLabel, 24);
    return out.points.length ? out : null;
  }
  if (kind === 'bar' || kind === 'pie') {
    const items = Array.isArray(raw.items) ? raw.items.slice(0, 12) : [];
    out.items = items.map((it) => ({ label: safeText(it && it.label, 24), value: finiteNum(it && it.value) }));
    return out.items.length ? out : null;
  }
  if (kind === 'grid' || kind === 'line') {
    const pts = Array.isArray(raw.points) ? raw.points.slice(0, 40) : [];
    out.points = pts.map((p) => {
      if (Array.isArray(p)) return { x: finiteNum(p[0]), y: finiteNum(p[1]) };
      return { x: finiteNum(p && p.x), y: finiteNum(p && p.y) };
    });
    out.xLabel = safeText(raw.xLabel, 24);
    out.yLabel = safeText(raw.yLabel, 24);
    return out;
  }
  if (kind === 'image') {
    const src = String(raw.src || '');
    if (!src.startsWith('data:image/')) return null;
    out.src = src.slice(0, 480000);
    out.title = safeText(raw.title, 80);
    return out;
  }
  if (kind === 'passage') {
    out.text = safeText(raw.text, 4000);
    out.dir = raw.dir === 'ltr' ? 'ltr' : 'rtl';
    out.title = safeText(raw.title, 80);
    return out.text ? out : null;
  }
  if (kind === 'timeline') {
    out.events = Array.isArray(raw.events) ? raw.events.slice(0, 10).map((ev) => ({
      year: safeText(ev && ev.year, 24),
      label: safeText(ev && ev.label, 80),
    })) : [];
    return out.events.length ? out : null;
  }
  if (kind === 'venn') {
    out.sets = Array.isArray(raw.sets) ? raw.sets.slice(0, 3).map((s) => ({ label: safeText(s && s.label, 24) })) : [{ label: 'A' }, { label: 'B' }];
    return out;
  }
  if (kind === 'periodic') {
    out.symbols = Array.isArray(raw.symbols) ? raw.symbols.slice(0, 12).map((s) => safeText(s, 4)).filter(Boolean) : [];
    return out;
  }
  if (kind === 'table') {
    const headers = Array.isArray(raw.headers) ? raw.headers.slice(0, 8).map((h) => safeText(h, 24)) : [];
    const rows = Array.isArray(raw.rows) ? raw.rows.slice(0, 10).map((r) => (Array.isArray(r) ? r.slice(0, 8).map((c) => safeText(c, 24)) : [])) : [];
    out.headers = headers;
    out.rows = rows;
    return headers.length || rows.length ? out : null;
  }
  if (kind === 'number_line') {
    out.min = finiteNum(raw.min, -5);
    out.max = finiteNum(raw.max, 5);
    if (out.max <= out.min) out.max = out.min + 10;
    out.marks = Array.isArray(raw.marks) ? raw.marks.slice(0, 12).map((m) => ({
      value: finiteNum(m && (m.value ?? m.x)),
      label: safeText((m && m.label) || '', 12),
    })) : [];
    return out;
  }
  if (kind === 'circuit') {
    out.arrangement = /parallel/i.test(String(raw.arrangement || '')) ? 'parallel' : 'series';
    const els = Array.isArray(raw.elements) ? raw.elements.slice(0, 8) : [];
    out.elements = els.map((el) => ({
      type: /battery|resistor|lamp|switch/i.test(String(el && el.type || '')) ? String(el.type).toLowerCase() : 'resistor',
      label: safeText(el && el.label, 12),
      value: safeText(el && el.value, 12),
    }));
    return out.elements.length ? out : null;
  }
  const shapes = Array.isArray(raw.shapes) ? raw.shapes.slice(0, 12) : [];
  out.shapes = shapes.map((sh) => ({
    type: safeText(sh && sh.type, 20) || 'polygon',
    points: Array.isArray(sh && sh.points) ? sh.points.slice(0, 8).map((p) => [finiteNum(p && (p[0] ?? p.x)), finiteNum(p && (p[1] ?? p.y))]) : [],
    center: Array.isArray(sh && sh.center) ? [finiteNum(sh.center[0]), finiteNum(sh.center[1])] : undefined,
    r: sh && sh.r != null ? finiteNum(sh.r, 1) : undefined,
    labels: Array.isArray(sh && sh.labels) ? sh.labels.slice(0, 8).map((t) => safeText(t, 8)) : undefined,
    label: sh && sh.label ? safeText(sh.label, 12) : undefined,
  }));
  return out.shapes.length ? out : null;
}

function buildPrompt(config, sourceText, subjectKind, lang, meta) {
  return buildGenerationPrompt(config, sourceText, subjectKind, lang, meta);
}

function parseJsonContent(content) {
  return parseModelJson(content);
}

function extractMessageContent(response) {
  const choice = response && response.choices && response.choices[0];
  const msg = choice && choice.message;
  if (!msg) return '';
  return contentToText(msg.content);
}

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, Math.max(0, Number(ms) || 0)));
}

let upstreamBusyUntil = 0;

function classifyUpstream(error) {
  const status = Number((error && (error.status || error.statusCode || (error.response && error.response.status))) || 0);
  const msg = String((error && error.message) || '');
  const type = String((error && (error.type || error.code)) || '');
  const blob = `${msg} ${type}`;
  if (/insufficient(?:\s+user)?\s*quota|exceeded your (?:current )?quota|quota[_ ]exceeded|remaining quota|billing/i.test(blob)) {
    return 'provider_quota';
  }
  if (status === 429 || /too many requests|rate[_ ]limit|rateLimit/i.test(blob)) {
    return 'rate_limit';
  }
  return null;
}

function retryAfterMs(error) {
  const headers = (error && error.headers) || (error && error.response && error.response.headers) || {};
  const raw = headers['retry-after'] || headers['Retry-After'] || (typeof headers.get === 'function' ? headers.get('retry-after') : null);
  const sec = Number(raw);
  if (Number.isFinite(sec) && sec > 0) return Math.min(20000, sec * 1000);
  return 2500;
}

function generationModels() {
  const primary = sanitizeSecret(process.env.GENERATION_MODEL || 'gemini-2.5-flash');
  const extra = String(process.env.GENERATION_FALLBACK_MODELS || 'gemini,gemini-2-flash,chatgpt')
    .split(',')
    .map((s) => sanitizeSecret(s))
    .filter(Boolean);
  const out = [];
  [primary, ...extra].forEach((m) => { if (m && !out.includes(m)) out.push(m); });
  return out.slice(0, 3);
}

async function callGapGpt(payload, timeoutMs) {
  const base = sanitizeSecret(process.env.GAPGPT_BASE_URL || 'https://api.gapgpt.app/v1').replace(/\/$/, '');
  const key = sanitizeSecret(process.env.GAPGPT_API_KEY);
  if (!key) {
    const err = new Error('سرویس ساخت آزمون در حال حاضر پیکربندی نشده است');
    err.status = 503;
    throw err;
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), timeoutMs || Number(process.env.GENERATION_TIMEOUT_MS || 120000));
  let res;
  try {
    res = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model: payload.model,
        messages: payload.messages,
        temperature: payload.temperature,
        max_tokens: payload.max_tokens,
      }),
      signal: ctrl.signal,
    });
  } catch (e) {
    if (e && e.name === 'AbortError') {
      const err = new Error('timeout');
      err.code = 'ETIMEDOUT';
      throw err;
    }
    throw e;
  } finally {
    clearTimeout(timer);
  }
  const raw = await res.text();
  let json = {};
  try { json = raw ? JSON.parse(raw) : {}; } catch (_) {}
  if (!res.ok) {
    const msg = redactUpstream(
      (json && json.error && (json.error.message || json.error)) || json.message || raw.slice(0, 180) || `upstream ${res.status}`
    );
    const err = new Error(String(msg));
    err.status = res.status;
    err.type = json && json.error && json.error.type;
    err.code = json && json.error && json.error.code;
    throw err;
  }
  recordAiUsage({ op: payload.meterOp || 'exam', model: payload.model, requestedMaxTokens: payload.max_tokens, messages: payload.messages, response: json });
  return json;
}

function tokenAttempts() {
  const primary = Number(process.env.GENERATION_MAX_TOKENS || 8192);
  const out = [];
  [primary, 4096, 2048].forEach((n) => {
    const v = Number(n);
    if (v > 0 && !out.includes(v)) out.push(v);
  });
  return out;
}

function isAuthError(error) {
  const status = Number((error && (error.status || error.statusCode)) || 0);
  const msg = String((error && error.message) || '');
  return status === 401 || /invalid api key|incorrect api key|authentication|unauthoriz/i.test(msg);
}

function describeGenError(error) {
  const status = Number((error && (error.status || error.statusCode || (error.response && error.response.status))) || 0);
  const msg = String((error && error.message) || '');
  const code = String((error && error.code) || '');
  const upstream = classifyUpstream(error);
  if (code === 'ETIMEDOUT' || code === 'ECONNABORTED' || /timeout|timed out|deadline/i.test(msg)) {
    return {
      http: 504,
      error: 'GEN_TIMEOUT',
      message: 'ساخت آزمون طول کشید. تعداد سؤال را کمتر کنید و دوباره تلاش کنید.',
    };
  }
  if (upstream === 'provider_quota') {
    return {
      http: 503,
      error: 'GEN_UPSTREAM_QUOTA',
      message: 'اعتبار سرویس تولید سؤال تمام شده است. حساب GapGPT را شارژ کنید و بعد دوباره تلاش کنید.',
    };
  }
  if (upstream === 'rate_limit') {
    return {
      http: 429,
      error: 'GEN_UPSTREAM_LIMIT',
      message: 'سرویس تولید سؤال الان شلوغ است. ۲۰ تا ۳۰ ثانیه صبر کنید و فقط یک‌بار دوباره بزنید.',
    };
  }
  if (status === 401 || status === 403 || status === 404) {
    return {
      http: 503,
      error: status === 404 ? 'GEN_UPSTREAM_MODEL' : 'GEN_UPSTREAM_AUTH',
      message: 'سرویس تولید سؤال الان پاسخ نداد. ۲ دقیقه صبر کنید و فقط یک‌بار دوباره بزنید. اگر باز تکرار شد، پیکربندی سرویس هوش مصنوعی روی سرور را بررسی کنید.',
    };
  }
  if (status === 413 || /context length|too large|maximum context/i.test(msg)) {
    return {
      http: 400,
      error: 'GEN_SOURCE_TOO_LONG',
      message: 'منبع آزمون خیلی طولانی است. فصل کمتری انتخاب کنید یا جزوه را کوتاه‌تر کنید.',
    };
  }
  if (/سوال|قابل خواندن|متن منبع|پایه و کتاب|کنترل کیفیت/i.test(msg)
      && !/position\s+\d+|Unexpected token|JSON\.parse/i.test(msg)) {
    return { http: 500, error: 'GEN_OUTPUT', message: msg };
  }
  return {
    http: 500,
    error: 'GEN_FAILED',
    message: 'ساخت آزمون کامل نشد. دوباره تلاش کنید. اگر تکرار شد تعداد سؤال را کمتر کنید.',
  };
}

function tfLike(value) {
  return /^(درست|نادرست|صحیح|غلط|true|false)$/i.test(String(value || '').trim());
}

function realOptions(q) {
  const opts = Array.isArray(q && q.options) ? q.options : [];
  return opts.filter((o) => o && !isDummyOption(o.text));
}

function typableMathAnswer(s) {
  let t = String(s || '');
  t = t.replace(/\$+/g, '');
  t = t.replace(/\\frac\{([^{}]+)\}\{([^{}]+)\}/g, '$1/$2');
  t = t.replace(/\\sqrt\{([^{}]+)\}/g, '$1');
  t = t.replace(/\\mathrm\{([^{}]+)\}/g, '$1');
  t = t.replace(/\\ce\{([^{}]+)\}/g, '$1');
  t = t.replace(/\\[a-zA-Z]+/g, '');
  t = t.replace(/[{}]/g, '');
  t = t.replace(/\s+/g, ' ').trim();
  return t || s;
}

function inferType(q, requestedType) {
  if (requestedType !== 'mixed') return requestedType;
  const declared = String(q && q.type || '').toLowerCase().trim();
  const mapped = {
    mcq: 'mcq', multiple: 'mcq', 'multiple-choice': 'mcq',
    tf: 'tf', 'true/false': 'tf', truefalse: 'tf', boolean: 'tf',
    fitb: 'fitb', fill: 'fitb', 'fill-in': 'fitb', 'fill_in_the_blank': 'fitb',
    short: 'short', essay: 'short',
  }[declared] || null;
  const prompt = String(q && q.prompt || '');
  const opts = realOptions(q);
  if (opts.length === 2 && opts.every((o) => tfLike(o.text) || tfLike(o.id))) return 'tf';
  if (/_{3,}|جا[یي]\s*خال/.test(prompt)) return 'fitb';
  if (mapped === 'tf') return 'tf';
  if (mapped === 'fitb') return 'fitb';
  if (mapped === 'short') return 'short';
  if (opts.length >= 3) return 'mcq';
  if (opts.length === 0) return 'short';
  if (opts.length === 2) return 'short';
  return mapped || 'short';
}

function shapeTf(q) {
  const ans = String(q.correct_answer || '').trim();
  const falsey = /^(false|نادرست|غلط|no|0)$/i.test(ans);
  const truthy = /^(true|درست|صحیح|yes|1)$/i.test(ans);
  let isTrue = true;
  const opts = Array.isArray(q.options) ? q.options : [];
  const tOpt = opts.find((o) => String(o.id) === 'true' || o.text === 'درست');
  const fOpt = opts.find((o) => String(o.id) === 'false' || o.text === 'نادرست');
  if (fOpt && fOpt.is_correct === true) isTrue = false;
  else if (tOpt && tOpt.is_correct === true) isTrue = true;
  else if (falsey) isTrue = false;
  else if (truthy) isTrue = true;
  return [
    { id: 'true', text: 'درست', is_correct: isTrue },
    { id: 'false', text: 'نادرست', is_correct: !isTrue },
  ];
}

function shapeMcq(q) {
  const opts = realOptions(q).slice(0, 4);
  if (opts.length < 3) return null;
  let hasCorrect = false;
  const mapped = opts.map((opt, idx) => {
    const isCorrect = opt.is_correct === true && !hasCorrect;
    if (isCorrect) hasCorrect = true;
    return {
      id: safeText(opt.id, 10) || String.fromCharCode(97 + idx),
      text: latexText(opt.text, 700),
      is_correct: isCorrect,
    };
  }).filter((o) => o.text);
  if (mapped.length < 3) return null;
  if (!hasCorrect) mapped[0].is_correct = true;
  return mapped;
}

const TYPE_POINT_W = { tf: 1, mcq: 1.5, fitb: 2, short: 3.5 };
const DIFF_POINT_W = { 1: 0.8, 2: 0.9, 3: 1, 4: 1.25, 5: 1.5, آسان: 0.85, متوسط: 1, سخت: 1.35 };

function questionWeight(q) {
  const tw = TYPE_POINT_W[q && q.type] || 2;
  const d = q && q.difficulty;
  const dw = DIFF_POINT_W[d] || DIFF_POINT_W[Number(d)] || 1;
  return Math.max(0.5, tw * dw);
}

function scalePointsTo20(questions) {
  const list = Array.isArray(questions) ? questions : [];
  const n = list.length;
  if (!n) return list;
  const raw = list.map((q) => {
    const p = Number(q.points);
    return Number.isFinite(p) && p > 0 ? p : 0;
  });
  const sumRaw = raw.reduce((a, b) => a + b, 0);
  const unique = new Set(raw.map((p) => p.toFixed(1)));
  const allEqual = unique.size <= 1;
  const weights = (!sumRaw || allEqual)
    ? list.map(questionWeight)
    : raw.map((p) => Math.max(0.5, p));
  if (Math.abs(sumRaw - 20) < 0.049 && !allEqual) {
    return list.map((q, i) => ({ ...q, points: Math.round(raw[i] * 2) / 2 }));
  }
  const sumW = weights.reduce((a, b) => a + b, 0) || n;
  const scaled = weights.map((p) => Math.max(0.5, Math.round((p / sumW) * 20 * 2) / 2));
  let s = scaled.reduce((a, b) => a + b, 0);
  let guard = 0;
  const rank = (i) => (TYPE_POINT_W[list[i] && list[i].type] || 2);
  while (Math.abs(s - 20) > 0.049 && guard < 80) {
    if (s < 20) {
      let i = 0;
      for (let k = 1; k < n; k++) if (rank(k) > rank(i) || (rank(k) === rank(i) && scaled[k] <= scaled[i])) i = k;
      scaled[i] += 0.5;
      s += 0.5;
    } else {
      let i = 0;
      for (let k = 1; k < n; k++) {
        if (scaled[k] <= 0.5) continue;
        if (scaled[i] <= 0.5 || rank(k) < rank(i) || (rank(k) === rank(i) && scaled[k] >= scaled[i])) i = k;
      }
      if (scaled[i] <= 0.5) break;
      scaled[i] -= 0.5;
      s -= 0.5;
    }
    guard += 1;
  }
  return list.map((q, i) => ({ ...q, points: scaled[i] }));
}

function normalizeExam(data, config) {
  if (!data || typeof data !== 'object') data = {};
  if (!data.exam || typeof data.exam !== 'object' || Array.isArray(data.exam)) {
    const qs = Array.isArray(data.exam) ? data.exam : [];
    data.exam = { questions: qs, title: data.title };
  }
  let questions = Array.isArray(data.exam.questions) ? data.exam.questions : [];
  if (!questions.length && Array.isArray(data.questions)) questions = data.questions;
  questions = questions.filter((q) => q && !isNonLessonQuestion(q));
  if (!questions.length) throw new Error('هیچ سوال درسی تولید نشد. متن منبع را بررسی کنید و دوباره تلاش کنید.');

  const requestedType = examTypeToInternal(config.exam_type);
  const difficultyLevel = config.difficulty === 'آسان' ? 1 : config.difficulty === 'سخت' ? 5 : 3;

  data.exam.id = safeText(data.exam.id, 80) || `exam_${Date.now()}`;
  data.exam.title = safeText(data.exam.title, 160) || `آزمون ${config.exam_type}`;
  data.exam.type = requestedType;
  data.exam.difficulty = config.difficulty;
  data.exam.questions = questions.slice(0, config.num_questions).map((q, i) => {
    let type = inferType(q, requestedType);
    const fixed = {
      q_id: safeText(q.q_id, 40) || `q_${i + 1}`,
      type,
      prompt: latexText(q.prompt, 2000) || `سوال ${i + 1}`,
      options: [],
      correct_answer: latexText(q.correct_answer, 1000),
      figure: sanitizeFigure(q.figure || q.plot || q.graph),
      concept_tags: Array.isArray(q.concept_tags) ? q.concept_tags.slice(0, 5).map(t => safeText(t, 40)).filter(Boolean) : [],
      difficulty: (Number(q.difficulty) >= 1 && Number(q.difficulty) <= 5)
        ? Number(q.difficulty)
        : (q.difficulty === 'آسان' ? 1 : q.difficulty === 'سخت' ? 5 : difficultyLevel),
      points: Number.isFinite(Number(q.points)) && Number(q.points) > 0 ? Math.max(0.5, Math.min(8, Number(q.points))) : 0,
      explanation: latexText(q.explanation, 800),
      solution_steps: latexText(q.solution_steps, 1200),
      common_mistake: latexText(q.common_mistake, 400),
    };

    if (type === 'mcq') {
      const mapped = shapeMcq(q);
      if (!mapped) {
        const real = realOptions(q);
        if (real.length === 2 && real.every((o) => tfLike(o.text) || tfLike(o.id))) {
          type = 'tf';
        } else {
          type = 'short';
          const hit = real.find((o) => o.is_correct) || real[0];
          if (hit && !fixed.correct_answer) fixed.correct_answer = safeText(hit.text, 1000);
        }
        fixed.type = type;
      } else {
        fixed.options = mapped;
        fixed.correct_answer = '';
      }
    }
    if (fixed.type === 'tf') {
      fixed.options = shapeTf(q);
      fixed.correct_answer = '';
    } else if (fixed.type === 'fitb' || fixed.type === 'short') {
      fixed.options = [];
      if (fixed.type === 'fitb' && !fixed.prompt.includes('______')) fixed.prompt += ' ______';
      if (!fixed.correct_answer) {
        const hit = realOptions(q).find((o) => o.is_correct) || realOptions(q)[0];
        fixed.correct_answer = hit ? safeText(hit.text, 1000) : 'پاسخ صحیح';
      }
      if (config._subjectKind === 'stem') {
        const ans = String(fixed.correct_answer || '');
        if (/[\$\\^√∆Δ∫∑±×÷]|\\frac|\\sqrt|\\delta|توان|رادیکال|دلتا/.test(ans)) {
          const mapped = shapeMcq(q);
          if (mapped) {
            fixed.type = 'mcq';
            fixed.options = mapped;
            fixed.correct_answer = '';
          } else {
            fixed.correct_answer = typableMathAnswer(ans);
          }
        }
      }
    }
    return fixed;
  });
  data.exam.questions = scalePointsTo20(data.exam.questions);

  data.grading_instructions = data.grading_instructions || { weights: { mcq: 1, tf: 1, fitb: 2, short: 2 } };
  data.feedback_template = data.feedback_template || { fa: `${safeText(config.user_name, 60) || 'کاربر'} عزیز، نمره شما {{score}} از {{total}} است.` };
  data.ui_theme = data.ui_theme || { primary: '#1E40AF', accent: '#3B82F6', background: '#F9FAFB', text_on_primary: '#FFFFFF' };
  return data;
}

const generateExam = async (req, res) => {
  let jobId = null;
  try {
    if (!process.env.GAPGPT_API_KEY) {
      return res.status(503).json({ success: false, message: 'سرویس ساخت آزمون در حال حاضر پیکربندی نشده است' });
    }

    const userId = req.user.id;
    const panelRole = req.user.role === 'admin' ? 'teacher' : (req.user.role || 'student');
    const config = req.body || {};
    config.exam_type = EXAM_TYPES.includes(config.exam_type) ? config.exam_type : 'ترکیبی';
    config.difficulty = DIFFICULTIES.includes(config.difficulty) ? config.difficulty : 'متوسط';
    config.num_questions = Math.max(1, Math.min(100, Number(config.num_questions) || 5));
    config.user_name = safeText(config.user_name, 80);
    config.chapter_filter = safeText(config.chapter_filter, 120);
    config.chapter_filter_end = safeText(config.chapter_filter_end, 120);
    config.grade_id = Number(config.grade_id || 0) || null;
    config.textbook_id = Number(config.textbook_id || 0) || null;
    config.subject_id = Number(config.subject_id || 0) || null;
    config.chapter_ids = Array.isArray(config.chapter_ids) ? config.chapter_ids.map(Number).filter(Boolean) : [];
    config.topic_ids = Array.isArray(config.topic_ids) ? config.topic_ids.map(Number).filter(Boolean) : [];
    config.subtopic_ids = Array.isArray(config.subtopic_ids) ? config.subtopic_ids.map(Number).filter(Boolean) : [];
    const bookletRaw = safeSource(config.booklet_text || config.source_text, SOURCE_CHAR_CEILING);
    // سقف متن منبع بر اساس تعداد کاراکتر پلن (نه مگابایت)
    const srcCheck = await svc.checkLimit(userId, 'file_upload_size', { capValue: bookletRaw.length });
    if (!srcCheck.allowed) {
      return res.status(429).json({ success: false, message: srcCheck.message || 'متن منبع بیش از حد مجاز پلن شماست', error: 'FILE_SIZE_LIMIT', redirect: srcCheck.redirect || '/dashboard/subscription' });
    }
    const sourceCharLimit = Number(srcCheck.limit) > 0 ? Number(srcCheck.limit) : 12000;

    let pack = null;
    try {
      if (config.textbook_id || config.grade_id || config.subject_id) {
        pack = await curriculum.loadPack(config);
      }
    } catch (e) {
      logger.warn('loadPack:', e.message);
    }

    const hasCurriculum = !!(pack && (pack.book || pack.grade || pack.subject));
    const bookletInfo = curriculum.analyzeBookletCode(bookletRaw, pack);
    if (bookletInfo.used) {
      try { await curriculum.saveBookletAnalysis(userId, bookletRaw, bookletInfo); } catch (_) {}
    }

    let sourceText = '';
    let prepared = { text: '', subjectKind: (pack && pack.subject && pack.subject.kind) || 'memory', lang: 'fa', isStem: false, filterApplied: false };
    if (hasCurriculum) {
      sourceText = curriculum.packToSource(pack);
      if (bookletInfo.aligned) sourceText += '\n\nجزوه تکمیلی (فقط مطالب منطبق با فصل‌های انتخاب‌شده):\n' + bookletInfo.aligned;
      prepared.subjectKind = pack.subject && pack.subject.kind ? pack.subject.kind : prepared.subjectKind;
      prepared.isStem = prepared.subjectKind === 'stem';
      if (pack.subject && /english/i.test(pack.subject.slug || '')) prepared.lang = 'en';
      if (pack.subject && /arabic/i.test(pack.subject.slug || '')) prepared.lang = 'ar';
    } else {
      config.source_text = bookletRaw;
      try { prepared = prepareSource(config); } catch (prepErr) { logger.warn('prepareSource failed:', prepErr.message); }
      sourceText = (prepared.text && prepared.text.length >= 10) ? prepared.text : bookletRaw;
    }
    // متن کاتالوگ (بانک درس) قبلاً تا ۱۴٬۰۰۰ کاراکتر بریده می‌شد؛ این کف حفظ شده است.
    // سقف پلن برای متن بارگذاری‌شدهٔ کاربر در بالا (srcCheck) اعمال می‌شود.
    const sendCap = Math.max(sourceCharLimit, 14000);
    if (sourceText.length > sendCap) sourceText = sourceText.slice(0, sendCap);
    config.source_text = sourceText;

    if (!hasCurriculum && sourceText.length < 10) {
      if (config.grade_id || config.textbook_id) {
        return res.status(503).json({
          success: false,
          message: 'بانک درس‌ها الان در دسترس نبود. کمی بعد دوباره تلاش کنید.',
          error: 'CURRICULUM_UNAVAILABLE',
          build: 'gen-fix-v6',
        });
      }
      return res.status(400).json({ success: false, message: 'پایه و کتاب را انتخاب کنید یا جزوه/متن منبع وارد کنید' });
    }

    const examCheck = await svc.checkLimit(userId, 'exam_generation', { amount: 1 });
    if (!examCheck.allowed) {
      return res.status(429).json({ success: false, message: examCheck.message, error: 'LIMIT_REACHED', redirect: examCheck.redirect || '/dashboard/subscription' });
    }
    const qCheck = await svc.checkLimit(userId, 'exam_questions_per_exam', { capValue: config.num_questions });
    if (!qCheck.allowed) {
      return res.status(429).json({ success: false, message: qCheck.message, error: 'QUESTION_LIMIT_EXCEEDED', redirect: qCheck.redirect || '/dashboard/subscription' });
    }
    if (bookletRaw.length > 10) {
      const sizeMB = Buffer.byteLength(bookletRaw, 'utf8') / (1024 * 1024);
      const fileCheck = await svc.checkLimit(userId, 'file_upload_size', { capValue: sizeMB });
      if (!fileCheck.allowed) {
        return res.status(429).json({ success: false, message: `حجم متن منبع بیش از حد مجاز پلن شما است`, error: 'FILE_SIZE_LIMIT', redirect: fileCheck.redirect || '/dashboard/subscription' });
      }
    }

    let aiReserve = { allowed: true, remaining: null, limit: null };
    try {
      aiReserve = await reserveAiGenerationQuota(userId, req.user.role, {
        inputChars: sourceText.length,
        questions: config.num_questions
      });
    } catch (quotaErr) {
      logger.warn('AI quota tracking failed:', quotaErr.message);
    }
    if (!aiReserve.allowed) {
      return res.status(429).json({
        success: false,
        message: `سقف روزانه ساخت آزمون با سرویس تولید سوال تکمیل شده است. لطفاً بعداً دوباره تلاش کنید.`,
        error: 'AI_DAILY_LIMIT_REACHED',
        limit: { used: aiReserve.used, max: aiReserve.limit, remaining: aiReserve.remaining }
      });
    }

    const blueprint = makeBlueprint(config, pack || { chapters: [], bookTitle: '' });
    let policyText = GENERAL_STANDARDS;
    try {
      policyText = `${GENERAL_STANDARDS}\n\n${policyToPrompt(pack && pack.subject, pack && pack.chapters)}\n`;
    } catch (polErr) {
      logger.warn('policyToPrompt:', polErr.message);
    }
    const bookletNote = bookletInfo.warnings && bookletInfo.warnings.length
      ? '- هشدار جزوه: ' + bookletInfo.warnings.join(' ')
      : (bookletInfo.used ? '- جزوه فقط تکمیلی است و خارج از فصل‌های انتخاب‌شده استفاده نشود.' : '- جزوه‌ای بارگذاری نشده.');

    try {
      jobId = await curriculum.createJob(userId, panelRole, {
        exam_type: config.exam_type,
        num_questions: config.num_questions,
        grade_id: config.grade_id,
        textbook_id: config.textbook_id,
        chapter_ids: config.chapter_ids,
      });
    } catch (e) { logger.warn('createJob:', e.message); }

    try {
      const models = generationModels();
      const tokenBudgets = tokenAttempts();
      const callModel = async (content, temperature, meterOp) => {
        let lastErr = null;
        for (let mi = 0; mi < models.length; mi++) {
          const model = models[mi];
          for (let ti = 0; ti < tokenBudgets.length; ti++) {
            const payload = {
              model,
              messages: [{ role: 'user', content }],
              temperature,
              max_tokens: tokenBudgets[ti],
              meterOp: meterOp || 'exam',
            };
            try {
              const waitFor = upstreamBusyUntil - Date.now();
              if (waitFor > 0) await sleep(Math.min(waitFor, 20000));
              const response = await callGapGpt(payload);
              const out = extractMessageContent(response);
              try {
                await curriculum.logEvent({
                  userId, jobId, stage: 'generate', model,
                  inputChars: content.length, outputChars: out.length,
                });
              } catch (_) {}
              if (!String(out || '').trim()) {
                lastErr = new Error('پاسخ تولیدشده قابل خواندن نبود. لطفاً دوباره تلاش کنید.');
                continue;
              }
              return out;
            } catch (e) {
              lastErr = e;
              const status = Number(e.status || e.statusCode || 0);
              const kind = classifyUpstream(e);
              logger.warn(
                'callModel fail model=', model,
                'tokens=', tokenBudgets[ti],
                'status=', status,
                'msg=', String(e.message || '').slice(0, 180)
              );
              if (isAuthError(e)) throw e;
              if (kind === 'rate_limit') {
                const waitMs = retryAfterMs(e);
                upstreamBusyUntil = Date.now() + waitMs;
                await sleep(waitMs);
                try {
                  const response = await callGapGpt(payload);
                  const out = extractMessageContent(response);
                  if (String(out || '').trim()) return out;
                  lastErr = new Error('پاسخ تولیدشده قابل خواندن نبود. لطفاً دوباره تلاش کنید.');
                } catch (e2) {
                  throw e2;
                }
                break;
              }
              if (kind === 'provider_quota') throw e;
              if (status === 400 && ti < tokenBudgets.length - 1) continue;
              if (status === 403 || status === 404) {
                if (mi >= 1) throw e;
                break;
              }
              throw e;
            }
          }
        }
        throw lastErr || new Error('پاسخ تولیدشده قابل خواندن نبود. لطفاً دوباره تلاش کنید.');
      };

      const gn = Number((pack && pack.grade && pack.grade.grade_number) || config.grade_number || config.grade || 0);
      const ln = String((pack && pack.grade && (pack.grade.level_name || pack.grade.name_fa)) || config.grade_name || config.education_level || config.grade || '');
      let gradeBand = 'other';
      if ((gn >= 7 && gn <= 9) || /متوسطه\s*اول|راهنمایی|هفتم|هشتم|نهم/.test(ln)) gradeBand = 'middle';
      if ((gn >= 10 && gn <= 12) || /متوسطه\s*دوم|دبیرستان|دهم|یازدهم|دوازدهم/.test(ln)) gradeBand = 'high';
      const makeCurriculumPrompt = (cfg, src) => buildCurriculumAwarePrompt(
        cfg, src, prepared.subjectKind, prepared.lang,
        {
          policyText,
          blueprintText: blueprintPrompt(makeBlueprint(cfg, pack || {})),
          bookletNote,
          styleText: examStylePrompt(cfg, pack || {}),
          gradeBand,
        }
      );
      const makePlainPrompt = (cfg, src) => buildPrompt(
        cfg, src, prepared.subjectKind, prepared.lang,
        { ...prepared, styleText: examStylePrompt(cfg, pack || {}), gradeBand }
      );

      const tryParseExam = async (cfg, src, useCurriculum, meterOp) => {
        const prompt = (useCurriculum && hasCurriculum) ? makeCurriculumPrompt(cfg, src) : makePlainPrompt(cfg, src);
        const temp = prepared.subjectKind === 'stem' ? 0.45 : 0.3;
        return normalizeExam(parseJsonContent(await callModel(prompt, temp, meterOp)), { ...cfg, _subjectKind: prepared.subjectKind });
      };

      const fewer = Math.max(3, Math.min(Number(config.num_questions) || 5, 6));
      const attempts = [
        { cfg: config, src: sourceText, cur: hasCurriculum },
        { cfg: { ...config, num_questions: fewer }, src: sourceText.slice(0, 5000), cur: hasCurriculum },
      ];
      let parsed = null;
      let lastErr = null;
      for (let i = 0; i < attempts.length; i++) {
        try {
          parsed = await tryParseExam(attempts[i].cfg, attempts[i].src, attempts[i].cur, `exam_attempt_${i + 1}`);
          if (parsed && parsed.exam && parsed.exam.questions && parsed.exam.questions.length) break;
        } catch (err) {
          lastErr = err;
          logger.warn(`generateExam attempt ${i + 1} failed:`, err.message, 'status=', err.status || err.statusCode || '');
          const kind = classifyUpstream(err);
          if (kind === 'rate_limit' || kind === 'provider_quota') break;
          if (/timeout|timed out|ETIMEDOUT|deadline/i.test(String(err.message || '')) || err.code === 'ETIMEDOUT') {
            break;
          }
        }
      }
      if (!parsed || !parsed.exam || !parsed.exam.questions || !parsed.exam.questions.length) {
        throw lastErr || new Error('هیچ سوال درسی تولید نشد. دوباره تلاش کنید.');
      }

      let data = parsed;
      const qcMode = (panelRole === 'teacher' || panelRole === 'university') ? 'teacher' : 'student';
      const chapterTitles = ((pack && pack.chapters) || []).map((c) => c.title);
      let gated = applyQualityGate(data.exam.questions, { chapterTitles }, qcMode);

      if (qcMode === 'student' && gated.questions.length < Math.max(1, Math.ceil(config.num_questions * 0.5))) {
        const missing = Math.max(1, config.num_questions - gated.questions.length);
        try {
          const extra = await tryParseExam({ ...config, num_questions: missing }, sourceText.slice(0, 6000), hasCurriculum, 'exam_replacement');
          const extraGated = applyQualityGate(extra.exam.questions, { chapterTitles }, 'student');
          gated.questions = gated.questions.concat(extraGated.questions).slice(0, config.num_questions);
          gated.reports = gated.reports.concat(extraGated.reports);
        } catch (fillErr) {
          logger.warn('replacement generate failed:', fillErr.message);
        }
      }

      if (!gated.questions.length && data.exam.questions.length) {
        gated = { questions: data.exam.questions, reports: gated.reports || [] };
      }
      if (!gated.questions.length) {
        throw new Error('هیچ سوال معتبری پس از کنترل کیفیت باقی نماند');
      }
      data.exam.questions = gated.questions;
      data.qc = { reports: gated.reports, booklet: bookletInfo.warnings || [] };
      data.blueprint = blueprint;
      data.review_required = qcMode === 'teacher';
      data.curriculum = hasCurriculum ? {
        grade: pack.grade && pack.grade.name_fa,
        book: pack.bookTitle,
        content_status: pack.contentStatus,
        chapters: chapterTitles,
      } : null;
      data.job_id = jobId;

      try {
        if (jobId) {
          await curriculum.finishJob(jobId, { status: 'ready', blueprint, result: data, qc: gated.reports });
          await curriculum.saveQuestionVersions(jobId, gated.questions, gated.reports);
        }
      } catch (e) { logger.warn('finishJob:', e.message); }

      res.json({
        success: true,
        data,
        meta: {
          aiUsage: { remainingToday: aiReserve.remaining, dailyLimit: aiReserve.limit },
          review_required: data.review_required,
          build: 'gen-fix-v6',
        },
      });
    } catch (genError) {
      await refundAiGenerationQuota(userId);
      try { if (jobId) await curriculum.finishJob(jobId, { status: 'failed', error: genError.message }); } catch (_) {}
      throw genError;
    }
  } catch (error) {
    logger.error('Generate exam error:', error.message, 'status=', error.status || error.statusCode || '', 'type=', error.type || error.code || '');
    if (res.headersSent) return;
    const described = describeGenError(error);
    res.status(described.http).json({
      success: false,
      message: described.message,
      error: described.error,
      build: 'gen-fix-v6',
    });
  }
};

const analyzeExam = async (req, res) => {
  try {
    if (!process.env.GAPGPT_API_KEY) {
      return res.status(503).json({ success: false, message: 'سرویس تحلیل در دسترس نیست' });
    }
    const userId = req.user && req.user.id;
    if (!userId) return res.status(401).json({ success: false, message: 'وارد شوید' });

    const body = req.body || {};
    const compact = body.compact === true || (body.profile && typeof body.profile === 'object');
    const questions = Array.isArray(body.questions) ? body.questions.slice(0, compact ? 5 : 8) : [];
    if (!compact && !questions.length) {
      return res.status(400).json({ success: false, message: 'داده آزمون برای تحلیل کافی نیست' });
    }

    const prompt = buildAnalysisPrompt({
      exam_title: safeText(body.exam_title, 120),
      score_percentage: Number(body.score_percentage) || Number(body.profile && body.profile.pct) || 0,
      compact,
      profile: compact ? body.profile : null,
      questions: questions.map((q) => ({
        prompt: safeText(q.prompt, 120),
        user_answer: safeText(q.user_answer, 40),
        correct_answer: safeText(q.correct_answer, 40),
        concept_tags: Array.isArray(q.concept_tags) ? q.concept_tags.slice(0, 2) : [],
        is_correct: q.is_correct === true,
      })),
    });

    const aiReserve = await reserveAiGenerationQuota(userId, req.user.role, {
      inputChars: prompt.length,
      questions: 0,
    });
    if (!aiReserve.allowed) {
      return res.status(429).json({ success: false, message: 'سقف روزانه سرویس تحلیل تکمیل شده است', error: 'AI_DAILY_LIMIT_REACHED' });
    }

    try {
      const response = await client.chat.completions.create({
        model: process.env.GENERATION_MODEL || 'gemini-2.5-flash',
        messages: [
          { role: 'user', content: prompt },
        ],
        temperature: 0.2,
        max_tokens: 450,
      });
      recordAiUsage({ op: 'exam_analysis', model: process.env.GENERATION_MODEL || 'gemini-2.5-flash', requestedMaxTokens: 450, messages: [{ role: 'user', content: prompt }], response });
      const parsed = parseJsonContent(extractMessageContent(response));
      const insights = Array.isArray(parsed.insights)
        ? parsed.insights.slice(0, 4).map((x) => (typeof x === 'string'
          ? { text: safeText(x, 180) }
          : { text: safeText(x && x.text, 180), evidence: safeText(x && x.evidence, 120) })).filter((x) => x.text)
        : [];
      const data = {
        headline: safeText(parsed.headline, 140),
        insights,
        strengths: Array.isArray(parsed.strengths) ? parsed.strengths.slice(0, 2).map((x) => safeText(x, 140)).filter(Boolean) : [],
        focus: parsed.focus && typeof parsed.focus === 'object' ? {
          topic: safeText(parsed.focus.topic, 80),
          why: safeText(parsed.focus.why, 160),
          do_next: safeText(parsed.focus.do_next || parsed.focus.doNext, 160),
        } : null,
      };
      return res.json({ success: true, data });
    } catch (e) {
      await refundAiGenerationQuota(userId);
      throw e;
    }
  } catch (error) {
    logger.error('Analyze exam error:', error.message);
    return res.status(500).json({ success: false, message: 'تحلیل هوشمند انجام نشد' });
  }
};

const gradeOpenAnswers = async (req, res) => {
  try {
    const body = req.body || {};
    const items = Array.isArray(body.items) ? body.items.slice(0, 12).map((it) => ({
      id: String(it.id || ''),
      prompt: String(it.prompt || '').slice(0, 180),
      expected: String(it.expected || '').slice(0, 120),
      answer: String(it.answer || '').slice(0, 120),
    })).filter((it) => it.id) : [];
    if (!items.length) return res.json({ success: true, data: { grades: [] } });
    const gate = createGradingGate({ ownerId: req.user && req.user.id, isAdmin: req.user && req.user.role === 'admin' });
    const grades = await gradeOpenItems(items, {
      title: body.title,
      subject: body.subject,
      book: body.book,
      tags: body.tags,
    }, gate);
    return res.json({ success: true, data: { grades, ai_limit_reached: gate.capReached } });
  } catch (error) {
    logger.error('Grade open answers error:', error.message);
    return res.json({ success: true, data: { grades: [] } });
  }
};

function mapImportedQuestions(list, firstImage) {
  return (list || []).slice(0, 40).map((q, i) => {
    const type = ['mcq', 'tf', 'fitb', 'short'].includes(q && q.type) ? q.type : ((q && q.options && q.options.length >= 2) ? 'mcq' : 'short');
    let figure = sanitizeFigure(q && (q.figure || q.plot || q.graph));
    if (!figure && q && q.figure_from_upload && firstImage) {
      figure = { kind: 'image', src: String(firstImage).slice(0, 480000), title: '' };
    }
    const options = Array.isArray(q && q.options) ? q.options.slice(0, 6).map((o, idx) => ({
      id: safeText(o && o.id, 8) || String.fromCharCode(97 + idx),
      text: latexText(o && o.text, 500),
      is_correct: !!(o && o.is_correct),
    })) : [];
    return {
      q_id: safeText(q && q.q_id, 40) || `q_${i + 1}`,
      type,
      prompt: latexText(q && q.prompt, 4000) || String((q && q.prompt) || `سوال ${i + 1}`),
      options: type === 'mcq' || type === 'tf' ? (type === 'tf' ? [
        { id: 'true', text: 'درست', is_correct: options.some((o) => o.id === 'true' && o.is_correct) },
        { id: 'false', text: 'نادرست', is_correct: options.some((o) => o.id === 'false' && o.is_correct) },
      ] : options) : [],
      correct_answer: type === 'fitb' || type === 'short' ? latexText(q && q.correct_answer, 1000) : '',
      figure: figure || q.figure || null,
      concept_tags: Array.isArray(q && q.concept_tags) ? q.concept_tags.slice(0, 5).map((t) => safeText(t, 40)).filter(Boolean) : [],
      difficulty: Number(q && q.difficulty) >= 1 && Number(q.difficulty) <= 5 ? Number(q.difficulty) : 3,
      points: Number.isFinite(Number(q && q.points)) && Number(q.points) > 0 ? Math.max(0.5, Math.min(8, Number(q.points))) : 2,
      explanation: latexText(q && q.explanation, 800),
    };
  }).filter((q) => q.prompt);
}

const importPaper = async (req, res) => {
  try {
    const text = safeSource(req.body && req.body.text, 40000);
    // پشتیبانی از تصویر حذف شده است؛ فقط متن پذیرفته می‌شود
    if (!text.trim()) {
      return res.status(400).json({ success: false, message: 'متن برگه را بفرستید' });
    }

    const local = parseExamText(text);
    const firstImage = '';
    const localQs = mapImportedQuestions(local.questions || [], firstImage);
    const visual = /جدول|نمودار|شکل|محور|مدار|تناوبی|\btable\b|\bgraph\b|\bfigure\b|\bchart\b/i.test(text)
      || (String(text).match(/\|/g) || []).length >= 8;

    const needModel = localQs.length < 2 || visual;

    if (!needModel && localQs.length) {
      return res.json({ success: true, data: { title: '', questions: localQs, warning: '' } });
    }

    const prompt = `برگه آزمون معلم را به JSON آزمون آنلاین تبدیل کن. زبان خروجی فارسی است مگر سؤال به زبان دیگری باشد.
سؤال، گزینه، جدول، نمودار، شکل هندسی، مدار، محور اعداد، متن درک‌مطلب و پاسخ را اگر در برگه هست استخراج کن.
اگر پاسخ در برگه نیست correct_answer را خالی بگذار و is_correct نگذار.
فرمول را با $...$ بنویس.
figure فقط وقتی لازم است با این kindها: table,function,scatter,bar,pie,grid,line,number_line,geometry,circuit,passage,timeline,venn,periodic
فقط JSON بده:
{"title":"","questions":[{"type":"mcq","prompt":"","options":[{"id":"a","text":"","is_correct":false}],"correct_answer":"","figure":null,"figure_from_upload":false,"points":2,"explanation":""}]}
برگه:
${text}`;

    const content = [{ type: 'text', text: prompt }];

    try {
      const models = generationModels();
      let raw = '';
      let lastErr = null;
      for (let mi = 0; mi < models.length; mi++) {
        try {
          const response = await callGapGpt({
            model: models[mi],
            messages: [{ role: 'user', content }],
            temperature: 0.1,
            max_tokens: 8000,
            meterOp: 'paper_import',
          });
          raw = extractMessageContent(response);
          if (String(raw || '').trim()) break;
        } catch (e) {
          lastErr = e;
          if (isAuthError(e) || classifyUpstream(e) === 'provider_quota') throw e;
        }
      }
      if (!String(raw || '').trim() && text.trim()) {
        try {
          const response = await callGapGpt({
            model: models[0],
            messages: [{ role: 'user', content: prompt }],
            temperature: 0.1,
            max_tokens: 8000,
            meterOp: 'paper_import',
          });
          raw = extractMessageContent(response);
        } catch (e2) {
          lastErr = e2;
        }
      }
      if (!String(raw || '').trim()) throw lastErr || new Error('پاسخ خوانا نبود');
      const parsed = parseJsonContent(raw) || {};
      const list = Array.isArray(parsed.questions)
        ? parsed.questions
        : (parsed.exam && Array.isArray(parsed.exam.questions) ? parsed.exam.questions : []);
      const questions = mapImportedQuestions(list, firstImage);
      if (!questions.length && localQs.length) {
        return res.json({ success: true, data: { title: '', questions: localQs, warning: '' } });
      }
      if (!questions.length) {
        return res.status(422).json({ success: false, message: 'سؤالی از این برگه به دست نیامد' });
      }
      return res.json({
        success: true,
        data: {
          title: safeText(parsed.title || (parsed.exam && parsed.exam.title), 160),
          questions,
          warning: '',
        },
      });
    } catch (e) {
      if (localQs.length) {
        return res.json({ success: true, data: { title: '', questions: localQs, warning: 'سؤال‌ها از متن فایل ساخته شد.' } });
      }
      throw e;
    }
  } catch (error) {
    logger.error('importPaper error:', error.message);
    return res.status(503).json({
      success: false,
      message: 'الان نتوانستیم برگه را کامل بخوانیم. چند دقیقه بعد دوباره تلاش کنید یا متن را بچسبانید.',
    });
  }
};

module.exports = { generateExam, analyzeExam, gradeOpenAnswers, importPaper };
