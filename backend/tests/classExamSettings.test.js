const test = require('node:test');
const assert = require('node:assert/strict');
const { publicSettings } = require('../utils/classExamSettings');

test('public exam settings expose student-facing rules, including negative marking', () => {
  const settings = publicSettings({
    exam_duration: 45,
    max_attempts: 2,
    no_back: true,
    prevent_copy: true,
    shuffle_questions: true,
    negative_mark: 0.25,
    score_reveal: { mode: 'manual' },
  });

  assert.equal(settings.exam_duration, 45);
  assert.equal(settings.max_attempts, 2);
  assert.equal(settings.no_back, true);
  assert.equal(settings.prevent_copy, true);
  assert.equal(settings.shuffle_questions, true);
  assert.equal(settings.negative_mark, 0.25);
  assert.deepEqual(settings.score_reveal, { mode: 'manual' });
});
