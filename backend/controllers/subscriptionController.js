const logger = require('../utils/logger');
// controllers/subscriptionController.js
// ============================================
// 💳 کنترلر اشتراک — نسخه بازطراحی‌شده
// تمام منطق از services/subscriptionService می‌آید.
// ============================================
const db = require('../config/db');
const Plan = require('../models/Plan');
const Subscription = require('../models/Subscription');
const svc = require('../services/subscriptionService');

let _billingColumnsEnsured = false;
const ensureBillingColumns = async () => {
  if (_billingColumnsEnsured) return;
  try {
    await db.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS user_deleted_at TIMESTAMP`);
    await db.query(`ALTER TABLE payments ADD COLUMN IF NOT EXISTS invoice_number VARCHAR(80)`);
    _billingColumnsEnsured = true;
  } catch (e) {
    _billingColumnsEnsured = true;
  }
};


// یکسان‌سازی مصرف نمایشی: اگر usage_counters برای یک قابلیت صفر مانده باشد،
// از شمارنده‌های ردیابی همان ماه استفاده می‌کنیم تا مصرف در صفحه اشتراک درست نمایش داده شود.
const normalizeUsageForDisplay = (usage = {}) => {
  const n = (v) => Number.parseInt(v ?? 0, 10) || 0;
  return {
    ...usage,
    exams_used: n(usage.exams_used),
    questions_used: n(usage.questions_used),
    advisor_used: n(usage.advisor_used),
    classes_used: n(usage.classes_used),
    class_exams_taken: n(usage.class_exams_taken),
    class_questions_answered: n(usage.class_questions_answered),
    personal_exams_completed: n(usage.personal_exams_completed),
    personal_questions_answered: n(usage.personal_questions_answered),
  };
};

const normalizeEntitlementsForDisplay = (ent = {}) => {
  const usage = normalizeUsageForDisplay(ent.usage || {});
  const features = { ...(ent.features || {}) };
  if (features.exam_generation) {
    features.exam_generation = {
      ...features.exam_generation,
      used: usage.exams_used,
      remaining: features.exam_generation.limit == null ? null : Math.max(0, features.exam_generation.limit - usage.exams_used)
    };
  }
  if (features.class_create) {
    features.class_create = {
      ...features.class_create,
      used: usage.classes_used,
      remaining: features.class_create.limit == null ? null : Math.max(0, features.class_create.limit - usage.classes_used)
    };
  }
  if (features.personal_exams_completed) features.personal_exams_completed = { ...features.personal_exams_completed, used: usage.personal_exams_completed };
  if (features.personal_questions_answered) features.personal_questions_answered = { ...features.personal_questions_answered, used: usage.personal_questions_answered };
  if (features.class_exams_taken) features.class_exams_taken = { ...features.class_exams_taken, used: usage.class_exams_taken };
  if (features.class_questions_answered) features.class_questions_answered = { ...features.class_questions_answered, used: usage.class_questions_answered };
  return { ...ent, usage, features };
};

// ============================================
// 📋 دریافت لیست پلن‌ها (عمومی — بدون نیاز به لاگین)
// ============================================
const getPlans = async (req, res) => {
  try {
    const panelType = req.query.panel;
    let plans;
    if (panelType === 'admin') {
      plans = (await Plan.getAll()).map(p => ({ ...p, price_1m: 0, price_3m: 0, price_9m: 0, admin_free: true }));
    } else if (panelType) {
      plans = await Plan.getByPanel(panelType);
    } else {
      plans = await Plan.getAll();
    }
    res.json({ success: true, data: { plans } });
  } catch (error) {
    logger.error('Get plans error:', error);
    res.status(500).json({ success: false, message: 'خطا در دریافت پلن‌ها' });
  }
};

// ============================================
// 👤 دریافت اشتراک فعلی + پلن + مصرف (از سرویس مرکزی)
// ============================================
const getMySubscription = async (req, res) => {
  try {
    const ent = await svc.getEntitlements(req.user.id, req.user.role);
    res.json({
      success: true,
      data: {
        subscription: ent.subscription || null,
        plan: ent.plan ? {
          ...ent.plan,
          max_exams_month: ent.features.exam_generation?.limit,
          max_questions_exam: ent.features.exam_questions_per_exam?.limit,
          max_file_chars: ent.features.file_upload_size?.limit,
          max_classes: ent.features.class_create?.limit,
          max_students_class: ent.features.class_students_per_class?.limit,
          max_advisor_month: ent.features.advisor_chat?.limit,
          max_advisor_chars: ent.features.advisor_message_chars?.limit,
        } : null,
        usage: normalizeUsageForDisplay(ent.usage),
        requires_subscription: Boolean(ent.requires_subscription) || !ent.plan
      }
    });
  } catch (error) {
    logger.error('Get subscription error:', error);
    res.status(500).json({ success: false, message: 'خطا در دریافت اشتراک' });
  }
};

// ============================================
// 🎫 دریافت کامل Entitlements (API جدید — قلب سیستم)
// GET /api/subscription/entitlements
// ============================================
const getEntitlements = async (req, res) => {
  try {
    const ent = await svc.getEntitlements(req.user.id, req.user.role);
    res.json({ success: true, data: normalizeEntitlementsForDisplay(ent) });
  } catch (error) {
    logger.error('Get entitlements error:', error);
    res.status(500).json({ success: false, message: 'خطا در دریافت مجوزها' });
  }
};

// ============================================
// 🛒 خرید اشتراک — ایجاد پرداخت در انتظار
// (فعال‌سازی فقط از مسیر verifyPayment انجام می‌شود)
// ============================================
const purchaseSubscription = async (req, res) => {
  try {
    const userId = req.user.id;
    const { planId, duration } = req.body;

    if (!planId || !duration) {
      return res.status(400).json({
        success: false,
        message: 'شناسه پلن و مدت زمان الزامی است'
      });
    }

    const result = await svc.purchaseRequest(userId, req.user.role, planId, duration);

    if (result.adminFree) {
      const ent = await svc.getEntitlements(userId, req.user.role);
      return res.json({
        success: true,
        message: 'اشتراک ادمین بدون پرداخت فعال شد',
        data: { payment: result.payment, subscription: result.subscription, entitlements: ent, adminFree: true }
      });
    }

    // در حالت production خرید فقط باید به صفحه پرداخت هدایت شود.
    // فعال‌سازی اشتراک صرفاً در callback/verify انجام می‌شود، نه در purchase.
    if (!result.payment_url) {
      return res.status(502).json({
        success: false,
        message: 'لینک پرداخت ایجاد نشد. تنظیمات پرداخت سرور را بررسی کنید.',
        data: { payment: result.payment || null }
      });
    }

    res.json({
      success: true,
      requiresPayment: true,
      message: 'پرداخت ایجاد شد. برای فعال‌سازی، پرداخت را تکمیل کنید.',
      payment_url: result.payment_url,
      data: {
        payment: result.payment,
        payment_url: result.payment_url,
        trackId: result.trackId || result.payment?.gateway_track_id || null
      }
    });
  } catch (error) {
    logger.error('Purchase error:', error);
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: status < 500 && error.message ? error.message : 'خطا در خرید اشتراک'
    });
  }
};

// ============================================
// ✅ تایید پرداخت (callback درگاه / تست)
// POST /api/subscription/verify  { paymentId, refId? }
// ============================================
const verifyPayment = async (req, res) => {
  try {
    const userId = req.user.id;
    const trackId = req.body?.trackId || req.query?.trackId;
    if (!trackId) {
      return res.status(405).json({
        success: false,
        message: 'تأیید پرداخت فقط از طریق درگاه انجام می‌شود. پس از پرداخت، اشتراک به‌صورت خودکار فعال می‌شود.'
      });
    }

    const owned = await db.query(
      `SELECT id FROM payments WHERE gateway = 'zibal' AND gateway_track_id = $1 AND user_id = $2 LIMIT 1`,
      [String(trackId), userId]
    );
    if (owned.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'پرداخت یافت نشد' });
    }

    const result = await svc.verifyZibalCallback({ success: '1', trackId, status: req.body?.status || '1' });
    const ent = await svc.getEntitlements(userId, req.user.role);
    res.json({
      success: true,
      message: result.success ? 'پرداخت تایید و اشتراک فعال شد' : 'پرداخت ناموفق بود',
      data: {
        payment: result.payment,
        subscription: result.subscription,
        entitlements: ent
      }
    });
  } catch (error) {
    logger.error('Verify payment error:', error);
    const status = error.status || 500;
    res.status(status).json({
      success: false,
      message: status < 500 && error.message ? error.message : 'خطا در تایید پرداخت'
    });
  }
};


// ============================================
// 🔁 کال‌بک پرداخت — بدون نیاز به لاگین
// GET /api/subscription/zibal/callback?success=1&trackId=...&status=...&orderId=...
// ============================================
const zibalCallback = async (req, res) => {
  const { success, trackId, status, orderId } = req.query;
  try {
    const result = await svc.verifyZibalCallback({ success, trackId, status, orderId });
    const qs = new URLSearchParams({
      payment: result.success ? 'success' : 'failed',
      trackId: String(trackId || ''),
      status: String(status || ''),
      message: result.success ? 'پرداخت با موفقیت تایید شد' : 'پرداخت ناموفق بود'
    });
    return res.redirect(`${process.env.FRONTEND_URL || 'https://azmoonik.ir'}/app?subscription=1&${qs.toString()}`);
  } catch (error) {
    logger.error('Zibal callback error:', error);
    const qs = new URLSearchParams({ payment: 'error', message: 'خطا در تایید پرداخت' });
    return res.redirect(`${process.env.FRONTEND_URL || 'https://azmoonik.ir'}/app?subscription=1&${qs.toString()}`);
  }
};

// ============================================
// 📊 دریافت مصرف ماهانه (سازگاری با فرانت‌اند فعلی)
// ============================================
const getUsage = async (req, res) => {
  try {
    const ent = await svc.getEntitlements(req.user.id, req.user.role);

    const f = ent.features || {};
    res.json({
      success: true,
      data: {
        usage: {
          ...normalizeUsageForDisplay(ent.usage),
          storage_used_mb: 0
        },
        limits: {
          max_exams: f.exam_generation?.limit ?? null,
          max_questions_per_exam: f.exam_questions_per_exam?.limit ?? null,
          max_total_questions: (f.exam_generation?.limit || 0) * (f.exam_questions_per_exam?.limit || 0),
          max_advisor: f.advisor_chat?.limit ?? null,
          // فضای ذخیره‌سازی سهمیهٔ پلن نیست؛ قبلاً حجم فایل (MB) را نشان می‌داد
          max_storage: null,
          max_classes: f.class_create?.limit ?? null,
          max_students_per_class: f.class_students_per_class?.limit ?? null,
          max_advisor_chars: f.advisor_message_chars?.limit ?? null
        },
        plan_name: ent.plan?.name || 'بدون اشتراک'
      }
    });
  } catch (error) {
    logger.error('Get usage error:', error);
    res.status(500).json({ success: false, message: 'خطا در دریافت مصرف' });
  }
};

// ============================================
// 📋 دریافت تاریخچه صورت‌حساب‌ها
// ============================================
const getBillingHistory = async (req, res) => {
  try {
    await ensureBillingColumns();
    const userId = req.user.id;

    const payments = await db.query(`
      SELECT p.*, pl.name as plan_name,
             COALESCE(p.invoice_number, 'AZ-' || p.id::text) AS invoice_number
      FROM payments p
      JOIN plans pl ON p.plan_id = pl.id
      WHERE p.user_id = $1 AND p.user_deleted_at IS NULL
      ORDER BY p.created_at DESC
    `, [userId]);

    const subscriptions = await Subscription.getHistory(userId);

    res.json({
      success: true,
      data: {
        payments: payments.rows,
        subscriptions
      }
    });
  } catch (error) {
    logger.error('Get billing history error:', error);
    res.status(500).json({ success: false, message: 'خطا در دریافت تاریخچه' });
  }
};


// ============================================
// 🗑️ حذف صورتحساب از دید کاربر
// DELETE /api/subscription/billing/:paymentId
// ============================================
const deleteBillingPayment = async (req, res) => {
  try {
    await ensureBillingColumns();
    const userId = req.user.id;
    const paymentId = parseInt(req.params.paymentId, 10);
    if (!paymentId) return res.status(400).json({ success: false, message: 'شناسه صورتحساب نامعتبر است' });

    const result = await db.query(
      `UPDATE payments SET user_deleted_at = NOW()
       WHERE id = $1 AND user_id = $2
       RETURNING id`,
      [paymentId, userId]
    );
    if (result.rows.length === 0) {
      // اگر صورتحساب قبلاً حذف شده یا هم‌زمان از لیست کاربر خارج شده باشد،
      // برای تجربه کاربری بهتر عملیات را idempotent در نظر می‌گیریم.
      return res.json({ success: true, message: 'صورتحساب قبلاً از لیست شما حذف شده بود' });
    }
    res.json({ success: true, message: 'صورتحساب از لیست شما حذف شد' });
  } catch (error) {
    logger.error('Delete billing payment error:', error);
    res.status(500).json({ success: false, message: 'خطا در حذف صورتحساب' });
  }
};

// ============================================
// ❌ لغو اشتراک (تراکنشی + بازگشت به رایگان)
// ============================================
const cancelSubscription = async (req, res) => {
  try {
    const result = await svc.cancelActiveSubscription(req.user.id, req.user.role);

    if (!result) {
      return res.status(404).json({
        success: false,
        message: 'اشتراک فعالی برای لغو یافت نشد'
      });
    }

    const ent = await svc.getEntitlements(req.user.id, req.user.role);

    res.json({
      success: true,
      message: 'اشتراک شما با موفقیت لغو شد',
      data: { subscription: result, entitlements: ent }
    });
  } catch (error) {
    logger.error('Cancel subscription error:', error);
    res.status(500).json({ success: false, message: 'خطا در لغو اشتراک' });
  }
};

// ============================================
// 📊 محدودیت‌های کاربر — شکل سازگار با فرانت‌اند فعلی
// (App.tsx / AdvisorPage / ConfigurationForm از این می‌خوانند)
// ============================================
const getUserLimits = async (req, res) => {
  try {
    const payload = await svc.getLegacyLimitsPayload(req.user.id, req.user.role);

    res.json({ success: true, data: payload || { plan: null, usage: {}, limits: {}, requires_subscription: true } });
  } catch (error) {
    logger.error('Get user limits error:', error);
    res.status(500).json({ success: false, message: 'خطا در دریافت محدودیت‌ها' });
  }
};

const getExamTracking = async (req, res) => {
  try {
    const tracking = require('./examTrackingController');
    return tracking.getExamTracking(req, res);
  } catch (error) {
    logger.error('Get exam tracking error:', error);
    res.json({
      success: true,
      data: {
        personal_exams_completed: 0,
        personal_questions_answered: 0,
        class_exams_taken: 0,
        class_questions_answered: 0,
      },
    });
  }
};

// ============================================
// 📤 صادر کردن ماژول
// ============================================
module.exports = {
  getPlans,
  getMySubscription,
  getEntitlements,
  purchaseSubscription,
  verifyPayment,
  zibalCallback,
  getUsage,
  getBillingHistory,
  deleteBillingPayment,
  cancelSubscription,
  getUserLimits,
  getExamTracking,
};
