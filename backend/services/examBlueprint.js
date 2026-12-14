// services/examBlueprint.js
const { mixedDistribution } = require('../utils/examGeneration');
const { styleBand, styleForItem } = require('./examStyle');

function diffMix(requested, n) {
  const out = [];
  if (requested === 'آسان') {
    for (let i = 0; i < n; i++) out.push(i === n - 1 && n > 3 ? 'متوسط' : 'آسان');
  } else if (requested === 'سخت') {
    for (let i = 0; i < n; i++) out.push(i === 0 && n > 3 ? 'متوسط' : 'سخت');
  } else {
    const easy = Math.max(0, Math.round(n * 0.3));
    const hard = Math.max(0, Math.round(n * 0.2));
    const mid = Math.max(0, n - easy - hard);
    for (let i = 0; i < easy; i++) out.push('آسان');
    for (let i = 0; i < mid; i++) out.push('متوسط');
    for (let i = 0; i < hard; i++) out.push('سخت');
    while (out.length < n) out.push('متوسط');
  }
  return out.slice(0, n);
}

function typeList(examType, n, kind) {
  if (examType === 'چهارگزینه‌ای') return Array(n).fill('mcq');
  if (examType === 'درست/نادرست') return Array(n).fill('tf');
  if (examType === 'جای‌خالی') return Array(n).fill('fitb');
  if (examType === 'پاسخ‌کوتاه') return Array(n).fill('short');
  const d = mixedDistribution(n, kind);
  const list = [];
  for (let i = 0; i < d.mcq; i++) list.push('mcq');
  for (let i = 0; i < d.tf; i++) list.push('tf');
  for (let i = 0; i < d.fitb; i++) list.push('fitb');
  for (let i = 0; i < d.short; i++) list.push('short');
  while (list.length < n) list.push('mcq');
  return list.slice(0, n);
}

function makeBlueprint(config, pack) {
  const n = Math.max(1, Number(config.num_questions) || 5);
  const chapters = (pack && pack.chapters && pack.chapters.length)
    ? pack.chapters
    : [{ id: null, title: (pack && pack.bookTitle) || 'کل کتاب', number: 0 }];
  const units = [];
  chapters.forEach((ch) => {
    if (ch.scope === 'topics' && Array.isArray(ch.topics) && ch.topics.length) {
      ch.topics.forEach((tp) => {
        units.push({
          chapter_id: ch.id,
          chapter_title: ch.title,
          topic_title: tp.title,
          label: `${ch.title} / ${tp.title}`,
        });
      });
    } else {
      units.push({
        chapter_id: ch.id,
        chapter_title: ch.title,
        topic_title: null,
        label: ch.title,
      });
    }
  });
  const pool = units.length ? units : [{ chapter_id: null, chapter_title: (pack && pack.bookTitle) || 'کل کتاب', topic_title: null, label: 'کل کتاب' }];
  const kind = pack && pack.subject && pack.subject.kind;
  const types = typeList(config.exam_type, n, kind);
  const diffs = diffMix(config.difficulty, n);
  const band = styleBand(pack && pack.grade);
  const items = [];
  for (let i = 0; i < n; i++) {
    const ch = pool[i % pool.length];
    items.push({
      index: i + 1,
      chapter_id: ch.chapter_id,
      chapter_title: ch.label || ch.chapter_title,
      type: types[i],
      difficulty: diffs[i],
      exam_style: styleForItem(config.difficulty, diffs[i], band.key),
    });
  }
  const perChapter = {};
  items.forEach((it) => {
    const key = it.chapter_title || 'کتاب';
    perChapter[key] = (perChapter[key] || 0) + 1;
  });
  return {
    total: n,
    exam_type: config.exam_type,
    requested_difficulty: config.difficulty,
    duration_min: Number(config.exam_duration) || 30,
    style_band: band,
    per_chapter: perChapter,
    items,
  };
}

function suggestItemPoints(items) {
  const TYPE_W = { tf: 1, mcq: 1.5, fitb: 2, short: 3.5 };
  const DIFF_W = { آسان: 0.85, متوسط: 1, سخت: 1.35 };
  const weights = (items || []).map((it) => (TYPE_W[it.type] || 2) * (DIFF_W[it.difficulty] || 1));
  const sum = weights.reduce((a, b) => a + b, 0) || 1;
  const pts = weights.map((w) => Math.max(0.5, Math.round((w / sum) * 20 * 2) / 2));
  let s = pts.reduce((a, b) => a + b, 0);
  let guard = 0;
  while (Math.abs(s - 20) > 0.049 && guard < 40 && pts.length) {
    if (s < 20) {
      const i = pts.indexOf(Math.max(...pts));
      pts[i] += 0.5;
      s += 0.5;
    } else {
      let i = pts.findIndex((p) => p === Math.max(...pts) && p > 0.5);
      if (i < 0) i = pts.findIndex((p) => p > 0.5);
      if (i < 0) break;
      pts[i] -= 0.5;
      s -= 0.5;
    }
    guard += 1;
  }
  return pts;
}

function blueprintPrompt(blueprint) {
  if (!blueprint || !blueprint.items) return '';
  const suggested = suggestItemPoints(blueprint.items);
  const lines = blueprint.items.map((it, i) => {
    const st = it.exam_style && it.exam_style !== 'none' ? ` | سبک=${it.exam_style}` : ' | سبک=معمولی';
    const pt = suggested[i] != null ? ` | بارم=${suggested[i]}` : '';
    return `${it.index}) type=${it.type} | دشواری=${it.difficulty}${st}${pt} | فصل=«${it.chapter_title}»`;
  });
  const dist = Object.entries(blueprint.per_chapter || {}).map(([k, v]) => `${v} سؤال از «${k}»`).join('، ');
  return `نقشه آزمون (اجباری):
توزیع فصل: ${dist}
زمان کل حدود ${blueprint.duration_min} دقیقه؛ سؤال‌ها باید در این زمان قابل حل باشند.
جمع بارم همه سؤال‌ها باید دقیقاً ۲۰ باشد. ستون بارم پیشنهادی را اگر سؤال سخت‌تر یا آسان‌تر شد کمی جابه‌جا کن ولی جمع را ۲۰ نگه دار.
برای هر ردیف دقیقاً همان type و فصل را رعایت کن:
${lines.join('\n')}
concept_tags باید نام همان فصل را داشته باشد.`;
}

module.exports = { makeBlueprint, blueprintPrompt, typeList, diffMix, suggestItemPoints };
