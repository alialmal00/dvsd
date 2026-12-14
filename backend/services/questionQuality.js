// services/questionQuality.js
// کنترل کیفیت قطعی با کد — بدون API اضافه مگر جایگزینی ضروری.

const { isDummyOption, isNonLessonQuestion } = require('../utils/examGeneration');

function tfLike(value) {
  return /^(درست|نادرست|صحیح|غلط|true|false)$/i.test(String(value || '').trim());
}

function inspectQuestion(q, ctx) {
  const issues = [];
  const prompt = String(q && q.prompt || '').trim();
  if (prompt.length < 8) issues.push({ code: 'empty_prompt', severity: 'high', message: 'صورت سؤال خالی یا خیلی کوتاه است' });
  if (isNonLessonQuestion(q)) issues.push({ code: 'non_lesson', severity: 'high', message: 'سؤال از محتوای غیر درسی است' });
  const type = q && q.type;
  const opts = Array.isArray(q && q.options) ? q.options : [];

  if (type === 'mcq') {
    const real = opts.filter((o) => o && !isDummyOption(o.text));
    if (real.length < 3) issues.push({ code: 'few_options', severity: 'high', message: 'چهارگزینه‌ای گزینه واقعی کافی ندارد' });
    if (opts.some((o) => isDummyOption(o && o.text))) issues.push({ code: 'dummy_option', severity: 'high', message: 'گزینه ساختگی' });
    const corrects = real.filter((o) => o.is_correct === true);
    if (corrects.length !== 1) issues.push({ code: 'not_one_correct', severity: 'high', message: 'باید دقیقاً یک گزینه صحیح باشد' });
    const texts = real.map((o) => String(o.text || '').trim());
    if (new Set(texts).size < texts.length) issues.push({ code: 'duplicate_option', severity: 'medium', message: 'گزینه‌های تکراری' });
  } else if (type === 'tf') {
    if (opts.length !== 2) issues.push({ code: 'tf_options', severity: 'high', message: 'درست/نادرست باید دو گزینه داشته باشد' });
    const corrects = opts.filter((o) => o.is_correct === true);
    if (corrects.length !== 1) issues.push({ code: 'not_one_correct', severity: 'high', message: 'درست/نادرست باید یک پاسخ صحیح داشته باشد' });
  } else if (type === 'fitb') {
    if (!/_{3,}/.test(prompt)) issues.push({ code: 'missing_blank', severity: 'medium', message: 'جای‌خالی علامت ______ ندارد' });
    if (!String(q.correct_answer || '').trim()) issues.push({ code: 'no_answer', severity: 'high', message: 'پاسخ جای‌خالی خالی است' });
  } else if (type === 'short') {
    if (!String(q.correct_answer || '').trim()) issues.push({ code: 'no_answer', severity: 'high', message: 'پاسخ کوتاه خالی است' });
  }

  const titles = (ctx && ctx.chapterTitles) || [];
  if (titles.length && prompt.length > 8) {
    const blob = `${prompt} ${(q.concept_tags || []).join(' ')}`.toLowerCase();
    const hit = titles.some((t) => t && blob.includes(String(t).toLowerCase().slice(0, 18)));
    if (!hit && titles.length <= 6) {
      issues.push({ code: 'maybe_off_scope', severity: 'low', message: 'برچسب فصل در سؤال دیده نشد' });
    }
  }
  return issues;
}

function inspectExam(questions, ctx) {
  const reports = (questions || []).map((q, i) => {
    const issues = inspectQuestion(q, ctx);
    const high = issues.some((x) => x.severity === 'high');
    return {
      index: i,
      q_id: q.q_id,
      issues,
      status: high ? 'rejected' : (issues.length ? 'needs_fix' : 'approved'),
    };
  });
  const seen = new Map();
  reports.forEach((r, i) => {
    const key = String(questions[i] && questions[i].prompt || '').replace(/\s+/g, ' ').trim().slice(0, 80);
    if (!key) return;
    if (seen.has(key)) {
      r.issues.push({ code: 'duplicate_question', severity: 'high', message: 'سؤال تکراری' });
      r.status = 'rejected';
    } else seen.set(key, i);
  });
  return reports;
}

function autoFixQuestion(q, issues) {
  const codes = new Set((issues || []).map((i) => i.code));
  const next = { ...q, options: Array.isArray(q.options) ? q.options.map((o) => ({ ...o })) : [] };
  let changed = false;
  if (codes.has('dummy_option') && next.type === 'mcq') {
    next.options = next.options.filter((o) => !isDummyOption(o.text));
    changed = true;
  }
  if (codes.has('not_one_correct') && next.options.length) {
    let found = false;
    next.options = next.options.map((o, idx) => {
      const ok = !found && o.is_correct === true;
      if (ok) found = true;
      return { ...o, is_correct: ok };
    });
    if (!found) next.options[0].is_correct = true;
    changed = true;
  }
  if (codes.has('tf_options') || (next.type === 'tf' && next.options.length !== 2)) {
    const isTrue = next.options.some((o) => o.is_correct && tfLike(o.id) && String(o.id) === 'true')
      || next.options.some((o) => o.is_correct && o.text === 'درست');
    const falseMarked = next.options.some((o) => o.is_correct && (String(o.id) === 'false' || o.text === 'نادرست'));
    next.options = [
      { id: 'true', text: 'درست', is_correct: !falseMarked && (isTrue || !falseMarked) },
      { id: 'false', text: 'نادرست', is_correct: !!falseMarked },
    ];
    if (next.options.filter((o) => o.is_correct).length !== 1) {
      next.options[0].is_correct = true;
      next.options[1].is_correct = false;
    }
    changed = true;
  }
  if (codes.has('missing_blank') && next.type === 'fitb' && !/_{3,}/.test(next.prompt || '')) {
    next.prompt = `${next.prompt || ''} ______`;
    changed = true;
  }
  return { question: next, changed };
}

function applyQualityGate(questions, ctx, mode) {
  const reports = inspectExam(questions, ctx);
  const kept = [];
  const finalReports = [];
  questions.forEach((q, i) => {
    let item = q;
    let report = reports[i];
    if (report.status === 'needs_fix' || report.status === 'rejected') {
      const fixed = autoFixQuestion(item, report.issues);
      if (fixed.changed) {
        item = fixed.question;
        report = inspectQuestion(item, ctx);
        const high = report.some((x) => x.severity === 'high');
        report = {
          index: i,
          q_id: item.q_id,
          issues: report,
          status: high ? 'rejected' : (report.length ? 'needs_fix' : 'approved'),
          auto_fixed: true,
        };
      }
    }
    if (mode === 'student') {
      if (report.status === 'rejected') {
        finalReports.push({ ...report, status: 'replaced_pending' });
        return;
      }
      item.qc_status = 'approved';
      item.qc_notes = (report.issues || []).map((x) => x.message);
      kept.push(item);
      finalReports.push({ ...report, status: 'approved' });
      return;
    }
    item.qc_status = report.status === 'rejected' ? 'needs_fix' : report.status;
    item.qc_notes = (report.issues || []).map((x) => x.message);
    kept.push(item);
    finalReports.push(report);
  });
  return { questions: kept, reports: finalReports };
}

module.exports = { inspectQuestion, inspectExam, autoFixQuestion, applyQualityGate };
