// routes/authRoutes.js
const express = require('express');
const router = express.Router();

const authController = require('../controllers/authController');
const profileController = require('../controllers/profileController');
const { authMiddleware } = require('../middleware/auth');

// =============================================
// 🔓 مسیرهای عمومی احراز هویت
// =============================================
router.post('/register', (req, res, next) => Promise.resolve(authController.register(req, res, next)).catch(next));
router.post('/verify', (req, res, next) => Promise.resolve(authController.verifyCode(req, res, next)).catch(next));
router.post('/resend-verification', (req, res, next) => Promise.resolve(authController.resendVerification(req, res, next)).catch(next));
router.post('/login', (req, res, next) => Promise.resolve(authController.login(req, res, next)).catch(next));
router.post('/refresh', (req, res, next) => Promise.resolve(authController.refreshSession(req, res, next)).catch(next));
router.post('/forgot-password', (req, res, next) => Promise.resolve(authController.forgotPassword(req, res, next)).catch(next));
router.post('/reset-password', (req, res, next) => Promise.resolve(authController.resetPassword(req, res, next)).catch(next));

// =============================================
// 🔒 مسیرهای نیازمند ورود
// =============================================
router.get('/me', authMiddleware, authController.getMe);
router.post('/logout', authController.logout);
router.get('/logout', authController.logout);

// =============================================
// 👤 مسیرهای مستقل پروفایل زیر auth
// =============================================
router.get('/profile', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.getProfile(req, res, next)).catch(next);
});

router.post('/profile', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.updateProfile(req, res, next)).catch(next);
});

router.put('/profile', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.updateProfile(req, res, next)).catch(next);
});

router.patch('/profile', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.updateProfile(req, res, next)).catch(next);
});

router.post('/profile/password', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.changePassword(req, res, next)).catch(next);
});

router.put('/profile/password', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.changePassword(req, res, next)).catch(next);
});

router.patch('/profile/password', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.changePassword(req, res, next)).catch(next);
});

// مسیر قدیمی تغییر رمز برای سازگاری
router.post('/change-password', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.changePassword(req, res, next)).catch(next);
});

router.put('/change-password', authMiddleware, (req, res, next) => {
  Promise.resolve(profileController.changePassword(req, res, next)).catch(next);
});

// =============================================
// 🎭 انتخاب نقش فقط برای انتخاب نقش
// =============================================
router.post('/select-role', authMiddleware, authController.selectRole);

module.exports = router;
