const { stripExamForTaker } = require('./examPrivacy');

const REVEAL_MODES = ['immediate', 'delay', 'at', 'manual'];

function asObj(v) {
  return v && typeof v === 'object' && !Array.isArray(v) ? v : {};
}

function revealPolicy(raw, fallback = 'immediate') {
  const v = asObj(raw);
  const mode = REVEAL_MODES.includes(v.mode) ? v.mode : fallback;
  const out = { mode };
  if (mode === 'delay') {
    const mins = Number(v.delay_minutes);
    out.delay_minutes = Number.isFinite(mins) ? Math.max(0, Math.min(60 * 24 * 60, Math.round(mins))) : 0;
  }
  if (mode === 'at' && v.at) out.at = String(v.at).slice(0, 40);
  return out;
}

function parseSettings(config) {
  const c = asObj(config);
  const grants = {};
  Object.entries(asObj(c.retake_grants)).forEach(([k, val]) => {
    const n = Number(val);
    if (Number.isFinite(n) && n > 0) grants[String(k)] = Math.min(30, Math.floor(n));
  });
  const duration = Number(c.exam_duration);
  return {
    shuffle_questions: c.shuffle_questions === true,
    shuffle_options: c.shuffle_options === true,
    no_back: c.no_back === true,
    prevent_copy: c.prevent_copy === true,
    window_start: c.window_start ? String(c.window_start).slice(0, 40) : null,
    window_end: c.window_end ? String(c.window_end).slice(0, 40) : null,
    max_attempts: Math.max(1, Math.min(20, Number(c.max_attempts) || 1)),
    negative_mark: Math.max(0, Math.min(10, Math.round((Number(c.negative_mark) || 0) * 100) / 100)),
    score_reveal: revealPolicy(c.score_reveal),
    key_reveal: revealPolicy(c.key_reveal),
    solution_reveal: revealPolicy(c.solution_reveal),
    results_released_at: c.results_released_at ? String(c.results_released_at).slice(0, 40) : null,
    retake_grants: grants,
    exam_duration: Number.isFinite(duration) ? Math.max(1, Math.min(240, duration)) : 30,
  };
}

function sanitizeConfig(config) {
  const base = asObj(config);
  const s = parseSettings(base);
  return {
    ...base,
    shuffle_questions: s.shuffle_questions,
    shuffle_options: s.shuffle_options,
    no_back: s.no_back,
    prevent_copy: s.prevent_copy,
    window_start: s.window_start,
    window_end: s.window_end,
    max_attempts: s.max_attempts,
    negative_mark: s.negative_mark,
    score_reveal: s.score_reveal,
    key_reveal: s.key_reveal,
    solution_reveal: s.solution_reveal,
    results_released_at: s.results_released_at,
    retake_grants: s.retake_grants,
    exam_duration: s.exam_duration,
  };
}

function allowedAttempts(settings, studentId) {
  const s = settings.max_attempts ? settings : parseSettings(settings);
  return s.max_attempts + (s.retake_grants[String(studentId)] || 0);
}

function windowStatus(settings, now = new Date()) {
  const s = settings.max_attempts ? settings : parseSettings(settings);
  const t = now.getTime();
  if (s.window_start) {
    const start = Date.parse(s.window_start);
    if (Number.isFinite(start) && t < start) {
      return { ok: false, code: 'not_started', message: 'زمان شروع آزمون هنوز نرسیده است.' };
    }
  }
  if (s.window_end) {
    const end = Date.parse(s.window_end);
    if (Number.isFinite(end) && t > end) {
      return { ok: false, code: 'ended', message: 'مهلت این آزمون تمام شده است.' };
    }
  }
  return { ok: true };
}

function revealAllowed(policy, { submittedAt, releasedAt, now = new Date() } = {}) {
  const p = revealPolicy(policy);
  const t = now.getTime();
  if (p.mode === 'immediate') return true;
  if (p.mode === 'manual') return Boolean(releasedAt);
  if (p.mode === 'delay') {
    const start = Date.parse(submittedAt);
    if (!Number.isFinite(start)) return false;
    return t >= start + (Number(p.delay_minutes) || 0) * 60000;
  }
  if (p.mode === 'at' && p.at) {
    const at = Date.parse(p.at);
    return Number.isFinite(at) && t >= at;
  }
  return false;
}

function studentReveal(settings, submittedAt, now = new Date()) {
  const s = settings.max_attempts ? settings : parseSettings(settings);
  const releasedAt = s.results_released_at;
  return {
    score: revealAllowed(s.score_reveal, { submittedAt, releasedAt, now }),
    key: revealAllowed(s.key_reveal, { submittedAt, releasedAt, now }),
    solution: revealAllowed(s.solution_reveal, { submittedAt, releasedAt, now }),
  };
}

function hashSeed(parts) {
  let h = 2166136261;
  String(parts.join('|')).split('').forEach((ch) => {
    h ^= ch.charCodeAt(0);
    h = Math.imul(h, 16777619);
  });
  return h >>> 0;
}

function mulberry32(a) {
  return function rng() {
    let t = (a += 0x6D2B79F5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffleCopy(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function buildLayout(questions, settings, seedParts) {
  const rng = mulberry32(hashSeed(seedParts));
  const ids = (questions || []).map((q) => q && q.q_id).filter(Boolean);
  const question_order = settings.shuffle_questions ? shuffleCopy(ids, rng) : ids;
  const option_order = {};
  (questions || []).forEach((q) => {
    if (!q || !q.q_id) return;
    const opts = Array.isArray(q.options) ? q.options.map((o) => o && o.id).filter((id) => id != null && id !== '') : [];
    option_order[q.q_id] = settings.shuffle_options && opts.length > 1 ? shuffleCopy(opts, rng) : opts;
  });
  return { question_order, option_order };
}

function applyLayout(examData, layout) {
  const data = examData && typeof examData === 'object' ? { ...examData } : { questions: [] };
  const qs = Array.isArray(data.questions) ? data.questions : [];
  const byId = {};
  qs.forEach((q) => { if (q && q.q_id) byId[q.q_id] = q; });
  const order = (layout && layout.question_order && layout.question_order.length)
    ? layout.question_order
    : qs.map((q) => q.q_id);
  data.questions = order.map((id) => {
    const q = byId[id];
    if (!q) return null;
    const optOrder = layout && layout.option_order && layout.option_order[id];
    if (!optOrder || !Array.isArray(q.options)) return q;
    const ob = {};
    q.options.forEach((o) => { if (o && o.id != null) ob[o.id] = o; });
    return { ...q, options: optOrder.map((oid) => ob[oid]).filter(Boolean) };
  }).filter(Boolean);
  return data;
}

function stripSolutions(examData) {
  const data = examData && typeof examData === 'object' ? { ...examData } : examData;
  if (!data || !Array.isArray(data.questions)) return data;
  data.questions = data.questions.map((q) => {
    if (!q || typeof q !== 'object') return q;
    const { explanation, solution_steps, common_mistake, ...rest } = q;
    return rest;
  });
  return data;
}

function presentForTaking(examData, layout) {
  return stripExamForTaker(applyLayout(examData, layout));
}

function presentForResult(examData, layout, reveal) {
  let data = applyLayout(examData, layout || null);
  if (!reveal || !reveal.key) data = stripExamForTaker(data);
  if (!reveal || !reveal.solution) data = stripSolutions(data);
  return data;
}

function publicSettings(settings) {
  const s = parseSettings(settings);
  return {
    shuffle_questions: s.shuffle_questions,
    shuffle_options: s.shuffle_options,
    no_back: s.no_back,
    prevent_copy: s.prevent_copy,
    window_start: s.window_start,
    window_end: s.window_end,
    max_attempts: s.max_attempts,
    negative_mark: s.negative_mark,
    exam_duration: s.exam_duration,
    score_reveal: s.score_reveal,
    key_reveal: s.key_reveal,
    solution_reveal: s.solution_reveal,
    results_released_at: s.results_released_at,
  };
}

module.exports = {
  parseSettings,
  sanitizeConfig,
  allowedAttempts,
  windowStatus,
  revealAllowed,
  studentReveal,
  buildLayout,
  applyLayout,
  presentForTaking,
  presentForResult,
  publicSettings,
};
