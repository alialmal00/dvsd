function toEnDigits(s: string) {
  const fa = '۰۱۲۳۴۵۶۷۸۹';
  const ar = '٠١٢٣٤٥٦٧٨٩';
  return String(s || '')
    .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ar.indexOf(d)));
}

function collapseRepeat(s: string) {
  return String(s || '').replace(/([^\s0-9])\1{1,}/g, '$1');
}

function lightNormalize(s: string) {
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

function heavyNormalize(s: string) {
  return collapseRepeat(lightNormalize(s).replace(/آ/g, 'ا'));
}

export function normalizeAnswer(s: string) {
  return lightNormalize(s);
}

function expectedList(expected: string) {
  return String(expected || '')
    .split(/\s*[\/|]\s*|\s+یا\s+/)
    .map((part) => part.trim())
    .filter(Boolean);
}

function levenshtein(a: string, b: string) {
  const s = String(a || '');
  const t = String(b || '');
  const n = s.length;
  const m = t.length;
  if (!n) return m;
  if (!m) return n;
  const dp: number[][] = Array.from({ length: n + 1 }, () => new Array(m + 1).fill(0));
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

function parseNumeric(s: string) {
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

function normalizeChoice(v: any) {
  if (v === true) return 'true';
  if (v === false) return 'false';
  return String(v == null ? '' : v).trim();
}

export function isChoiceCorrect(question: any, userAnswer: any) {
  const ans = normalizeChoice(userAnswer);
  if (!ans) return false;
  const opts = (question && question.options) || [];
  const correct = opts.filter((o: any) => o && o.is_correct);
  const matches = (o: any) => {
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

function isNear(userLight: string, expectedLight: string) {
  const uh = heavyNormalize(userLight);
  const eh = heavyNormalize(expectedLight);
  if (uh && uh === eh) return true;
  const maxLen = Math.max(userLight.length, expectedLight.length, 1);
  const sim = 1 - levenshtein(userLight, expectedLight) / maxLen;
  if (sim >= 0.86) return true;
  return expectedLight.length >= 4 && levenshtein(uh, eh) <= 1;
}

function containsAnswer(userLight: string, expectedLight: string) {
  const u = heavyNormalize(userLight);
  const e = heavyNormalize(expectedLight);
  if (e.length < 3 || u.length < 3) return false;
  const tokens = u.split(' ').filter(Boolean);
  if (tokens.includes(e)) return true;
  if (u.includes(e) && u.length <= Math.max(e.length * 5, e.length + 16)) return true;
  return false;
}

export function classifyLanguageExam(examLike: any) {
  const blob = typeof examLike === 'string'
    ? examLike
    : [
      examLike?.title,
      examLike?.subject,
      examLike?.book,
      examLike?.grade,
      examLike?.class_subject,
      ...(examLike?.tags || []),
    ].join(' ');
  const persianLit = /(فارسی|ادبیات)(?!\s*زبان)/i.test(blob);
  const foreign = /(انگلیسی|english|عربی|arabic|آلمانی|فرانسه|french|german|زبان\s*انگلیسی|زبان\s*عربی)/i.test(blob);
  return { languageExam: persianLit || foreign, foreign, persianLit };
}

export type OpenGrade = { correct: boolean; spelling: boolean; note: string; method: string };

function gradeAgainstOne(userRaw: string, expectedRaw: string, languageExam: boolean): OpenGrade | null {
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

export function localOpenGrade(user: any, expected: any, languageExam: boolean): OpenGrade {
  const rawU = String(user || '').trim();
  const rawE = String(expected || '').trim();
  if (!rawU) return { correct: false, spelling: false, note: '', method: 'empty' };
  const parts = expectedList(rawE);
  const candidates = parts.length ? parts : [rawE];
  for (const part of candidates) {
    const hit = gradeAgainstOne(rawU, part, languageExam);
    if (hit) return hit;
  }
  return { correct: false, spelling: false, note: '', method: 'none' };
}
