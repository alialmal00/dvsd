const OpenAI = require('openai');
const { recordAiUsage } = require('./aiUsageMeter');

function sanitizeSecret(value) {
  return String(value || '').trim().replace(/^["']+|["']+$/g, '').replace(/\r/g, '');
}

function toEnDigits(s) {
  const fa = '۰۱۲۳۴۵۶۷۸۹';
  const ar = '٠١٢٣٤٥٦٧٨٩';
  return String(s || '')
    .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ar.indexOf(d)));
}

function collapseRepeat(s) {
  return String(s || '').replace(/([^\s0-9])\1{1,}/g, '$1');
}

function lightNormalize(s) {
  return toEnDigits(s)
    .replace(/ي/g, 'ی')
    .replace(/ك/g, 'ک')
    .replace(/ة/g, 'ه')
    .replace(/\$\$?|\\+|`/g, ' ')
    .replace(/[.,،؛:!?؟()[\]{}«»"'“”]/g, '')
    .replace(/[\u200c\s]+/g, ' ')
    .trim()
    .toLowerCase();
}

function heavyNormalize(s) {
  return collapseRepeat(lightNormalize(s).replace(/آ/g, 'ا'));
}

function expectedList(expected) {
  return String(expected || '')
    .split(/\s*[\/|]\s*|\s+یا\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function levenshtein(a, b) {
  const s = String(a || '');
  const t = String(b || '');
  const n = s.length;
  const m = t.length;
  if (!n) return m;
  if (!m) return n;
  const dp = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
  for (let i = 0; i <= n; i++) dp[i][0] = i;
  for (let j = 0; j <= m; j++) dp[0][j] = j;
  for (let i = 1; i <= n; i++) {
    for (let j = 1; j <= m; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      dp[i][j] = Math.min(dp[i - 1][j] + 1, dp[i][j - 1] + 1, dp[i - 1][j - 1] + cost);
    }
  }
  return dp[n][m];
}

function parseNumeric(s) {
  const raw = String(s || '');
  const latex = raw.match(/\\frac\s*\{(-?\d+(?:\.\d+)?)\}\s*\{(-?\d+(?:\.\d+)?)\}/);
  if (latex && Number(latex[2]) !== 0) return Number(latex[1]) / Number(latex[2]);
  let t = heavyNormalize(raw).replace(/\s/g, '').replace(/,/g, '.');
  if (!t) return null;
  const stripped = t.replace(/(kg|km\/h|km|cm|mm|ms|m\/s2|m\/s\^2|m\/s|newton|joule|watt|volt|ampere|amp|ohm|pa|hz|mol|lit|n|j|w|v|a|ω|°c|°|٪|%|نیوتن|ژول|ولت|آمپر|متر|ثانیه|کیلوگرم|درجه)+$/i, '');
  const candidate = /^-?\d/.test(stripped) ? stripped : t;
  const frac = candidate.match(/^(-?\d+)\/(-?\d+)$/);
  if (frac && Number(frac[2]) !== 0) return Number(frac[1]) / Number(frac[2]);
  if (/^-?\d+(\.\d+)?$/.test(candidate)) return Number(candidate);
  return null;
}

function normalizeChoice(v) {
  if (v === true) return 'true';
  if (v === false) return 'false';
  return String(v == null ? '' : v).trim();
}

function isChoiceCorrect(question, userAnswer) {
  const ans = normalizeChoice(userAnswer);
  if (!ans) return false;
  const opts = (question && question.options) || [];
  const correct = opts.filter((o) => o && o.is_correct);
  const matches = (o) => {
    if (!o) return false;
    if (normalizeChoice(o.id) === ans) return true;
    if (lightNormalize(o.text || '') && lightNormalize(o.text) === lightNormalize(ans)) return true;
    return false;
  };
  if (correct.length) return correct.some(matches);
  if (question && question.correct_answer) {
    return lightNormalize(question.correct_answer) === lightNormalize(ans);
  }
  return false;
}

function isNear(userLight, expectedLight) {
  const uh = heavyNormalize(userLight);
  const eh = heavyNormalize(expectedLight);
  if (uh && uh === eh) return true;
  const maxLen = Math.max(userLight.length, expectedLight.length, 1);
  const sim = 1 - levenshtein(userLight, expectedLight) / maxLen;
  if (sim >= 0.86) return true;
  return expectedLight.length >= 4 && levenshtein(uh, eh) <= 1;
}

function containsAnswer(userLight, expectedLight) {
  const u = heavyNormalize(userLight);
  const e = heavyNormalize(expectedLight);
  if (e.length < 3 || u.length < 3) return false;
  const tokens = u.split(' ').filter(Boolean);
  if (tokens.includes(e)) return true;
  if (u.includes(e) && u.length <= Math.max(e.length * 5, e.length + 16)) return true;
  return false;
}

function classifyLanguageExam(examLike) {
  if (examLike && typeof examLike === 'object' && typeof examLike.languageExam === 'boolean'
      && examLike.title == null && examLike.subject == null && !examLike.tags) {
    return {
      languageExam: examLike.languageExam,
      foreign: !!examLike.foreign,
      persianLit: !!examLike.persianLit,
    };
  }
  const blob = typeof examLike === 'string'
    ? examLike
    : [
      examLike && examLike.title,
      examLike && examLike.subject,
      examLike && examLike.book,
      examLike && examLike.grade,
      examLike && examLike.class_subject,
      examLike && examLike.class_grade,
      examLike && examLike.class_name,
      ...((examLike && examLike.tags) || []),
    ].join(' ');
  const persianLit = /(فارسی|ادبیات)(?!\s*زبان)/i.test(blob);
  const foreign = /(انگلیسی|english|عربی|arabic|آلمانی|فرانسه|french|german|زبان\s*انگلیسی|زبان\s*عربی)/i.test(blob);
  return {
    languageExam: persianLit || foreign,
    foreign,
    persianLit,
  };
}

function gradeAgainstOne(userRaw, expectedRaw, languageExam) {
  const userLight = lightNormalize(userRaw);
  const expectedLight = lightNormalize(expectedRaw);
  if (!expectedLight) return null;
  if (userLight && userLight === expectedLight) {
    return { correct: true, spelling: false, note: '', method: 'exact' };
  }
  const un = parseNumeric(userRaw);
  const en = parseNumeric(expectedRaw);
  if (un != null && en != null && Math.abs(un - en) < 1e-9) {
    return { correct: true, spelling: false, note: '', method: 'numeric' };
  }
  const near = isNear(userLight, expectedLight);
  if (languageExam) {
    if (near) return { correct: false, spelling: true, note: 'غلط املایی یا نوشتاری دارد.', method: 'spelling' };
    return null;
  }
  if (near) return { correct: true, spelling: true, note: 'معنی درست است؛ نوشتار دقیق نیست.', method: 'fuzzy' };
  if (containsAnswer(userLight, expectedLight)) {
    return { correct: true, spelling: false, note: '', method: 'contains' };
  }
  return null;
}

function localOpenGrade(user, expected, languageExam) {
  const rawU = String(user || '').trim();
  const rawE = String(expected || '').trim();
  if (!rawU) return { correct: false, spelling: false, note: '', method: 'empty' };
  const parts = expectedList(rawE);
  const candidates = parts.length ? parts : [rawE];
  for (let i = 0; i < candidates.length; i++) {
    const hit = gradeAgainstOne(rawU, candidates[i], languageExam);
    if (hit) return hit;
  }
  return { correct: false, spelling: false, note: '', method: 'none' };
}

function getClient() {
  const key = sanitizeSecret(process.env.GAPGPT_API_KEY);
  if (!key) return null;
  return new OpenAI({
    baseURL: sanitizeSecret(process.env.GAPGPT_BASE_URL || 'https://api.gapgpt.app/v1'),
    apiKey: key,
    timeout: Number(process.env.GENERATION_TIMEOUT_MS || 45000),
    maxRetries: 0,
  });
}

// اندازه‌گیری شده: با ۲۸۰ توکن خروجی کامل نمی‌شود (پارس ناموفق و نتیجه‌ی تهی)؛ با ۲۰۰۰ کامل است (۱٬۳۶۶ تومان برای ۱۰ پاسخ)
const GRADING_MAX_TOKENS = 2000;

async function aiGradeOpen(items, languageExam) {
  const client = getClient();
  if (!client || !items.length) return [];
  const rows = items.slice(0, 10).map((it, i) => (
    `${i + 1}) id=${it.id}\nQ:${String(it.prompt || '').slice(0, 120)}\nE:${String(it.expected || '').slice(0, 80)}\nA:${String(it.answer || '').slice(0, 80)}`
  )).join('\n');
  const rule = languageExam
    ? 'درس فارسی یا زبان خارجی است. اگر املا یا گرامر غلط است correct=false و spelling=true. معنی درست با املای غلط هم غلط است.'
    : 'درس غیرزبان است. اگر معنی پاسخ درست است correct=true حتی با غلط املایی یا حرف اضافه؛ spelling=true اگر نوشتار دقیق نبود.';
  const prompt = `داور آزمون هستی. فقط JSON. ${rule} اگر پاسخ نامربوط است correct=false. حدس نزن.\n${rows}\n{"g":[{"id":"q_1","c":true,"s":false,"n":"یادداشت کوتاه"}]}`;
  const response = await client.chat.completions.create({
    model: process.env.GENERATION_MODEL || 'gemini-2.5-flash',
    messages: [{ role: 'user', content: prompt }],
    temperature: 0,
    max_tokens: GRADING_MAX_TOKENS,
  });
  recordAiUsage({ op: 'open_grading', model: process.env.GENERATION_MODEL || 'gemini-2.5-flash', requestedMaxTokens: GRADING_MAX_TOKENS, messages: [{ role: 'user', content: prompt }], response });
  const text = String((response.choices && response.choices[0] && response.choices[0].message && response.choices[0].message.content) || '');
  const json = text.match(/\{[\s\S]*\}/);
  if (!json) return [];
  let parsed;
  try { parsed = JSON.parse(json[0]); } catch (_) { return []; }
  const list = parsed.g || parsed.grades || [];
  if (!Array.isArray(list)) return [];
  return list.map((row) => ({
    id: String(row.id || ''),
    correct: row.c === true || row.correct === true,
    spelling: row.s === true || row.spelling === true,
    note: String(row.n || row.note || '').slice(0, 120),
    method: 'ai',
  })).filter((row) => row.id);
}

// gate (اختیاری): { reserve(): Promise<boolean>, release(): Promise<void> }
// فقط قبل از فراخوانی واقعی مدل reserve می‌شود؛ اگر سقف پر باشد، تصحیح محلی می‌ماند.
async function gradeOpenItems(items, examMeta, gate) {
  const lang = classifyLanguageExam(examMeta || {});
  const results = [];
  const needAi = [];
  (items || []).forEach((it) => {
    const local = localOpenGrade(it.answer, it.expected, lang.languageExam);
    if (local.method === 'none') needAi.push(it);
    results.push({ id: it.id, ...local });
  });
  if (needAi.length && getClient()) {
    let allowed = true;
    if (gate && typeof gate.reserve === 'function') {
      allowed = await gate.reserve();
    }
    if (allowed) {
      try {
        const aiRows = await aiGradeOpen(needAi, lang.languageExam);
        const map = Object.fromEntries(aiRows.map((r) => [r.id, r]));
        results.forEach((row, i) => {
          if (row.method === 'none' && map[row.id]) {
            results[i] = { ...map[row.id], note: map[row.id].note || (map[row.id].spelling ? 'غلط املایی یا نوشتاری.' : '') };
          }
        });
      } catch (_) {
        // خطای فراخوانی: دسته برگردانده می‌شود و تصحیح محلی می‌ماند
        if (gate && typeof gate.release === 'function') await gate.release();
      }
    }
  }
  return results;
}

const NEGATIVE_MARK_MAX = 10;

function scoreQuestions(questions, answers, openMap, languageExam, opts) {
  let score = 0;
  let totalPoints = 0;
  let correctCount = 0;
  let wrongCount = 0;
  let unansweredCount = 0;
  // نمره منفی بر حسب نمره (نه کسری از بارم): هر پاسخ نادرستِ چهارگزینه‌ای این مقدار را کم می‌کند.
  const negativeMark = Math.max(0, Math.min(NEGATIVE_MARK_MAX, Number(opts && opts.negativeMark) || 0));
  const details = [];
  (questions || []).forEach((question) => {
    const pts = Number(question.points) || 1;
    totalPoints += pts;
    const userAnswer = answers ? answers[question.q_id] : undefined;
    const answered = userAnswer !== undefined && userAnswer !== null && String(userAnswer).trim() !== '';
    let isCorrect = false;
    if (question.type === 'mcq' || question.type === 'tf') {
      isCorrect = isChoiceCorrect(question, userAnswer);
    } else if (question.type === 'fitb' || question.type === 'short') {
      const g = openMap && openMap[question.q_id];
      if (g) isCorrect = g.correct === true;
      else isCorrect = answered && localOpenGrade(userAnswer, question.correct_answer, !!languageExam).correct;
    }
    if (!answered) unansweredCount += 1;
    if (isCorrect) {
      score += pts;
      correctCount += 1;
    } else if (answered) {
      wrongCount += 1;
      if (negativeMark > 0 && question.type === 'mcq') score -= negativeMark;
    }
    details.push({ q_id: question.q_id, isCorrect, answered, points: pts });
  });
  score = Math.round(Math.max(0, score) * 100) / 100;
  const scorePercentage = totalPoints > 0 ? Math.round((score / totalPoints) * 100) : 0;
  return { score, totalPoints, scorePercentage, correctCount, wrongCount, unansweredCount, details };
}

module.exports = {
  normalizeAnswer: lightNormalize,
  localOpenGrade,
  classifyLanguageExam,
  gradeOpenItems,
  scoreQuestions,
  isChoiceCorrect,
};
