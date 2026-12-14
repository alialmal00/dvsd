#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { makeBlueprint } = require('../services/examBlueprint');
const { applyQualityGate } = require('../services/questionQuality');
const { mixedDistribution, isDummyOption, buildCurriculumAwarePrompt } = require('../utils/examGeneration');
const { parseModelJson: parseJson, contentToText } = require('../utils/jsonRepair');
const { prepareLatex } = require('../utils/examGeneration');
const { styleBand, styleForItem, examStylePrompt } = require('../services/examStyle');
function packToSource(pack) {
  if (!pack) return '';
  const lines = [];
  if (pack.grade) lines.push(`پایه تحصیلی: ${pack.grade.name_fa}`);
  if (pack.book) {
    lines.push(`کتاب: ${pack.book.title}`);
    if (pack.book.content_status === 'outline') lines.push('فقط فهرست فصل‌ها');
  }
  (pack.chapters || []).forEach((ch) => lines.push(`فصل ${ch.chapter_number}: ${ch.title}`));
  return lines.join('\n');
}

function assert(c, m) { if (!c) throw new Error(m); }

const toc = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'data', 'public-toc.json'), 'utf8'));
assert(Array.isArray(toc.books) && toc.books.length >= 10, 'toc books');
const math7 = toc.books.find((b) => b.grade === 7 && b.subject === 'math');
assert(math7 && math7.chapters.length === 9, 'math7 9 chapters');

assert(!isDummyOption('۵'), 'digit 5 is real option');
assert(isDummyOption('گزینه 1'), 'dummy option');
assert(!isDummyOption('گرانیت'), 'real word');

const d = mixedDistribution(5);
assert(d.mcq + d.tf + d.fitb + d.short === 5, 'mix');

const bp = makeBlueprint(
  { num_questions: 8, exam_type: 'ترکیبی', difficulty: 'متوسط', exam_duration: 40 },
  { chapters: math7.chapters.map((c, i) => ({ id: i + 1, title: c.title || c })) }
);
assert(bp.items.length === 8, 'blueprint items');
assert(new Set(bp.items.map((x) => x.chapter_title)).size > 1, 'multi chapter');

const gated = applyQualityGate([
  { q_id: '1', type: 'mcq', prompt: 'نام مؤلف کتاب کیست؟', options: [{ text: 'گزینه 1', is_correct: true }], concept_tags: [] },
  { q_id: '2', type: 'mcq', prompt: 'حاصل ۲ به‌علاوه ۳ چند است؟', options: [
    { id: 'a', text: '۵', is_correct: true },
    { id: 'b', text: '۴', is_correct: false },
    { id: 'c', text: '۶', is_correct: false },
    { id: 'd', text: '۳', is_correct: false },
  ], concept_tags: ['عددهای صحیح'] },
], { chapterTitles: ['عددهای صحیح'] }, 'student');
assert(gated.questions.length === 1 && gated.questions[0].q_id === '2', 'qc keeps real math q, got ' + gated.questions.map((q) => q.q_id).join(','));

const pack = {
  grade: { name_fa: 'پایه هفتم', level_name: 'متوسطه اول' },
  subject: { name_fa: 'ریاضی', kind: 'stem' },
  book: { title: 'ریاضی پایه هفتم', content_status: 'outline' },
  chapters: [{ chapter_number: 2, title: 'عددهای صحیح', topics: [{ title: 'جمع و تفریق' }] }],
};
const src = packToSource(pack);
assert(src.includes('پایه هفتم'), 'source grade');
assert(src.includes('عددهای صحیح'), 'source chapter');
assert(src.includes('فهرست فصل'), 'outline notice');
assert(!src.includes('نام مؤلف'), 'no author');

const prompt = buildCurriculumAwarePrompt(
  { exam_type: 'ترکیبی', difficulty: 'متوسط', num_questions: 5 },
  src,
  'stem',
  'fa',
  { policyText: 'سیاست ریاضی', blueprintText: 'نقشه', bookletNote: '' }
);
assert(prompt.includes('عددهای صحیح'), 'prompt has chapter');
assert(prompt.includes('JSON'), 'prompt json');
assert(prompt.includes('از ساختن سؤال خودداری نکن') || prompt.includes('سؤال جدید بساز'), 'prompt must generate from outline');
assert(styleBand({ grade_number: 11 }).key === 'konkur', 'grade11 konkur');
assert(styleBand({ grade_number: 8 }).key === 'tizhooshan', 'grade8 tiz');
assert(styleBand({ grade_number: 4 }).key === 'tizhooshan_elem', 'grade4 tiz elem');
assert(styleForItem('آسان', 'سخت', 'konkur') === 'none', 'easy never konkur');
assert(styleForItem('سخت', 'سخت', 'konkur') === 'konkur', 'hard uses konkur');
assert(styleForItem('متوسط', 'سخت', 'tizhooshan') === 'tizhooshan', 'mid some tiz');
assert(examStylePrompt({ difficulty: 'آسان', num_questions: 5 }, { grade: { grade_number: 12 } }).includes('هیچ سؤالی شبیه'), 'easy prompt');
assert(examStylePrompt({ difficulty: 'سخت', num_questions: 5 }, { grade: { grade_number: 12 } }).includes('کنکور'), 'hard konkur prompt');
assert(examStylePrompt({ difficulty: 'سخت', num_questions: 5 }, { grade: { grade_number: 12 } }).includes('کپی'), 'copyright');
assert(prepareLatex('\\frac{1}{2}').includes('$'), 'wrap frac');
assert(prepareLatex('$x^2$') === '$x^2$', 'keep dollars');
assert(contentToText([{ type: 'text', text: '{"exam":{"questions":[]}}' }]).includes('exam'), 'array content');
assert(contentToText({ text: '{"a":1}' }).includes('a'), 'object content');
assert(!contentToText([{ thought: true, text: 'hidden' }, { text: 'visible' }]).includes('hidden'), 'skip thoughts');

const broken = '{"exam":{"title":"t","questions":[{"prompt":"a","type":"short"}]\n{"prompt":"b","type":"short"}]}}';
const repaired = parseJson(broken.replace(/\]\n\{/, '},{'));
assert(repaired.exam, 'json repair object');

console.log('exam redesign tests passed');
console.log('toc books', toc.books.length, 'math7 chapters', math7.chapters.length);
