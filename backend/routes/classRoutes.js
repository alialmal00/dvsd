// routes/classRoutes.js
const express = require('express');
const router = express.Router();
const { authMiddleware, roleMiddleware } = require('../middleware/auth');
const { checkLimits, checkClassLimit } = require('../middleware/checkLimits');
const classController = require('../controllers/classController');
let deleteClassController = { deleteClass: (req, res) => res.status(500).json({ success: false, message: 'ماژول حذف کلاس روی سرور نیست' }) };
try { deleteClassController = require('../controllers/deleteClassController'); } catch (_) {}

function handle(name, fallback) {
  const fn = (classController && classController[name]) || fallback;
  if (typeof fn === 'function') return fn;
  return (req, res) => res.status(500).json({
    success: false,
    message: `تابع ${name} روی سرور موجود نیست`
  });
}

const teacherRoles = roleMiddleware('teacher', 'university');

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
// 🏢 مدیریت سازمان/مدرسه
// =============================================
router.post('/organization/create', handle('createOrganization'));
router.get('/organization/members', handle('getOrganizationMembers'));
router.get('/organization/full-members', handle('getOrganizationFullMembers'));
router.post('/organization/add-member', handle('addMemberToOrganization'));
router.post('/organization/leave', handle('leaveOrganization'));
router.delete('/organization/:organizationId/teacher/:teacherId', handle('expelTeacher'));
router.put('/organization/:organizationId/member/:memberId/role', handle('changeMemberRole'));

// =============================================
// 📚 کلاس‌ها
// =============================================

router.post('/class/create',
  teacherRoles,
  checkClassLimit,
  handle('createClass')
);

router.get('/class/my-classes', handle('getMyClasses'));
router.get('/class/:id', handle('getClassById'));

router.post('/class/join', handle('joinClassByCode'));
router.post('/class/:id/add-member', teacherRoles, handle('addStudentToClass'));
router.post('/class/:id/invite', teacherRoles, handle('inviteToClass'));
router.put('/class/accept-invite', handle('acceptInvitation'));
router.post('/class/:id/leave', handle('leaveClass'));
router.delete('/class/:id/member/:studentId', teacherRoles, handle('expelStudent'));
router.delete('/class/:id/member/:userId', teacherRoles, handle('removeMember'));
router.post('/class/:id/delete', teacherRoles, handle('deleteClass', deleteClassController.deleteClass));
router.delete('/class/:id', teacherRoles, handle('deleteClass', deleteClassController.deleteClass));
router.get('/class/:id/members', handle('getClassMembers'));
router.get('/class/:id/exams', handle('getClassExams'));

module.exports = router;
