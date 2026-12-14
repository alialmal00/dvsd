// routes/adminRoutes.js
const express = require('express');
const router = express.Router();
const adminController = require('../controllers/adminController');
const { authMiddleware, adminMiddleware } = require('../middleware/auth');
const { adminAccessGuard, adminRateLimit, auditAdminAction, issueAdminCsrfToken, adminCsrfProtection } = require('../middleware/adminSecurity');

// اگر به هر دلیل adminController ناقص deploy شود، Express نباید موقع start کرش کند.
// این wrapper خطای واضح runtime می‌دهد و از خطای Route.get undefined جلوگیری می‌کند.
const handler = (name) => async (req, res, next) => {
  const fn = adminController[name];
  if (typeof fn !== 'function') {
    return res.status(500).json({
      success: false,
      message: `هندلر مدیریت «${name}» روی سرور در دسترس نیست. فایل controllers/adminController.js ناقص یا نسخه قدیمی است.`,
      code: 'ADMIN_HANDLER_MISSING'
    });
  }
  return fn(req, res, next);
};

// همه مسیرها نیاز به ادمین واقعی + لایه امنیت اختصاصی دارند
router.use(authMiddleware);
router.use(adminMiddleware);
router.use(adminRateLimit);
router.use(adminAccessGuard);
router.use(auditAdminAction);

// CSRF token مخصوص عملیات حساس ادمین
router.get('/csrf-token', issueAdminCsrfToken);
router.use(adminCsrfProtection);

// آمار، تست و امنیت داشبورد
router.get('/dashboard-stats', handler('getDashboardStats'));
router.get('/testing/subscription', handler('getAdminTestingSubscription'));
router.post('/testing/usage/fill', handler('fillAdminTestingUsage'));
router.post('/testing/usage/reset', handler('resetAdminTestingUsage'));
router.get('/system-health', handler('getSystemHealth'));
router.get('/security/audit-logs', handler('getAdminAuditLogs'));

// مدیریت کاربران
router.get('/users', handler('getUsers'));
router.get('/users/:id', handler('getUserById'));
router.put('/users/:id', handler('updateUser'));
router.patch('/users/:id', handler('updateUser'));
router.put('/users/:id/status', handler('updateUserStatus'));
router.put('/users/:id/role', handler('updateUserRole'));
router.delete('/users/:id', handler('deleteUser'));
router.post('/users/:id/subscription', handler('grantUserSubscription'));
router.post('/users/:id/grant-subscription', handler('grantUserSubscription'));

// داده‌های مدیریتی کامل
router.get('/exams', handler('getAllExams'));
router.get('/exams/:source/:id', handler('getAdminExam'));
router.get('/classes', handler('getAllClasses'));
router.get('/classes/:id/members', handler('getClassMembers'));
router.put('/users/:id/password', handler('resetUserPassword'));
router.post('/users/:id/password', handler('resetUserPassword'));
router.get('/payments', handler('getAllPayments'));

// خروجی CSV
router.get('/export/:type', handler('exportCsv'));

// مدیریت پیام‌ها
router.get('/messages', handler('getMessages'));
router.put('/messages/:id/read', handler('markMessageAsRead'));
router.delete('/messages/:id', handler('deleteMessage'));

// مدیریت تیکت‌ها
router.get('/tickets', handler('getTickets'));
router.post('/tickets/:id/reply', handler('replyTicket'));
router.post('/tickets/:id/answer', handler('replyTicket'));
router.put('/tickets/:id/status', handler('updateTicketStatus'));
router.patch('/tickets/:id/status', handler('updateTicketStatus'));
router.delete('/tickets/:id', handler('deleteTicket'));

// مدیریت اشتراک‌ها
router.get('/plans', handler('getAdminPlans'));
router.get('/subscriptions', handler('getAllSubscriptions'));

// آمار
router.get('/exam-stats', handler('getExamStats'));
router.get('/activity-stats', handler('getActivityStats'));

module.exports = router;
