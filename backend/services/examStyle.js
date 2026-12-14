// سبک سؤال بر اساس پایه و دشواری — بدون کپی کنکور/تیزهوشان (حق نشر)

function styleBand(grade) {
  const g = Number(grade && grade.grade_number);
  const name = String((grade && (grade.name_fa || grade.level_name || grade.slug)) || '');
  if (/دانشگاه|university/i.test(name) || g === 13) {
    return { key: 'university', fa: 'آزمون ورودی تحصیلات تکمیلی / سطح دانشگاهی' };
  }
  if (g >= 10 && g <= 12) return { key: 'konkur', fa: 'کنکور سراسری و امتحان نهایی' };
  if (g >= 7 && g <= 9) return { key: 'tizhooshan', fa: 'آزمون تیزهوشان متوسطه اول' };
  if (g >= 1 && g <= 6) return { key: 'tizhooshan_elem', fa: 'آزمون تیزهوشان / استعداد درخشان ابتدایی' };
  return { key: 'standard', fa: 'آزمون استاندارد همان پایه' };
}

function styleForItem(requested, itemDiff, bandKey) {
  if (requested === 'آسان') return 'none';
  if (requested === 'سخت') return itemDiff === 'آسان' ? 'none' : (bandKey || 'none');
  if (itemDiff === 'سخت') return bandKey || 'none';
  return 'none';
}

function examStylePrompt(config, pack) {
  const requested = config && config.difficulty ? config.difficulty : 'متوسط';
  const band = styleBand(pack && pack.grade);
  const n = Math.max(1, Number(config && config.num_questions) || 5);

  const copyright = `حق نشر (اجباری):
- هرگز صورت سؤال کنکور، تیزهوشان، نمونه دولتی، آزمون مدارس خاص یا بانک تست معروف را کپی یا نزدیک‌بازنویسی نکن.
- «مشابه» یعنی فقط سبک و سطح: ترکیب مفهوم، دام آموزشی، داده در جدول/نمودار، چند مرحلهٔ کوتاه.
- اعداد، داستان، شکل و گزینه‌ها باید کاملاً تازه و ساخت خودت باشند.`;

  if (requested === 'آسان') {
    return `${copyright}

سبک آزمون این درخواست: آسان
- هیچ سؤالی شبیه ${band.fa} نباشد.
- مستقیم، یک‌مرحله‌ای، بدون دام کنکوری/تیزهوشانی.
- مناسب همان پایه؛ محاسبات کوتاه و صورت روشن.`;
  }

  if (requested === 'سخت') {
    return `${copyright}

سبک آزمون این درخواست: سخت — معیار سطح: ${band.fa}
- تقریباً همهٔ سؤال‌ها باید در سبک و سطح ${band.fa} باشند (نه کپی).
- چندگزینه‌ای مفهومی، گزینهٔ انحرافی نزدیک، نیاز به دقت یا دو گام فکری.
- اگر شکل/جدول به فهم کمک می‌کند figure بگذار.
- خارج از کتاب همان پایه و فصل نرو؛ المپیاد بین‌المللی نساز.`;
  }

  const similarCount = Math.max(1, Math.round(n * 0.3));
  return `${copyright}

سبک آزمون این درخواست: متوسط — معیار سطح برای بخشی از سؤال‌ها: ${band.fa}
- حدود ${similarCount} سؤال از ${n} سؤال در سبک ${band.fa} باشند (طبق نقشه، ردیف‌هایی که exam_style دارند).
- بقیه معمولی و مفهومی همان پایه باشند.
- سؤال‌های سبک ${band.fa} کپی آزمون واقعی نباشند.`;
}

module.exports = { styleBand, styleForItem, examStylePrompt };
