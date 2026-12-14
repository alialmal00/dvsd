// routes/gamificationRoutes.js
const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const Gamification = require('../models/Gamification');

// همگام‌سازی دستی دستاوردها از روی سابقه واقعی کاربر
router.post('/sync', authMiddleware, async (req, res) => {
    try {
        const stats = await Gamification.syncFromHistory(req.user.id);
        const points = await Gamification.getUserPoints(req.user.id);
        res.json({ success: true, data: { points, stats } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'خطا در این بخش' });
    }
});

// ثبت فعالیت موفق مشاور هوشمند از سمت فرانت‌اند
// این endpoint برای اطمینان است؛ اگر advisorController هم ثبت کرده باشد، مدل از دوباره‌شماری جلوگیری می‌کند.
router.post('/advisor-activity', authMiddleware, async (req, res) => {
    try {
        const { message = '', reply = '' } = req.body || {};
        const messageId = await Gamification.logAdvisorMessage(req.user.id, message, reply);
        const points = await Gamification.getUserPoints(req.user.id);
        res.json({ success: true, data: { messageId, points } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'خطا در این بخش' });
    }
});

// دریافت امتیازات و سطح کاربر
router.get('/my-points', authMiddleware, async (req, res) => {
    try {
        const points = await Gamification.getUserPoints(req.user.id);
        res.json({ success: true, data: { points } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'خطا در این بخش' });
    }
});

// دریافت آخرین تراکنش‌های امتیاز
router.get('/recent-transactions', authMiddleware, async (req, res) => {
    try {
        const limit = parseInt(req.query.limit) || 20;
        const transactions = await Gamification.getRecentTransactions(req.user.id, limit);
        res.json({ success: true, data: { transactions } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'خطا در این بخش' });
    }
});

// دریافت همه نشان‌ها با وضعیت کسب‌شده/نکسب‌شده
router.get('/all-badges', authMiddleware, async (req, res) => {
    try {
        const badges = await Gamification.getAllBadgesWithStatus(req.user.id);
        res.json({ success: true, data: { badges } });
    } catch (error) {
        res.status(500).json({ success: false, message: 'خطا در این بخش' });
    }
});

module.exports = router;
