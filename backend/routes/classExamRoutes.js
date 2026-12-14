// routes/classExamRoutes.js
const express = require('express');
const router = express.Router();
const { authMiddleware, roleMiddleware } = require('../middleware/auth');
const { checkExamLimit, requirePaidSubscription } = require('../middleware/entitlement');
const {
    createExam,
    getTeacherExamLimits,
    getClassExams,
    getExamById,
    updateExam,
    publishExam,
    deleteExam,
    getMyExams,
    submitExam,
    startExam,
    saveExamProgress,
    grantRetake,
    releaseResults,
    getExamResults,
    getMyResults,
    getClassProgress,
    reviewOpenAnswers
} = require('../controllers/classExamController');

// =============================================
// 🔒 همه مسیرها نیاز به احراز هویت دارند
// =============================================
router.use(authMiddleware);

// پنل دانشجو: عضویت و مدیریت کلاس حذف شده است؛ هیچ مسیر کلاس یا آزمون کلاسی برای نقش دانشجو باز نیست
router.use((req, res, next) => {
  if (req.user && req.user.role === 'university') {
    return res.status(403).json({
      success: false,
      message: 'کلاس و آزمون کلاسی در پنل دانشجو فعال نیست.',
      error: 'CLASS_FEATURE_NOT_AVAILABLE',
    });
  }
  next();
});

// =============================================
// 📊 محدودیت‌های معلم
// =============================================
router.get('/teacher/limits', roleMiddleware('teacher', 'university'), getTeacherExamLimits);

// =============================================
// 📝 آزمون‌های کلاسی
// =============================================

// ایجاد آزمون جدید
router.post('/exam/create', roleMiddleware('teacher', 'university'), requirePaidSubscription, checkExamLimit, createExam);

// دریافت آزمون‌های کلاس (معلم)
router.get('/class/:classId/exams', roleMiddleware('teacher', 'university'), getClassExams);

// دریافت یک آزمون
router.get('/exam/:examId', getExamById);

// به‌روزرسانی آزمون
router.put('/exam/:examId', roleMiddleware('teacher', 'university'), updateExam);

// انتشار آزمون
router.post('/exam/:examId/publish', roleMiddleware('teacher', 'university'), requirePaidSubscription, publishExam);

// حذف آزمون
router.delete('/exam/:examId', roleMiddleware('teacher', 'university'), deleteExam);

// =============================================
// 👨‍🎓 دانش‌آموز
// =============================================

// دریافت آزمون‌های دانش‌آموز
router.get('/my-exams', getMyExams);

router.post('/exam/:examId/start', startExam);
router.post('/exam/:examId/progress', saveExamProgress);
router.post('/exam/:examId/submit', submitExam);
router.post('/exam/:examId/grant-retake', roleMiddleware('teacher', 'university'), grantRetake);
router.post('/exam/:examId/release-results', roleMiddleware('teacher', 'university'), releaseResults);

// دریافت نتایج یک آزمون (معلم)
router.get('/exam/:examId/results', roleMiddleware('teacher', 'university'), getExamResults);
router.post('/submission/:submissionId/review', roleMiddleware('teacher', 'university'), reviewOpenAnswers);

// دریافت نتایج دانش‌آموز
router.get('/my-results', getMyResults);

// دریافت آمار پیشرفت کلاس
router.get('/class/:classId/progress', roleMiddleware('teacher'), getClassProgress);

module.exports = router;