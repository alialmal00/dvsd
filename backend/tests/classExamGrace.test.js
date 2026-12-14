const test = require('node:test');
const assert = require('node:assert/strict');
const { submitDeadlinePassed, SUBMIT_GRACE_MS } = require('../utils/classExamRuntime');

test('submit grace window keeps the attempt open after the timer ends', () => {
  const minutesAgo = (m) => new Date(Date.now() - m * 60 * 1000);
  assert.equal(SUBMIT_GRACE_MS, 10 * 60 * 1000);
  assert.equal(submitDeadlinePassed({ ends_at: minutesAgo(1) }), false);
  assert.equal(submitDeadlinePassed({ ends_at: minutesAgo(9) }), false);
  assert.equal(submitDeadlinePassed({ ends_at: minutesAgo(11) }), true);
  assert.equal(submitDeadlinePassed({ ends_at: null }), false);
  assert.equal(submitDeadlinePassed(null), false);
});
