// utils/gradingQuota.js
// ============================================
// سقف ماهانه تصحیح هوشمند پاسخ‌های باز.
// هر «دسته» = یک فراخوانی مدل برای حداکثر ۱۰ پاسخ باز.
// فقط وقتی دسته مصرف می‌شود که واقعاً مدل فراخوانی شود
// (پاسخ‌هایی که تطبیق محلی حل می‌کند هزینه ندارند).
// ============================================
const logger = require('./logger');
const svc = require('../services/subscriptionService');

const FEATURE = 'ai_grading_batches';

// gate را به gradeOpenItems می‌دهیم. در صورت خطا «اجازه ندارد» برمی‌گردد (fail closed).
function createGradingGate({ ownerId, isAdmin = false }) {
  let counted = false;
  let capReached = false;

  return {
    async reserve() {
      if (isAdmin) return true;
      if (!ownerId) { capReached = true; return false; }
      try {
        const r = await svc.consumeMetered(ownerId, FEATURE, 1);
        if (!r.allowed) { capReached = true; return false; }
        counted = !r.skipped;
        return true;
      } catch (e) {
        logger.warn('grading quota reserve failed:', e.message);
        capReached = true;
        return false;
      }
    },
    // اگر فراخوانی مدل خطای شبکه/سرویس داد، دسته را برمی‌گردانیم.
    async release() {
      if (!counted || isAdmin || !ownerId) return;
      counted = false;
      try {
        await svc.decrementUsage(ownerId, FEATURE, 1);
      } catch (e) {
        logger.warn('grading quota release failed:', e.message);
      }
    },
    get capReached() { return capReached; },
  };
}

module.exports = { createGradingGate, FEATURE };
