// utils/examGeneration.js
// پیش‌پردازش منبع + پرامپت ساخت آزمون باکیفیت (داشبورد و کلاس)

const META_LINE = /(isbn|issn|doi|copyright|all\s*rights|فیپا|شابک|رده[\s‌-]*بندی|کنگره|کتابخانه[\s‌ ]ملی|قطع[\s‌ ]کتاب|تیراژ|لیتوگرافی|صحافی|حروف[\s‌]*چینی|طرح[\s‌]*جلد|ناظر[\s‌]*چاپ|نوبت[\s‌]*چاپ|سال[\s‌]*چاپ|قیمت[\s:]|بها[\s:]|www\.|http|\.com|\.ir\b)/i;
const META_START = /^(نشر|ناشر|مؤلف|مولف|نویسنده|مترجم|ویراستار|گردآورنده|زیر نظر|با همکاری|چاپخانه|چاپ[:]|انتشارات|dedicated to|printed in)/i;
const STEM_RE = /(ریاضی|حسابان|حساب[\s‌]*دیفرانسیل|هندسه|گسسته|آمار|احتمال|جبر|مثلثات|دنباله|سری|حد|مشتق|انتگرال|فیزیک|مکانیک|سینماتیک|دینامیک|الکتریسته|مغناطیس|ترمودینامیک|نور|شیمی|استویک|استوکیومتری|مول|اسید|باز|اکسایش|آلی|physics|chemistry|algebra|calculus|geometry|math)/i;

const FA_NUM = { '۰': 0, '۱': 1, '۲': 2, '۳': 3, '۴': 4, '۵': 5, '۶': 6, '۷': 7, '۸': 8, '۹': 9 };
const FA_WORDS = {
  اول: 1, یک: 1, دوم: 2, دو: 2, سوم: 3, سه: 3, چهارم: 4, چهار: 4, پنجم: 5, پنج: 5,
  ششم: 6, شش: 6, هفتم: 7, هفت: 7, هشتم: 8, هشت: 8, نهم: 9, نه: 9, دهم: 10, ده: 10,
  یازدهم: 11, دوازدهم: 12, سیزدهم: 13, چهاردهم: 14, پانزدهم: 15,
};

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

function headingRegex() {
  return /(?:^|\n)\s*(فصل|بخش|درس|گفتار|unit|chapter|section)\s*([0-9]{1,3}|[۰-۹]{1,3}|اول|دوم|سوم|چهارم|پنجم|ششم|هفتم|هشتم|نهم|دهم|یازدهم|دوازدهم)\b[^\n]{0,80}/gi;
}

function headingNumber(kind, token) {
  const t = toEnDigits(token);
  if (FA_WORDS[t] != null) return FA_WORDS[t];
  const n = parseInt(t, 10);
  return Number.isFinite(n) ? n : null;
}

function extractChapterRange(sourceText, fromHint, toHint) {
  const text = String(sourceText || '');
  const from = parseChapterHint(fromHint);
  const to = parseChapterHint(toHint) || from;
  if (!from || (!from.label && !from.n)) return { text, applied: false };

  const re = headingRegex();
  const hits = [];
  let m;
  while ((m = re.exec(text)) !== null) {
    hits.push({ index: m.index, n: headingNumber(m[1], m[2]), raw: m[0] });
  }
  if (!hits.length) return { text, applied: false, filterLabel: chapterFilterLabel(from, to) };

  const startN = from.n;
  const endN = (to && to.n != null) ? to.n : startN;
  let startIdx = 0;
  let endIdx = text.length;
  if (startN != null) {
    const startHit = hits.find((h) => h.n === startN) || hits.find((h) => h.n != null && h.n >= startN);
    if (startHit) startIdx = startHit.index;
    if (endN != null) {
      const after = hits.find((h) => h.n != null && h.n > endN && h.index > startIdx);
      if (after) endIdx = after.index;
    }
  } else {
    const needle = from.label.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const idx = text.search(new RegExp(needle, 'i'));
    if (idx >= 0) startIdx = idx;
  }
  const sliced = text.slice(startIdx, endIdx).trim();
  return {
    text: sliced.length > 80 ? sliced : text,
    applied: sliced.length > 80,
    filterLabel: chapterFilterLabel(from, to),
  };
}

function chapterFilterLabel(from, to) {
  if (!from) return '';
  if (to && to.label && to.label !== from.label) return `از «${from.label}» تا «${to.label}»`;
  return `فقط «${from.label}»`;
}

function isMetaParagraph(p, index, total) {
  const s = p.trim();
  if (!s) return true;
  if (s.length < 8) return index < 8;
  if (META_LINE.test(s) && s.length < 220) return true;
  if (META_START.test(s) && (index < 12 || s.length < 180)) return true;
  if (index < 6 && /صفحه[\s‌]*عنوان|شناسنامه[\s‌]*کتاب|سرشناسه/.test(s)) return true;
  return false;
}

function sanitizeSourceText(raw) {
  const text = String(raw || '').replace(/\u0000/g, ' ').replace(/\r/g, '');
  const parts = text.split(/\n{2,}/);
  const kept = [];
  parts.forEach((p, i) => {
    if (!isMetaParagraph(p, i, parts.length)) kept.push(p.trim());
  });
  const out = (kept.length ? kept.join('\n\n') : text).trim();
  return out;
}

function detectStem(text) {
  return STEM_RE.test(String(text || ''));
}

function buildGenerationPrompt(config, sourceText) {
  const languageHint = ((String(sourceText).match(/[\u0600-\u06FF]/g) || []).length / Math.max(1, (String(sourceText).match(/\p{L}/gu) || []).length)) > 0.3 ? 'فارسی' : 'همان زبان متن منبع';
  const isStem = detectStem(sourceText) || detectStem(`${config.chapter_filter || ''} ${config.exam_type || ''}`);
  const from = parseChapterHint(config.chapter_filter);
  const to = parseChapterHint(config.chapter_filter_end);
  const rangeLabel = chapterFilterLabel(from, to);
  const rangeBlock = rangeLabel
    ? `- محدوده مجاز منبع: ${rangeLabel}. اگر متن بیرون از این محدوده است، نادیده بگیر.`
    : '- اگر محدوده فصل مشخص نشده، از کل محتوای درسی استفاده کن.';

  const stemBlock = isStem
    ? `
قوانین درس‌های حل‌کردنی (ریاضی / فیزیک / شیمی و مشابه):
- تمرین‌ها، مثال‌های حل‌شده و سوالات خود کتاب را کپی نکن.
- مفهوم را از متن بفهم (مثلاً دنباله حسابی) و یک مسئلهٔ تازه با اعداد، داستان یا دادهٔ جدید طرح کن.
- سطح سوال باید با سطح همان جزوه یکی باشد؛ سخت‌تر یا ساده‌تر از حد نساز.
- برای مسائل عددی، پاسخ یک مقدار مشخص باشد و solution_steps را مرحله‌به‌مرحله بنویس.
- گزینه‌های غلط باید اشتباهات رایج دانش‌آموز باشد، نه اعداد تصادفی بی‌ربط.
- واحدها را در فیزیک و شیمی درست بنویس.`
    : `
قوانین دروس مفهومی:
- سوال باید فهم مفهوم را بسنجد، نه حفظ یک جمله از مقدمه کتاب.
- از دانش‌آموز بخواه کاربرد، مقایسه، علت یا نتیجه را بگوید.`;

  return `تو طراح آزمون آموزشی حرفه‌ای هستی. از متن منبع یک آزمون استاندارد بساز.

قوانین اجباری:
- خروجی فقط JSON معتبر؛ هیچ متنی قبل یا بعد JSON ننویس.
- زبان سوالات: ${languageHint}
- نوع آزمون: ${config.exam_type}
- سطح دشواری کلی: ${config.difficulty}
- تعداد سوال: ${config.num_questions}
${rangeBlock}
- متن ناشر، مؤلف، شابک، چاپ، قیمت، فهرست تشریفاتی، تقدیم‌نامه و هر چیز غیر درسی را کاملاً نادیده بگیر.
- فقط از محتوای اصلی درس سوال بساز.
- سوالات کتاب/جزوه را بازنویسی یا کپی نکن؛ فقط ایده مفهومی بگیر و سوال تازه بساز.
- هر سوال باید مستقل، واضح و قابل تصحیح قطعی باشد.
- برای چهارگزینه‌ای دقیقاً ۴ گزینه و فقط یک is_correct=true.
- برای درست/نادرست دو گزینه true و false.
- برای جای‌خالی در متن سوال از ______ استفاده کن.
- concept_tags باید موضوع واقعی درس باشد (۲ تا ۴ برچسب کوتاه).
- explanation: چرا پاسخ درست است (۱ تا ۳ جمله، به زبان دانش‌آموز).
- solution_steps: برای سوالات حل‌کردنی مراحل حل.
- common_mistake: یک اشتباه رایج.
- points عدد ۱ تا ۱۰ و difficulty عدد ۱ تا ۵.
${stemBlock}

ساختار JSON دقیقاً این باشد:
{
  "exam": {
    "id": "exam_id",
    "title": "عنوان آزمون بر اساس محتوای درسی",
    "type": "mcq|tf|fitb|short|mixed",
    "difficulty": "${config.difficulty}",
    "questions": [
      {
        "q_id": "q_1",
        "type": "mcq|tf|fitb|short",
        "prompt": "متن سوال",
        "options": [{"id":"a","text":"گزینه","is_correct":true}],
        "correct_answer": "برای سوالات متنی",
        "concept_tags": ["موضوع"],
        "difficulty": 3,
        "points": 2,
        "explanation": "توضیح پاسخ",
        "solution_steps": "مراحل حل در صورت نیاز",
        "common_mistake": "اشتباه رایج"
      }
    ]
  },
  "grading_instructions": {"weights": {"mcq": 1, "tf": 1, "fitb": 2, "short": 2}},
  "feedback_template": {"fa": "{{score}} از {{total}}"},
  "ui_theme": {"primary":"#1E40AF","accent":"#3B82F6","background":"#F9FAFB","text_on_primary":"#FFFFFF"}
}

متن منبع (فقط محتوای درسی):
${sourceText}`;
}

function prepareSource(config) {
  const cleaned = sanitizeSourceText(config.source_text);
  const extracted = extractChapterRange(cleaned, config.chapter_filter, config.chapter_filter_end);
  return {
    text: extracted.text,
    isStem: detectStem(extracted.text),
    filterApplied: extracted.applied,
    filterLabel: extracted.filterLabel || chapterFilterLabel(parseChapterHint(config.chapter_filter), parseChapterHint(config.chapter_filter_end)),
  };
}

module.exports = {
  sanitizeSourceText,
  extractChapterRange,
  detectStem,
  buildGenerationPrompt,
  prepareSource,
};
