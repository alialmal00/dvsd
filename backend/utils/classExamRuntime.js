const logger = require('./logger');
const { gradeOpenItems, scoreQuestions, classifyLanguageExam } = require('./answerGrade');
const { createGradingGate } = require('./gradingQuota');
const {
  parseSettings,
  sanitizeConfig,
  allowedAttempts,
  windowStatus,
  studentReveal,
  buildLayout,
  presentForTaking,
  presentForResult,
  publicSettings,
} = require('./classExamSettings');

let schemaReady = false;

// مهلت ارسال پاسخ‌ها بعد از پایان زمان آزمون (برای تلاش مجدد در صورت قطعی اینترنت).
// در این بازه دانش‌آموز می‌تواند پاسخ‌هایش را ارسال کند و تلاشش هنوز تمام‌شده محسوب نمی‌شود.
const SUBMIT_GRACE_MS = 10 * 60 * 1000;

function submitDeadlinePassed(row) {
  if (!row || !row.ends_at) return false;
  return Date.now() > new Date(row.ends_at).getTime() + SUBMIT_GRACE_MS;
}

async function ensureAttemptSchema(db) {
  if (schemaReady) return;
  await db.query(`ALTER TABLE class_exam_submissions ADD COLUMN IF NOT EXISTS attempt_no INTEGER DEFAULT 1`);
  await db.query(`ALTER TABLE class_exam_submissions ADD COLUMN IF NOT EXISTS started_at TIMESTAMP`);
  await db.query(`ALTER TABLE class_exam_submissions ADD COLUMN IF NOT EXISTS ends_at TIMESTAMP`);
  await db.query(`ALTER TABLE class_exam_submissions ADD COLUMN IF NOT EXISTS layout JSONB DEFAULT '{}'::jsonb`);
  await db.query(`ALTER TABLE class_exam_submissions DROP CONSTRAINT IF EXISTS class_exam_submissions_status_check`);
  try {
    const cons = await db.query(`
      SELECT c.conname, pg_get_constraintdef(c.oid) AS def
      FROM pg_constraint c
      WHERE c.conrelid = 'class_exam_submissions'::regclass AND c.contype = 'u'
    `);
    for (const row of cons.rows) {
      const def = String(row.def || '');
      if (/exam_id/i.test(def) && /student_id/i.test(def) && !/attempt_no/i.test(def)) {
        await db.query(`ALTER TABLE class_exam_submissions DROP CONSTRAINT IF EXISTS ${row.conname}`);
      }
    }
    const idxs = await db.query(`
      SELECT indexname, indexdef FROM pg_indexes
      WHERE tablename = 'class_exam_submissions' AND schemaname = ANY (current_schemas(false))
    `);
    for (const row of idxs.rows) {
      const def = String(row.indexdef || '');
      if (/unique/i.test(def) && /exam_id/i.test(def) && /student_id/i.test(def) && !/attempt_no/i.test(def) && !/CREATE UNIQUE INDEX uq_class_exam_submissions_attempt/i.test(def)) {
        await db.query(`DROP INDEX IF EXISTS ${row.indexname}`);
      }
    }
  } catch (e) {
    logger.warn('class exam unique migrate:', e.message);
  }
  await db.query(`
    CREATE UNIQUE INDEX IF NOT EXISTS uq_class_exam_submissions_attempt
    ON class_exam_submissions (exam_id, student_id, attempt_no)
  `);
  schemaReady = true;
}

function parseJson(v, fallback) {
  if (v == null) return fallback;
  if (typeof v === 'string') {
    try { return JSON.parse(v); } catch (_) { return fallback; }
  }
  return v;
}

function examQuestions(exam) {
  const data = parseJson(exam.exam_data, exam.exam_data) || {};
  return Array.isArray(data.questions) ? data.questions : [];
}

async function attemptCounts(db, examId, studentId) {
  const q = await db.query(
    `SELECT
        COUNT(*) FILTER (WHERE status = 'completed')::int AS completed,
        COUNT(*) FILTER (WHERE status = 'in_progress')::int AS running
     FROM class_exam_submissions WHERE exam_id = $1 AND student_id = $2`,
    [examId, studentId]
  );
  return q.rows[0] || { completed: 0, running: 0 };
}

async function gradePayload(exam, answers, settings) {
  const questions = examQuestions(exam);
  const answeredOpen = questions.filter((q) => (q.type === 'fitb' || q.type === 'short') && String((answers && answers[q.q_id]) || '').trim());
  const openItems = answeredOpen.map((q) => ({
    id: q.q_id,
    prompt: q.prompt,
    expected: q.correct_answer,
    answer: answers[q.q_id],
  }));
  const examMeta = {
    title: exam.title,
    subject: exam.class_subject,
    grade: exam.class_grade,
    class_subject: exam.class_subject,
    class_grade: exam.class_grade,
    class_name: exam.class_name,
    tags: questions.flatMap((q) => q.concept_tags || []),
  };
  let openGrades = [];
  // سقف تصحیح کلاسی به پلن معلم صاحب کلاس وصل است
  const gate = createGradingGate({ ownerId: exam.teacher_id });
  try { openGrades = await gradeOpenItems(openItems, examMeta, gate); } catch (_) { openGrades = []; }
  const openMap = Object.fromEntries(openGrades.map((g) => [g.id, g]));
  const scored = scoreQuestions(
    questions,
    answers,
    openMap,
    classifyLanguageExam(examMeta).languageExam,
    { negativeMark: settings.negative_mark }
  );
  const openReview = answeredOpen.map((q) => {
    const g = openMap[q.q_id] || {};
    return {
      q_id: q.q_id,
      prompt: q.prompt,
      expected: q.correct_answer,
      answer: answers[q.q_id] || '',
      ai_correct: g.correct === true,
      spelling: g.spelling === true,
      note: g.note || '',
      teacher_correct: null,
      points: q.points || 1,
    };
  });
  return { scored, openReview, gradingStatus: openReview.length ? 'pending_teacher' : 'final' };
}

async function finalizeRow(db, exam, row, answers, settings) {
  const payload = await gradePayload(exam, answers || {}, settings);
  await db.query(
    `UPDATE class_exam_submissions
     SET answers = $1::jsonb, score = $2, total_points = $3, score_percentage = $4,
         correct_count = $5, wrong_count = $6, status = 'completed', submitted_at = COALESCE(submitted_at, NOW()),
         grading_status = $7, open_review = $8::jsonb, time_spent = COALESCE(NULLIF(time_spent, 0), GREATEST(0, EXTRACT(EPOCH FROM (NOW() - COALESCE(started_at, NOW())))::int))
     WHERE id = $9`,
    [
      JSON.stringify(answers || {}),
      payload.scored.score,
      payload.scored.totalPoints,
      payload.scored.scorePercentage,
      payload.scored.correctCount,
      payload.scored.wrongCount,
      payload.gradingStatus,
      JSON.stringify(payload.openReview),
      row.id,
    ]
  );
  return payload;
}

async function finalizeExpired(db, exam, studentId, settings) {
  const open = await db.query(
    `SELECT * FROM class_exam_submissions
     WHERE exam_id = $1 AND student_id = $2 AND status = 'in_progress'
     ORDER BY attempt_no DESC LIMIT 1`,
    [exam.id, studentId]
  );
  const row = open.rows[0];
  if (!row) return null;
  if (!submitDeadlinePassed(row)) return row;
  const answers = parseJson(row.answers, {}) || {};
  await finalizeRow(db, exam, row, answers, settings);
  return null;
}

function remainingSeconds(endsAt) {
  if (!endsAt) return null;
  return Math.max(0, Math.floor((new Date(endsAt).getTime() - Date.now()) / 1000));
}

function takingPayload(exam, row, settings) {
  const examData = parseJson(exam.exam_data, exam.exam_data);
  const layout = parseJson(row.layout, {}) || {};
  return {
    attempt_id: row.id,
    attempt_no: row.attempt_no,
    started_at: row.started_at,
    ends_at: row.ends_at,
    server_now: new Date().toISOString(),
    remaining_seconds: remainingSeconds(row.ends_at),
    answers: parseJson(row.answers, {}) || {},
    exam_data: presentForTaking(examData, layout),
    settings: {
      no_back: settings.no_back,
      prevent_copy: settings.prevent_copy,
      exam_duration: settings.exam_duration,
    },
  };
}

function maskScore(row, reveal) {
  if (reveal.score) {
    return {
      score: row.score,
      total_points: row.total_points,
      score_percentage: row.score_percentage,
      correct_count: row.correct_count,
      wrong_count: row.wrong_count,
    };
  }
  return {
    score: null,
    total_points: row.total_points,
    score_percentage: null,
    correct_count: null,
    wrong_count: null,
  };
}

function resultPayload(exam, row, settings) {
  const reveal = studentReveal(settings, row.submitted_at);
  const examData = parseJson(exam.exam_data, exam.exam_data);
  const layout = parseJson(row.layout, {}) || {};
  const pending = row.grading_status === 'pending_teacher';
  return {
    reveal,
    pending_teacher: pending,
    grading_status: row.grading_status,
    ...maskScore(row, { score: reveal.score && !pending }),
    exam_data: presentForResult(examData, layout, reveal),
    open_review: reveal.key ? parseJson(row.open_review, []) : [],
  };
}

async function decorateStudentExam(db, exam, studentId) {
  const settings = parseSettings(exam.config);
  await finalizeExpired(db, exam, studentId, settings);
  const counts = await attemptCounts(db, exam.id, studentId);
  const allowed = allowedAttempts(settings, studentId);
  const win = windowStatus(settings);
  const latest = await db.query(
    `SELECT * FROM class_exam_submissions WHERE exam_id = $1 AND student_id = $2
     ORDER BY attempt_no DESC LIMIT 1`,
    [exam.id, studentId]
  );
  const last = latest.rows[0] || null;
  const inProgress = last && last.status === 'in_progress' ? last : null;
  const lastCompleted = last && last.status === 'completed' ? last : (
    await db.query(
      `SELECT * FROM class_exam_submissions WHERE exam_id = $1 AND student_id = $2 AND status = 'completed' ORDER BY attempt_no DESC LIMIT 1`,
      [exam.id, studentId]
    )
  ).rows[0] || null;
  const canStart = win.ok && !inProgress && counts.completed < allowed;
  const reveal = lastCompleted ? studentReveal(settings, lastCompleted.submitted_at) : { score: false, key: false, solution: false };
  exam.exam_data = presentForTaking(parseJson(exam.exam_data, exam.exam_data), inProgress ? parseJson(inProgress.layout, {}) : { question_order: [], option_order: {} });
  exam.config = publicSettings(settings);
  exam.attempts_used = counts.completed;
  exam.attempts_allowed = allowed;
  exam.can_start = canStart;
  exam.in_progress = Boolean(inProgress);
  exam.window_ok = win.ok;
  exam.window_message = win.ok ? '' : win.message;
  exam.submission_status = inProgress ? 'in_progress' : (lastCompleted ? 'completed' : null);
  if (lastCompleted && reveal.score && lastCompleted.grading_status !== 'pending_teacher') {
    exam.score = lastCompleted.score;
    exam.score_percentage = lastCompleted.score_percentage;
  } else {
    exam.score = null;
    exam.score_percentage = null;
  }
  exam.reveal = lastCompleted ? reveal : { score: false, key: false, solution: false };
  return exam;
}

module.exports = {
  ensureAttemptSchema,
  parseJson,
  parseSettings,
  sanitizeConfig,
  allowedAttempts,
  windowStatus,
  studentReveal,
  attemptCounts,
  finalizeExpired,
  finalizeRow,
  submitDeadlinePassed,
  SUBMIT_GRACE_MS,
  gradePayload,
  takingPayload,
  resultPayload,
  decorateStudentExam,
  buildLayout,
  presentForTaking,
  remainingSeconds,
};
