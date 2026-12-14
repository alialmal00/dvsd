const test = require('node:test');
const assert = require('node:assert/strict');
const { scoreQuestions } = require('../utils/answerGrade');
const { parseSettings } = require('../utils/classExamSettings');

const choice = (q_id, points = 1, type = 'mcq') => ({
  q_id,
  type,
  points,
  options: [
    { id: 'a', text: 'الف', is_correct: true },
    { id: 'b', text: 'ب', is_correct: false },
    { id: 'c', text: 'ج', is_correct: false },
    { id: 'd', text: 'د', is_correct: false },
  ],
});

const questions = [choice('q1', 1), choice('q2', 2), choice('q3', 1)];
const answers = { q1: 'a', q2: 'b' }; // q1 correct, q2 wrong, q3 unanswered

test('negative mark is subtracted in points for each wrong answered MCQ', () => {
  const r = scoreQuestions(questions, answers, {}, false, { negativeMark: 0.5 });
  assert.equal(r.score, 0.5); // 1 (q1) - 0.5 (q2 wrong)
  assert.equal(r.wrongCount, 1);
  assert.equal(r.unansweredCount, 1);
  assert.equal(r.totalPoints, 4);
});

test('negative mark above 1 point is honoured (not capped at 1)', () => {
  const r = scoreQuestions(questions, answers, {}, false, { negativeMark: 1.5 });
  assert.equal(r.score, 0); // 1 - 1.5 = -0.5, clamped to 0 at the total level
});

test('unanswered questions are never penalised', () => {
  const r = scoreQuestions(questions, { q1: 'a' }, {}, false, { negativeMark: 2 });
  assert.equal(r.score, 1);
});

test('true/false wrong answers are not penalised (rule applies to 4-option MCQ only)', () => {
  const tf = [{ q_id: 't1', type: 'tf', points: 1, options: [{ id: 'true', is_correct: true }, { id: 'false', is_correct: false }] }];
  const r = scoreQuestions(tf, { t1: 'false' }, {}, false, { negativeMark: 1 });
  assert.equal(r.score, 0);
  assert.equal(r.wrongCount, 1);
});

test('no negative mark keeps the previous scoring', () => {
  const r = scoreQuestions(questions, answers, {}, false, {});
  assert.equal(r.score, 1);
});

test('settings keep negative marks in points, rounded to 2 decimals, capped at 10', () => {
  assert.equal(parseSettings({ negative_mark: '0.333' }).negative_mark, 0.33);
  assert.equal(parseSettings({ negative_mark: 2 }).negative_mark, 2);
  assert.equal(parseSettings({ negative_mark: 25 }).negative_mark, 10);
  assert.equal(parseSettings({ negative_mark: -3 }).negative_mark, 0);
});
