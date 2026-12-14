const logger = require('../utils/logger');

function n(v) {
  const x = parseInt(v, 10);
  return Number.isFinite(x) ? x : 0;
}

async function getExamTracking(req, res) {
  const userId = req.user && req.user.id;
  if (!userId) {
    return res.status(401).json({ success: false, message: 'وارد شوید' });
  }

  try {
    const svc = require('../services/subscriptionService');
    const live = await svc.liveExamTracking(userId);
    return res.json({
      success: true,
      build: 'exam-tracking-v2',
      data: {
        personal_exams_completed: n(live.personal_exams_completed),
        personal_questions_answered: n(live.personal_questions_answered),
        class_exams_taken: n(live.class_exams_taken),
        class_questions_answered: n(live.class_questions_answered),
        class_exams_created: n(live.class_exams_created),
        class_exams_submitted: n(live.class_exams_submitted),
        class_questions_created: n(live.class_questions_created),
        class_questions_submitted: n(live.class_questions_submitted),
      },
    });
  } catch (e) {
    logger.error('exam-tracking-v2:', e.message);
    return res.json({
      success: true,
      build: 'exam-tracking-v2-empty',
      data: {
        personal_exams_completed: 0,
        personal_questions_answered: 0,
        class_exams_taken: 0,
        class_questions_answered: 0,
        class_exams_created: 0,
        class_exams_submitted: 0,
      },
    });
  }
}

module.exports = { getExamTracking };
