// utils/examGeneration.js
// پیش‌پردازش منبع + تشخیص نوع درس + پرامپت ساخت آزمون

const META_LINE = /(isbn|issn|doi|copyright|all\s*rights|فیپا|شابک|رده[\s‌-]*بندی|کنگره|کتابخانه[\s‌ ]ملی|قطع[\s‌ ]کتاب|تیراژ|لیتوگرافی|صحافی|حروف[\s‌]*چینی|طرح[\s‌]*جلد|ناظر[\s‌]*چاپ|نوبت[\s‌]*چاپ|سال[\s‌]*چاپ|قیمت[\s:]|بها[\s:]|www\.|http|\.com|\.ir\b)/i;
const META_START = /^(نشر|ناشر|مؤلف[:\s]|مولف[:\s]|نویسنده[:\s]|مترجم[:\s]|ویراستار|گردآورنده|زیر نظر|با همکاری|چاپخانه|چاپ[:]|انتشارات|تالیف[:\s]|تألیف[:\s]|dedicated to|printed in)/i;
const NON_LESSON_HEAD = /^(سخن\s*با\s*دانش[\s‌ ]*آموز|سخن\s*ناشر|سخن\s*مؤلف|سخن\s*مولف|پیشگفتار|مقدمه(?:\s*(?:ناشر|مؤلف|مولف|ویراستار))?|تقدیم\s*به|درباره\s*(?:نویسنده|مؤلف|مولف|ناشر|کتاب)|قدردانی|سپاسگزاری|شناسنامه(?:\s*کتاب)?|سرشناسه|صفحه\s*عنوان|فهرست(?:\s*مطالب)?|راهنمای\s*(?:کتاب|استفاده)|نحوه\s*استفاده|به\s*نام\s*(?:خداوند?|الله)|preface|foreword|acknowledgments?|table\s*of\s*contents)/i;
const STEM_RE = /(ریاضی|حسابان|حساب[\s‌]*دیفرانسیل|هندسه|گسسته|آمار|احتمال|جبر|مثلثات|دنباله|سری|حد|مشتق|انتگرال|فیزیک|مکانیک|سینماتیک|دینامیک|الکتریسته|مغناطیس|ترمودینامیک|نور|شیمی|استوکیومتری|مول|اسید|باز|اکسایش|آلی|physics|chemistry|algebra|calculus|geometry|discrete|probability|statistics|\bmath\b)/i;
const LANG_RE = /(english|انگلیسی|عربی|arabic|آلمانی|فرانسه|french|german|grammar|vocabulary|listening|reading comprehension|صرف[\s‌]*فعل|وزن[\s‌]*فعل|ماضی|مضارع|present simple|past simple|present perfect)/i;
const MEM_RE = /(فارسی|ادبیات|آرایه|دینی|قرآن|پیام[\s‌]*های[\s‌]*آسمان|جغرافیا|تاریخ|اجتماعی|مطالعات[\s‌]*اجتماعی|فلسفه|منطق|روانشناس|جامعه|زیست(?![\s‌]*شیمی)|زمین[\s‌]*شناس)/i;

const FA_NUM = { '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9 };
const FA_WORDS = {
  اول: 1, یک: 1, دوم: 2, دو: 2, سوم: 3, سه: 3, چهارم: 4, چهار: 4, پنجم: 5, پنج: 5,
  ششم: 6, شش: 6, هفتم: 7, هفت: 7, هشتم: 8, هشت: 8, نهم: 9, نه: 9, دهم: 10, ده: 10,
  یازدهم: 11, دوازدهم: 12, سیزدهم: 13, چهاردهم: 14, پانزدهم: 15,
};
const FA_ORD = { 1: 'اول', 2: 'دوم', 3: 'سوم', 4: 'چهارم', 5: 'پنجم', 6: 'ششم', 7: 'هفتم', 8: 'هشتم', 9: 'نهم', 10: 'دهم', 11: 'یازدهم', 12: 'دوازدهم' };

function toEnDigits(s) {
  return String(s || '').replace(/[۰-۹]/g, (d) => String(FA_NUM[d] ?? d));
}

function parseChapterHint(raw) {
  const t = toEnDigits(String(raw || '').trim());
  if (!t) return null;
  const word = t.match(/(فصل|بخش|درس|گفتار|unit|chapter|section)\s*([0-9]{1,3}|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم|سیزدهم|چهاردهم|پانزدهم|یک|دو|سه|چهار|پنج|شش|هفت|هشت|نه|ده)/i);
  if (word) {
    const token = word[2];
    const n = FA_WORDS[token] != null ? FA_WORDS[token] : parseInt(token, 10);
    return { label: t, n: Number.isFinite(n) ? n : null, kind: word[1] };
  }
  const only = t.match(/^([0-9]{1,3})$/);
  if (only) return { label: t, n: parseInt(only[1], 10), kind: 'فصل' };
  return { label: t, n: null, kind: null };
}

function headingNumber(_kind, token) {
  const t = toEnDigits(token);
  if (FA_WORDS[t] != null) return FA_WORDS[t];
  const n = parseInt(t, 10);
  return Number.isFinite(n) ? n : null;
}

function findHeadingHits(text) {
  const src = toEnDigits(String(text || ''));
  const re = /(فصل|بخش|گفتار|unit|chapter|section|درس)[\s‌:\.\-]*([0-9]{1,3}|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم|سیزدهم|چهاردهم|پانزدهم)/gi;
  const hits = [];
  let m;
  while ((m = re.exec(src)) !== null) {
    const kind = m[1];
    // «درس» داخل جمله زیاد است؛ فقط اگر شبیه تیتر باشد نگه دار
    if (/^درس$/i.test(kind)) {
      const before = src.slice(Math.max(0, m.index - 12), m.index);
      if (!/(^|[\n\r]|[.!؟:][\s]*|\s{2,})$/.test(before) && before.length > 0) continue;
    }
    hits.push({ index: m.index, n: headingNumber(kind, m[2]), raw: m[0], kind });
  }
  return hits;
}

function chapterFilterLabel(from, to) {
  if (!from) return '';
  if (to && to.label && to.label !== from.label) return `از «${from.label}» تا «${to.label}»`;
  return `فقط «${from.label}»`;
}

function extractChapterRange(sourceText, fromHint, toHint) {
  const text = String(sourceText || '');
  const from = parseChapterHint(fromHint);
  const to = parseChapterHint(toHint) || from;
  if (!from || (!from.label && from.n == null)) return { text, applied: false };

  const hits = findHeadingHits(text);
  const startN = from.n;
  const endN = (to && to.n != null) ? to.n : startN;
  let startIdx = -1;
  let endIdx = text.length;

  if (hits.length && startN != null) {
    const kindPref = from.kind && /فصل|بخش|گفتار|chapter|unit/i.test(from.kind) ? from.kind : null;
    const startHit = hits.find((h) => h.n === startN && (!kindPref || String(h.kind).includes(kindPref.replace(/chapter/i, 'فصل'))))
      || hits.find((h) => h.n === startN)
      || hits.find((h) => h.n != null && h.n >= startN);
    if (startHit) {
      startIdx = startHit.index;
      if (endN != null) {
        const after = hits.find((h) => h.n != null && h.n > endN && h.index > startIdx);
        if (after) endIdx = after.index;
      }
    }
  }

  if (startIdx < 0) {
    const folded = toEnDigits(text);
    const needles = [];
    if (startN != null) {
      needles.push(new RegExp(`(فصل|بخش|گفتار|درس|unit|chapter)\\s*${startN}\\b`, 'i'));
      if (FA_ORD[startN]) needles.push(new RegExp(`(فصل|بخش|گفتار|درس)\\s*${FA_ORD[startN]}`, 'i'));
    }
    if (from.label) {
      const esc = toEnDigits(from.label).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      needles.push(new RegExp(esc, 'i'));
    }
    for (const re of needles) {
      const m = folded.match(re);
      if (m && m.index != null) { startIdx = m.index; break; }
    }
    if (startIdx >= 0 && endN != null && endN !== startN) {
      const afterHits = findHeadingHits(text).filter((h) => h.index > startIdx && h.n != null && h.n > endN);
      if (afterHits.length) endIdx = afterHits[0].index;
    }
  }

  if (startIdx < 0) {
    return { text, applied: false, filterLabel: chapterFilterLabel(from, to), requested: true };
  }

  const sliced = text.slice(startIdx, endIdx).trim();
  if (sliced.length < 20) {
    return { text, applied: false, filterLabel: chapterFilterLabel(from, to), requested: true };
  }
  return {
    text: sliced,
    applied: true,
    filterLabel: chapterFilterLabel(from, to),
    requested: true,
  };
}

function isMetaParagraph(p, index) {
  const s = p.trim();
  if (!s) return true;
  if (s.length < 8) return index < 12;
  if (META_LINE.test(s) && s.length < 280) return true;
  if (META_START.test(s) && (index < 20 || s.length < 220)) return true;
  if (NON_LESSON_HEAD.test(s) && s.length < 500) return true;
  if (index < 8 && /صفحه[\s‌]*عنوان|شناسنامه[\s‌]*کتاب|سرشناسه/.test(s)) return true;
  return false;
}

function restoreStructure(raw) {
  let s = String(raw || '').replace(/\u0000/g, ' ').replace(/\r\n/g, '\n').replace(/\r/g, '\n');
  const nl = (s.match(/\n/g) || []).length;
  if (nl < Math.max(8, s.length / 500)) {
    s = s
      .replace(/(فصل[\s‌]*(?:[۰-۹0-9]{1,3}|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم))/g, '\n\n$1')
      .replace(/(بخش[\s‌]*(?:[۰-۹0-9]{1,3}|اول|دوم|سوم|چهارم|پنجم))/g, '\n\n$1')
      .replace(/(گفتار[\s‌]*[۰-۹0-9]{1,3})/g, '\n\n$1')
      .replace(/(درس[\s‌]*[۰-۹0-9]{1,3}(?=[:.\s]))/g, '\n\n$1')
      .replace(/((?:سخن\s*با\s*دانش[\s‌ ]*آموز|پیشگفتار|مقدمه\s*ناشر|تقدیم\s*به|فهرست\s*مطالب|شناسنامه))/g, '\n\n$1');
  }
  return s;
}

function isChapterHeadingLine(t) {
  return /^(فصل|بخش|گفتار|unit|chapter|section)[\s‌:\.\-]*([0-9]{1,3}|[۰-۹]{1,3}|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم)\b/i.test(String(t || '').trim());
}

function dropNonLessonBlocks(text) {
  const lines = String(text || '').split('\n');
  const out = [];
  let skipping = false;
  let skipped = 0;
  for (const line of lines) {
    const t = line.trim();
    if (isChapterHeadingLine(t)) {
      skipping = false;
      skipped = 0;
      out.push(line);
      continue;
    }
    if (NON_LESSON_HEAD.test(t)) {
      skipping = true;
      skipped = 0;
      continue;
    }
    if (skipping) {
      skipped += t.length;
      if (skipped > 3500) skipping = false;
      else continue;
    }
    out.push(line);
  }
  const result = out.join('\n').trim();
  return result.length > 80 ? result : text;
}

function dropFrontMatter(text) {
  const hits = findHeadingHits(text).filter((h) => /فصل|بخش|گفتار|chapter|unit/i.test(String(h.kind || '')));
  if (!hits.length) return text;
  const first = hits[0];
  if (first.index > 80) return text.slice(first.index);
  return text;
}

function sanitizeSourceText(raw) {
  const text = restoreStructure(raw);
  const parts = text.split(/\n{2,}/);
  const kept = [];
  parts.forEach((p, i) => {
    if (!isMetaParagraph(p, i)) kept.push(p.trim());
  });
  let cleaned = (kept.length ? kept.join('\n\n') : text).trim();
  cleaned = dropNonLessonBlocks(cleaned);
  cleaned = dropFrontMatter(cleaned);
  return cleaned.trim();
}

function detectLanguageMode(text) {
  const s = String(text || '');
  const arabicMarks = (s.match(/[\u0621-\u064A]/g) || []).length;
  const latin = (s.match(/[A-Za-z]/g) || []).length;
  const persian = (s.match(/[آ-ی]/g) || []).length;
  if (latin > 80 && latin > persian * 0.8) return 'en';
  if (/عربی|arabic/.test(s) || (arabicMarks > 40 && persian < arabicMarks * 0.5)) return 'ar';
  if (/انگلیسی|english/.test(s)) return 'en';
  return 'fa';
}

function detectSubjectKind(text) {
  const t = String(text || '');
  if (LANG_RE.test(t)) return 'language';
  if (STEM_RE.test(t)) return 'stem';
  if (MEM_RE.test(t)) return 'memory';
  if (/[=∑∫√±×÷]|\\frac|\d+\s*[+\-*/=]\s*\d+/.test(t)) return 'stem';
  const latin = (t.match(/[A-Za-z]/g) || []).length;
  const letters = (t.match(/\p{L}/gu) || []).length;
  if (letters > 40 && latin / letters > 0.55) return 'language';
  return 'memory';
}

function mixedDistribution(n, kind) {
  n = Math.max(1, Number(n) || 5);
  if (kind === 'stem') {
    if (n === 1) return { mcq: 1, tf: 0, fitb: 0, short: 0 };
    if (n === 2) return { mcq: 1, tf: 1, fitb: 0, short: 0 };
    if (n <= 4) return { mcq: n - 1, tf: 1, fitb: 0, short: 0 };
    const mcq = Math.max(2, Math.round(n * 0.6));
    const tf = Math.max(1, Math.round(n * 0.25));
    let used = mcq + tf;
    if (used >= n) return { mcq: n - tf, tf, fitb: 0, short: 0 };
    const fitb = 1;
    used += fitb;
    return { mcq: mcq + Math.max(0, n - used), tf, fitb, short: 0 };
  }
  if (n === 1) return { mcq: 1, tf: 0, fitb: 0, short: 0 };
  if (n === 2) return { mcq: 1, tf: 1, fitb: 0, short: 0 };
  if (n === 3) return { mcq: 1, tf: 1, fitb: 1, short: 0 };
  const mcq = Math.max(1, Math.round(n * 0.4));
  const tf = Math.max(1, Math.round(n * 0.2));
  const fitb = Math.max(1, Math.round(n * 0.2));
  let short = n - mcq - tf - fitb;
  if (short < 1) {
    const steal = Math.min(Math.max(0, mcq - 1), 1 - short);
    return { mcq: mcq - steal, tf, fitb, short: short + steal };
  }
  return { mcq, tf, fitb, short };
}

function subjectBlock(kind, lang, extras) {
  extras = extras || {};
  if (kind === 'stem') {
    return `نوع درس: حل‌کردنی (ریاضی / فیزیک / شیمی / آمار / گسسته / مشابه)
قوانین سخت:
- مطلقاً تمرین، مثال حل‌شده یا سوال خود جزوه را کپی یا بازنویسی نکن.
- جزوه را فقط برای فهم موضوع و سطح استفاده کن.
- یک مسئلهٔ کاملاً جدید با اعداد، داده یا داستان تازه بساز که همان مفهوم را بسنجد.
- سطح مسئله = سطح همان جزوه (اگر جزوه متوسط است، المپیادی نساز).
- پاسخ عددی باید یک مقدار مشخص باشد؛ solution_steps را مرحله‌به‌مرحله بنویس.
- گزینه‌های غلط = اشتباهات محاسباتی رایج، نه اعداد بی‌ربط.
- واحد فیزیکی/شیمیایی را درست بنویس.
- هر فرمول را با LaTeX داخل $...$ یا $$...$$ بنویس. مثال: $\\frac{1}{2}$ و $$x=\\frac{-b\\pm\\sqrt{b^2-4ac}}{2a}$$
- شیمی: $\\ce{2H2 + O2 -> 2H2O}$ و $\\ce{H2SO4}$
- واحد را با $\\mathrm{m/s}$ بنویس. فرمول را بدون $ به صورت x^2 ننویس.
- جای‌خالی و پاسخ‌کوتاه فقط برای نام قانون/مفهوم، واحد یا عدد صحیح کوچک. ضرب، توان، دلتا، کسر و رادیکال را فقط در سوال چهارگزینه‌ای بپرس.
- اگر نمودار یا شکل لازم است فیلد figure را بگذار:
  {"kind":"function","fn":"x^2-2*x","xMin":-3,"xMax":5} یا
  {"kind":"scatter","points":[{"x":1,"y":2}]} یا
  {"kind":"bar","items":[{"label":"A","value":4}]} یا
  {"kind":"geometry","shapes":[{"type":"polygon","points":[[0,0],[4,0],[0,3]],"labels":["A","B","C"]}]} یا
  {"kind":"table","headers":["x","f(x)"],"rows":[["1","2"],["2","4"]]} یا
  {"kind":"number_line","min":-5,"max":5,"marks":[{"value":-2,"label":"A"},{"value":3,"label":"B"}]} یا
  {"kind":"circuit","arrangement":"series","elements":[{"type":"battery","label":"ε","value":"12V"},{"type":"resistor","label":"R1","value":"4Ω"}]}
- در JSON برای بک‌اسلش LaTeX باید \\\\ بنویسی.`;
  }
  if (kind === 'language') {
    const langName = lang === 'ar' ? 'عربی' : lang === 'en' ? 'English' : 'زبان متن منبع';
    const middleLine = extras.gradeBand === 'middle'
      ? '- دانش‌آموز متوسطه اول / راهنمایی است. صورت سوال، گزینه‌ها و توضیح حتماً فارسی باشد. پاسخ می‌تواند یک واژه کوتاه از زبان درس باشد.\n'
      : extras.gradeBand === 'high'
        ? `- در دبیرستان صورت سوال و گزینه‌ها به ${langName} باشد.\n`
        : '';
    return `نوع درس: زبان (${langName})
قوانین سخت:
${middleLine}- گرامر، واژگان یا درک مطلب را از متن بسنج؛ جملهٔ آمادهٔ جزوه را عیناً سوال نکن.
- برای درک مطلب، سوال از مفهوم پاراگراف بپرس نه کپی یک خط.`;
  }
  return `نوع درس: حفظی / مفهومی (فارسی، دینی، جغرافیا، تاریخ و مشابه)
قوانین:
- سوال باید بر اساس محتوای اصلی همان جزوه باشد (تعریف، علت، نتیجه، مقایسه، نکتهٔ درسی).
- مقدمه ناشر، سخن با دانش‌آموز، تالیف، فهرست و متن غیر درسی را نادیده بگیر.
- عین صورت تمرین چاپی جزوه را کپی نکن؛ همان نکته را با صورت تازه بپرس.
- دانش‌آموز باید مطلب جزوه را فهمیده باشد، نه اینکه یک جمله را حفظ کرده باشد.`;
}

function examTypeBlock(config, subjectKind) {
  const n = Number(config.num_questions) || 5;
  const t = config.exam_type;
  const stemOpenRule = subjectKind === 'stem'
    ? '\n- پاسخ fitb/short فقط نام مفهوم، واحد یا عدد صحیح کوچک باشد. ضرب، توان، رادیکال، دلتا، کسر، فرمول و نماد ریاضی در correct_answer ممنوع است. محاسبه را فقط با mcq بپرس.'
    : '';
  if (t === 'چهارگزینه‌ای') {
    return `نوع آزمون: فقط چهارگزینه‌ای. برای همه سوال‌ها type را mcq بگذار.
- هر سوال دقیقاً ۴ گزینه با متن واقعی و متفاوت.
- هرگز متن گزینه را «گزینه ۱» یا «گزینه اول» یا خالی نگذار.
- فقط یکی is_correct=true.`;
  }
  if (t === 'درست/نادرست') {
    return `نوع آزمون: فقط درست/نادرست. برای همه سوال‌ها type را tf بگذار.
- options فقط دو تا: {"id":"true","text":"درست"} و {"id":"false","text":"نادرست"}.
- چهار گزینه نگذار. is_correct مطابق واقعیت گزاره باشد.`;
  }
  if (t === 'جای‌خالی') {
    return `نوع آزمون: فقط جای‌خالی. type=fitb. در صورت سوال ______ بگذار. options باید []. پاسخ در correct_answer. پاسخ باید با کیبورد معمولی تایپ‌شدنی باشد.${stemOpenRule}`;
  }
  if (t === 'پاسخ‌کوتاه') {
    return `نوع آزمون: فقط پاسخ‌کوتاه. type=short. options باید []. پاسخ کوتاه در correct_answer. پاسخ باید با کیبورد معمولی تایپ‌شدنی باشد.${stemOpenRule}`;
  }
  const d = mixedDistribution(n, subjectKind);
  return `نوع آزمون: ترکیبی. این اجباری است — همه سوال‌ها چهارگزینه‌ای نباشند.
توزیع دقیق برای ${n} سوال:
- ${d.mcq} سوال type=mcq با دقیقاً ۴ گزینه واقعی (نه «گزینه ۱»)
- ${d.tf} سوال type=tf با فقط ۲ گزینه درست/نادرست (چهار گزینه نگذار)
- ${d.fitb} سوال type=fitb با ______ در متن و options=[]
- ${d.short} سوال type=short بدون گزینه و با correct_answer
اگر سوال ماهیت درست/نادرست دارد حتماً type=tf باشد نه mcq.${stemOpenRule}`;
}

function jsonShapeBlock(config) {
  const t = config.exam_type;
  if (t === 'درست/نادرست') {
    return `{"exam":{"title":"عنوان","questions":[{"q_id":"q_1","type":"tf","prompt":"گزاره","options":[{"id":"true","text":"درست","is_correct":false},{"id":"false","text":"نادرست","is_correct":true}],"correct_answer":"","concept_tags":["مبحث"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":""}]}}`;
  }
  if (t === 'جای‌خالی') {
    return `{"exam":{"title":"عنوان","questions":[{"q_id":"q_1","type":"fitb","prompt":"جمله ______ است","options":[],"correct_answer":"پاسخ","concept_tags":["مبحث"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":""}]}}`;
  }
  if (t === 'پاسخ‌کوتاه') {
    return `{"exam":{"title":"عنوان","questions":[{"q_id":"q_1","type":"short","prompt":"سوال","options":[],"correct_answer":"پاسخ کوتاه","concept_tags":["مبحث"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":""}]}}`;
  }
  if (t === 'چهارگزینه‌ای') {
    return `{"exam":{"title":"عنوان","questions":[{"q_id":"q_1","type":"mcq","prompt":"متن سوال","options":[{"id":"a","text":"متن واقعی۱","is_correct":false},{"id":"b","text":"متن واقعی۲","is_correct":true},{"id":"c","text":"متن واقعی۳","is_correct":false},{"id":"d","text":"متن واقعی۴","is_correct":false}],"correct_answer":"","concept_tags":["مبحث"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":""}]}}`;
  }
  return `{"exam":{"title":"عنوان","questions":[{"q_id":"q_1","type":"mcq","prompt":"سوال چهارگزینه","options":[{"id":"a","text":"متن واقعی۱","is_correct":false},{"id":"b","text":"متن واقعی۲","is_correct":true},{"id":"c","text":"متن واقعی۳","is_correct":false},{"id":"d","text":"متن واقعی۴","is_correct":false}],"correct_answer":"","concept_tags":["مبحث"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":""},{"q_id":"q_2","type":"tf","prompt":"گزاره","options":[{"id":"true","text":"درست","is_correct":false},{"id":"false","text":"نادرست","is_correct":true}],"correct_answer":"","concept_tags":["مبحث"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":""},{"q_id":"q_3","type":"fitb","prompt":"جمله ______ است","options":[],"correct_answer":"پاسخ","concept_tags":["مبحث"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":""},{"q_id":"q_4","type":"short","prompt":"سوال کوتاه","options":[],"correct_answer":"پاسخ کوتاه","concept_tags":["مبحث"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":""}]}}`;
}

function buildGenerationPrompt(config, sourceText, subjectKind, lang, meta) {
  meta = meta || {};
  const from = parseChapterHint(config.chapter_filter);
  const to = parseChapterHint(config.chapter_filter_end);
  const rangeLabel = (meta && meta.filterLabel) || chapterFilterLabel(from, to);
  const applied = !!(meta && meta.filterApplied);
  let rangeBlock;
  if (rangeLabel && applied) {
    rangeBlock = `- محدوده: ${rangeLabel}. متن منبع همین محدوده است. بیرون از آن سوال نساز.`;
  } else if (rangeLabel) {
    rangeBlock = `- کاربر فقط ${rangeLabel} را خواسته. اگر چند فصل در متن هست فقط همان محدوده. فصل‌های دیگر، مقدمه و فهرست ممنوع.`;
  } else {
    rangeBlock = '- محدوده فصل مشخص نیست؛ از کل محتوای درسی (نه مقدمه) استفاده کن.';
  }
  const middleLang = subjectKind === 'language' && meta && meta.gradeBand === 'middle';
  const langLine = subjectKind === 'language'
    ? (middleLang
      ? '- دانش‌آموز متوسطه اول / راهنمایی است. صورت سوال، گزینه‌ها و توضیح حتماً فارسی باشد. پاسخ می‌تواند یک واژه کوتاه از زبان درس باشد.'
      : `- زبان سوال و جواب: ${lang === 'ar' ? 'عربی' : lang === 'en' ? 'English' : 'زبان متن منبع'}`)
    : '- زبان سوالات: اگر متن فارسی است فارسی، وگرنه همان زبان متن درس.';
  const stemOpen = subjectKind === 'stem'
    ? '- برای fitb و short پاسخ فقط واژه یا عدد صحیح کوچک باشد. فرمول، توان، رادیکال، دلتا، کسر و نماد ریاضی در correct_answer ممنوع است. محاسبه را فقط با mcq بپرس.\n'
    : '';

  return `تو طراح آزمون آموزشی حرفه‌ای هستی. خروجی فقط یک JSON معتبر و کامل است. هیچ متنی قبل یا بعد از JSON ننویس.

${subjectBlock(subjectKind, lang, meta)}

${examTypeBlock(config, subjectKind)}

قوانین عمومی:
${langLine}
${stemOpen}- سطح دشواری درخواستی کاربر: ${config.difficulty}
${(meta && meta.styleText) ? meta.styleText : ''}
- تعداد سوال: ${config.num_questions}
- جمع بارم آزمون همیشه دقیقاً ۲۰ نمره است، مستقل از تعداد سؤال‌ها. قبل از ارسال JSON جمع points را چک کن تا ۲۰ شود.
- points را هوشمندانه بگذار (واحد ۰٫۵): درست/نادرست ۰٫۵ تا ۱؛ چهارگزینه‌ای ساده ۱ تا ۱٫۵ و محاسباتی ۱٫۵ تا ۲٫۵؛ جای‌خالی ۱ تا ۲؛ تشریحی کوتاه ۲ تا ۳ و مسئله چندمرحله‌ای ۳ تا ۶. سؤال سخت‌تر و طولانی‌تر بارم بیشتر.
- explanation یک یا دو جمله باشد که چرا پاسخ درست است.
${rangeBlock}
- ممنوع: سوال از نام مؤلف، ناشر، تالیف، ویراستار، شابک، چاپ، قیمت، سخن با دانش‌آموز، پیشگفتار، تقدیم‌نامه، فهرست مطالب، شناسنامه کتاب.
- فقط از مطلب درسی سوال بساز (تعریف، قانون، علت و معلول، فرمول، مفهوم، رویداد، نکتهٔ آموزشی).
- هر سوال مستقل، واضح و قابل تصحیح قطعی باشد.
- concept_tags: ۲ تا ۴ برچسب موضوعی واقعی از خود درس.
- explanation و solution_steps و common_mistake هر کدام حداکثر ۲ جمله کوتاه.
- difficulty از ۱ تا ۵.
- داخل رشته‌های JSON از کاراکتر " و خط جدید خام استفاده نکن؛ گیومه فارسی «» بگذار.
- بین اشیای آرایه حتماً ویرگول بگذار. ویرگول اضافه قبل از ] یا } نگذار.
- JSON را کامل ببند. اگر جا نشد، همان سوال‌های کامل را ببند؛ JSON ناقص نفرست.

شکل JSON:
${jsonShapeBlock(config)}

متن منبع (فقط محتوای درسی مجاز):
${sourceText}`;
}

function prepareSource(config) {
  const cleaned = sanitizeSourceText(config.source_text);
  const extracted = extractChapterRange(cleaned, config.chapter_filter, config.chapter_filter_end);
  const blob = `${extracted.text}\n${config.chapter_filter || ''}`;
  const subjectKind = detectSubjectKind(blob);
  const lang = detectLanguageMode(extracted.text);
  return {
    text: extracted.text,
    isStem: subjectKind === 'stem',
    subjectKind,
    lang,
    filterApplied: !!extracted.applied,
    filterLabel: extracted.filterLabel || chapterFilterLabel(parseChapterHint(config.chapter_filter), parseChapterHint(config.chapter_filter_end)),
  };
}

function buildAnalysisPrompt({ exam_title, score_percentage, questions, compact, profile }) {
  if (compact || profile) {
    const p = profile || {};
    const wrongs = Array.isArray(p.w) ? p.w.slice(0, 5) : [];
    const lines = wrongs.map((q) => `#${q.n || ''} ${q.tp || ''} ${q.df || ''} [${q.tg || ''}] ua:${String(q.ua || '').slice(0, 40)} ca:${String(q.ca || '').slice(0, 40)} ${q.cm ? `cm:${String(q.cm).slice(0, 40)}` : ''}`).join('\n');
    return `مشاور تشخیصی هستی. عددها از قبل محاسبه شده. فقط JSON کوتاه. تکرار درصد نکن. شعار ننویس.

pct:${p.pct ?? score_percentage} h:${p.h || ''} mix:${JSON.stringify(p.mix || {})} foc:${p.foc || ''} hist:${JSON.stringify(p.hist || null)} ids:${(p.ins || []).join(',')}
غلط‌ها:
${lines || '—'}

JSON:
{"headline":"یک خط","insights":[{"text":"کشف غیرواضح","evidence":"شاهد کوتاه"}],"strengths":["حداکثر۲"],"focus":{"topic":"","why":"","do_next":"یک کار"}}`;
  }

  const rows = (questions || []).slice(0, 8).map((q, i) => {
    const mark = q.is_correct ? 'درست' : 'غلط';
    return `${i + 1}) [${mark}] ${String(q.prompt || '').slice(0, 120)} | ua:${String(q.user_answer || '').slice(0, 40)} | ca:${String(q.correct_answer || '').slice(0, 40)}`;
  }).join('\n');

  return `فقط JSON کوتاه بده. عنوان:${exam_title || 'آزمون'} درصد:${score_percentage}
${rows}
{"headline":"یک خط","insights":[{"text":"...","evidence":"..."}],"strengths":["..."],"focus":{"topic":"","why":"","do_next":""}}`;
}

function prepareLatex(text) {
  let s = String(text || '');
  if (!s) return s;
  if (/\$|\\\(|\\\[/.test(s)) return s;
  s = s.replace(/(\\frac\{[^{}]+\}\{[^{}]+\}|\\sqrt\{[^{}]+\}|\\ce\{[^{}]+\}|\\mathrm\{[^{}]+\})/g, '$$$1$$');
  s = s.replace(/(^|[^\w$\\])([A-Za-z](?:_[A-Za-z0-9]+)?\s*\^\s*-?\d+)(?=$|[^\w$])/g, '$1$$$2$$');
  return s;
}

function isDummyOption(text) {
  const t = String(text || '').replace(/[.\u200c]/g, ' ').replace(/\s+/g, ' ').trim();
  if (!t) return true;
  return /^(گزینه\s*([۰-۹0-9]{1,2}|اول|دوم|سوم|چهارم|پنجم|[آابپجabcd])|option\s*[1-4a-d]|choice\s*[1-4]|n\/a|نامشخص)$/i.test(t);
}

function isNonLessonQuestion(q) {
  const blob = `${q && q.prompt || ''} ${q && q.explanation || ''} ${((q && q.concept_tags) || []).join(' ')} ${((q && q.options) || []).map((o) => o && o.text || '').join(' ')}`;
  return /(نام\s*مؤلف|نام\s*مولف|نام\s*ناشر|شابک|تالیف\s*کتاب|تألیف\s*کتاب|ویراستار\s*کتاب|سخن\s*با\s*دانش|پیشگفتار|فیپا|چاپخانه|تیراژ|نوبت\s*چاپ|ISBN|قطع\s*کتاب|لیتوگرافی)/i.test(blob);
}

function buildCurriculumAwarePrompt(config, sourceText, subjectKind, lang, extras) {
  extras = extras || {};
  const middleLang = subjectKind === 'language' && extras.gradeBand === 'middle';
  const langLine = subjectKind === 'language'
    ? (middleLang
      ? '- دانش‌آموز متوسطه اول / راهنمایی است. صورت سوال، گزینه‌ها و توضیح حتماً فارسی باشد. پاسخ می‌تواند یک واژه کوتاه از زبان درس باشد.'
      : `- زبان سوال و جواب: ${lang === 'ar' ? 'عربی' : lang === 'en' ? 'English' : 'زبان متن منبع'}`)
    : '- زبان سوالات: فارسی، مگر درس زبان باشد.';
  const stemOpen = subjectKind === 'stem'
    ? '- برای fitb و short پاسخ فقط واژه یا عدد صحیح کوچک باشد. فرمول، توان، رادیکال، دلتا، کسر و نماد ریاضی در correct_answer ممنوع است. محاسبه را فقط با mcq بپرس.\n'
    : '';
  const bookletNote = extras.bookletNote || '';
  const policyText = extras.policyText || subjectBlock(subjectKind, lang, extras);
  const blueprintText = extras.blueprintText || examTypeBlock(config, subjectKind);
  return `تو طراح آزمون آموزشی حرفه‌ای هستی. فقط یک JSON معتبر و کامل برگردان. هیچ توضیح یا متنی قبل یا بعد از JSON ننویس.

${policyText}

${blueprintText}

قوانین:
${langLine}
${stemOpen}- سطح دشواری: ${config.difficulty}
- جمع بارم آزمون همیشه دقیقاً ۲۰ نمره است، مستقل از تعداد سؤال‌ها. قبل از ارسال JSON جمع points را چک کن.
- points هوشمندانه (واحد ۰٫۵): tf حدود ۰٫۵–۱، mcq حدود ۱–۲٫۵، fitb حدود ۱–۲، short حدود ۲–۶. سخت‌تر و چندمرحله‌ای بارم بیشتر.
- explanation را یک یا دو جمله کوتاه بنویس که چرا پاسخ درست است.
${extras.styleText ? extras.styleText : ''}
- تعداد سوال: ${config.num_questions}
- منبع: پایه و کتاب و فصل‌های انتخاب‌شده. اگر فقط فهرست فصل است، از دانش برنامه درسی رسمی ایران برای همان پایه و همان فصل سؤال جدید بساز. از ساختن سؤال خودداری نکن.
- متن کتاب را نقل یا جعل نکن؛ صورت سؤال را خودت بنویس.
- جزوه فقط تکمیلی همان محدوده است و جایگزین کتاب نیست.
${bookletNote}
- ممنوع: مؤلف، ناشر، تالیف، شابک، سخن با دانش‌آموز، پیشگفتار، فهرست چاپ.
- سؤال تکراری نساز.
- داخل رشته‌های JSON از کاراکتر " و خط جدید خام استفاده نکن؛ گیومه «» بگذار.
- JSON را کامل ببند.
- فرمول‌های ریاضی/فیزیک/شیمی را با LaTeX داخل $...$ بنویس (\\\\frac و \\\\sqrt و \\\\ce{H2O} و \\\\mathrm{m/s}).
- اگر نمودار، محور مختصات، جدول داده، شکل هندسی یا مدار لازم است فیلد figure را کامل پر کن (نه اینکه فقط در متن بگویی شکل بکش).

شکل خروجی:
{"exam":{"title":"عنوان کوتاه","questions":[/* دقیقاً ${config.num_questions} سؤال */]}}
هر سؤال: {"q_id":"q_1","type":"mcq|tf|fitb|short","prompt":"صورت با $\\\\frac{a}{b}$ در صورت نیاز","options":[],"correct_answer":"","concept_tags":["فصل"],"difficulty":3,"points":2,"explanation":"چرا","solution_steps":"","common_mistake":"","figure":null}
mcq: دقیقاً ۴ گزینه با متن واقعی، یکی is_correct=true. هرگز «گزینه ۱» نگذار.
tf: options فقط درست و نادرست.
fitb و short: options=[].

محدوده آزمون:
${sourceText}`;
}

module.exports = {
  sanitizeSourceText,
  extractChapterRange,
  detectStem: (t) => detectSubjectKind(t) === 'stem',
  detectSubjectKind,
  detectLanguageMode,
  buildGenerationPrompt,
  buildCurriculumAwarePrompt,
  buildAnalysisPrompt,
  prepareSource,
  mixedDistribution,
  isDummyOption,
  isNonLessonQuestion,
  findHeadingHits,
  prepareLatex,
};
