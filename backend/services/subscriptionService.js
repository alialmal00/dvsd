const logger = require('../utils/logger');
// services/subscriptionService.js
// ============================================
// 🏛️ سرویس مرکزی اشتراک (Single Source of Truth)
// --------------------------------------------
// تمام منطق Plan / Subscription / Entitlement / Usage
// فقط و فقط از این فایل عبور می‌کند.
//
// زنجیره: User → Subscription → Plan → Entitlements
//         → Features + Limits → Usage → Enforcement
//
// 📌 سیاست تغییر اشتراک:
//   - آزمون‌های ساخته شده قبلی همیشه قابل دسترسی‌اند
//   - فقط «ساخت آزمون جدید» محدود به پلن فعلی می‌شود
//   - کلاس‌های ساخته شده قبلی همیشه قابل دسترسی‌اند
//   - مشاور آموزشی: هنگام تغییر اشتراک ریست می‌شود (سهمیه جدید)
//   - upgrade: مصرف آزمون/کلاس حفظ، مشاور ریست
//   - downgrade: مصرف آزمون/کلاس حفظ (سقف جدید اعمال)، مشاور ریست
//   - renewal: مصرف آزمون/کلاس حفظ، مشاور ریست
//   - cancel: بازگشت به رایگان، مشاور ریست
// ============================================
const db = require('../config/db');

const ZIBAL_BASE_URL = process.env.ZIBAL_BASE_URL || 'https://gateway.zibal.ir';
const ZIBAL_MERCHANT = process.env.ZIBAL_MERCHANT;
const ZIBAL_API_KEY = process.env.ZIBAL_API_KEY;
const FRONTEND_URL = (process.env.FRONTEND_URL || 'https://azmoonik.ir').replace(/\/$/, '');
const API_PUBLIC_URL = (process.env.API_PUBLIC_URL || 'https://api.azmoonik.ir/api').replace(/\/$/, '');


// ============================================
// 📦 رجیستری قابلیت‌ها (Feature Keys استاندارد)
// ============================================
const FEATURES = {
    exam_generation: {
        kind: 'metered', planColumn: 'max_exams_month', usageColumn: 'exams_used',
        label: 'ساخت آزمون', unit: 'آزمون', resetPeriod: 'monthly'
    },
    exam_questions_per_exam: {
        kind: 'cap', planColumn: 'max_questions_exam',
        label: 'تعداد سوال در هر آزمون', unit: 'سوال', resetPeriod: 'none'
    },
    file_upload_size: {
        kind: 'cap', planColumn: 'max_file_chars',
        label: 'حجم فایل منبع', unit: 'کاراکتر', resetPeriod: 'none'
    },
    class_create: {
        kind: 'metered', planColumn: 'max_classes', usageColumn: 'classes_used',
        label: 'ساخت کلاس', unit: 'کلاس', resetPeriod: 'none'
    },
    class_students_per_class: {
        kind: 'cap', planColumn: 'max_students_class',
        label: 'ظرفیت دانش‌آموز هر کلاس', unit: 'نفر', resetPeriod: 'none'
    },
    class_membership: {
        kind: 'cap', planColumn: null,
        label: 'عضویت دانش‌آموز در کلاس‌ها', unit: 'کلاس', resetPeriod: 'none'
        // سقف جدا: چند کلاس می‌تواند عضو شود — ربطی به «۲ عضو در هر کلاس» معلم ندارد
    },
    advisor_chat: {
        kind: 'metered', planColumn: 'max_advisor_month', usageColumn: 'advisor_used',
        label: 'پیام مشاور آموزشی', unit: 'پیام', resetPeriod: 'monthly',
        resetOnPlanChange: true  // 📌 ریست هنگام تغییر اشتراک (ارتقا/تنزل/تمدید)
    },
    advisor_message_chars: {
        kind: 'cap', planColumn: 'max_advisor_chars',
        label: 'طول هر پیام مشاور', unit: 'کاراکتر', resetPeriod: 'none'
    },
    ai_grading_batches: {
        kind: 'metered', planColumn: 'max_grading_batches_month', usageColumn: 'ai_grading_batches_used',
        label: 'تصحیح هوشمند پاسخ‌های باز', unit: 'دسته (تا ۱۰ پاسخ)', resetPeriod: 'monthly'
        // NULL در ستون پلن = بدون سقف (تا تعیین عدد)؛ تصحیح کلاسی به پلن معلم کلاس وصل است
    },
    pdf_export: {
        kind: 'flag', planColumn: null,
        label: 'خروجی PDF', unit: null, resetPeriod: 'none'
    },
    // 📊 شمارنده‌های ردیابی (بدون سقف — فقط برای نمایش مصرف)
    class_exams_taken: {
        kind: 'metered', planColumn: null, usageColumn: 'class_exams_taken',
        label: 'آزمون‌های کلاسی', unit: 'آزمون', resetPeriod: 'monthly',
        isTrackingOnly: true  // بدون سقف — فقط ردیابی مصرف
    },
    class_questions_answered: {
        kind: 'metered', planColumn: null, usageColumn: 'class_questions_answered',
        label: 'سوالات کلاسی', unit: 'سوال', resetPeriod: 'monthly',
        isTrackingOnly: true
    },
    personal_exams_completed: {
        kind: 'metered', planColumn: null, usageColumn: 'personal_exams_completed',
        label: 'آزمون‌های شخصی', unit: 'آزمون', resetPeriod: 'monthly',
        isTrackingOnly: true
    },
    personal_questions_answered: {
        kind: 'metered', planColumn: null, usageColumn: 'personal_questions_answered',
        label: 'سوالات شخصی', unit: 'سوال', resetPeriod: 'monthly',
        isTrackingOnly: true
    },
};

const FEATURE_KEYS = Object.keys(FEATURES);

// ============================================
// 🧰 ابزار داخلی
// ============================================

// 📌 بررسی و اضافه کردن ستون‌های جدید (کش شده — فقط یک بار اجرا میشه)
let _newColumnsEnsured = false;
async function ensureNewColumns() {
    if (_newColumnsEnsured) return;
    try {
        const newColumns = [
            'class_exams_taken',
            'class_questions_answered',
            'personal_exams_completed',
            'personal_questions_answered',
            'ai_grading_batches_used',
        ];
        for (const col of newColumns) {
            await db.query(
                `ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS ${col} INTEGER NOT NULL DEFAULT 0`
            );
        }
        _newColumnsEnsured = true;
    } catch (e) {
        logger.warn('ensureNewColumns warning:', e.message);
        _newColumnsEnsured = true; // جلوگیری از تلاش مکرر
    }
}

let _planFeaturesTable = null;
async function planFeaturesTableExists() {
    if (_planFeaturesTable !== null) return _planFeaturesTable;
    try {
        const r = await db.query(`SELECT to_regclass('public.plan_features') AS t`);
        _planFeaturesTable = !!r.rows[0].t;
    } catch (e) {
        _planFeaturesTable = false;
    }
    return _planFeaturesTable;
}

function currentPeriod() {
    const now = new Date();
    const y = now.getFullYear();
    const m = now.getMonth() + 1;
    const pad = (n) => String(n).padStart(2, '0');
    const start = `${y}-${pad(m)}-01`;
    const endM = m === 12 ? 1 : m + 1;
    const endY = m === 12 ? y + 1 : y;
    const end = `${endY}-${pad(endM)}-01`;
    return { start, end };
}

async function liveExamTracking(userId) {
    const { start, end } = currentPeriod();
    const out = {
        personal_exams_completed: 0,
        personal_questions_answered: 0,
        class_exams_taken: 0,
        class_questions_answered: 0,
        class_exams_created: 0,
        class_exams_submitted: 0,
        class_questions_created: 0,
        class_questions_submitted: 0,
    };

    const personalSelect = `SELECT COUNT(*)::int AS exams,
            COALESCE(SUM(
                GREATEST(
                    COALESCE(correct_count, 0) + COALESCE(wrong_count, 0),
                    CASE
                        WHEN exam_data IS NULL THEN 0
                        WHEN exam_data::text LIKE '{%' THEN COALESCE(jsonb_array_length((exam_data::jsonb)->'questions'), 0)
                        ELSE 0
                    END
                )
            ), 0)::int AS questions
     FROM saved_exams
     WHERE user_id = $1
       AND (
            LOWER(COALESCE(status, '')) = 'completed'
            OR (completed_at IS NOT NULL AND LOWER(COALESCE(status, 'completed')) <> 'in_progress')
       )
       AND COALESCE(completed_at, created_at) >= $2::date
       AND COALESCE(completed_at, created_at) < $3::date`;

    try {
        const personal = await db.query(
            `${personalSelect} AND COALESCE(class_id, 0) = 0`,
            [userId, start, end]
        );
        out.personal_exams_completed = toInt(personal.rows[0]?.exams);
        out.personal_questions_answered = toInt(personal.rows[0]?.questions);
    } catch (e) {
        logger.warn('liveExamTracking personal class_id:', e.message);
        try {
            const personal = await db.query(personalSelect, [userId, start, end]);
            out.personal_exams_completed = toInt(personal.rows[0]?.exams);
            out.personal_questions_answered = toInt(personal.rows[0]?.questions);
        } catch (e2) {
            logger.warn('liveExamTracking personal:', e2.message);
        }
    }

    try {
        const taken = await db.query(
            `SELECT COUNT(*)::int AS exams,
                    COALESCE(SUM(COALESCE(correct_count,0) + COALESCE(wrong_count,0)),0)::int AS questions
             FROM class_exam_submissions
             WHERE student_id = $1
               AND COALESCE(submitted_at, NOW()) >= $2::date
               AND COALESCE(submitted_at, NOW()) < $3::date`,
            [userId, start, end]
        );
        out.class_exams_submitted = toInt(taken.rows[0]?.exams);
        out.class_questions_submitted = toInt(taken.rows[0]?.questions);
    } catch (e) {
        logger.warn('liveExamTracking class taken:', e.message);
    }

    try {
        const created = await db.query(
            `SELECT COUNT(*)::int AS exams,
                    COALESCE(SUM(
                        CASE
                            WHEN exam_data IS NULL THEN 0
                            WHEN exam_data::text LIKE '{%' THEN COALESCE(jsonb_array_length((exam_data::jsonb)->'questions'), 0)
                            ELSE 0
                        END
                    ), 0)::int AS questions
             FROM class_exams
             WHERE teacher_id = $1
               AND created_at >= $2::date
               AND created_at < $3::date`,
            [userId, start, end]
        );
        out.class_exams_created = toInt(created.rows[0]?.exams);
        out.class_questions_created = toInt(created.rows[0]?.questions);
    } catch (e) {
        logger.warn('liveExamTracking class created:', e.message);
    }

    out.class_exams_taken = out.class_exams_created + out.class_exams_submitted;
    out.class_questions_answered = out.class_questions_created + out.class_questions_submitted;
    return out;
}

function toInt(v, fallback = 0) {
    const n = parseInt(v, 10);
    return Number.isFinite(n) ? n : fallback;
}

// ============================================
// 🔄 کش‌ها
// ============================================
let _lastExpireRun = 0;
const EXPIRE_INTERVAL_MS = 60 * 60 * 1000;
const _userExpireCache = new Map();
const USER_EXPIRE_MS = 5 * 60 * 1000;

const _entCache = new Map();
const ENT_CACHE_MS = 30 * 1000;

function invalidateEntitlementsCache(userId) {
    _entCache.delete(userId);
    _userExpireCache.delete(userId);
}

async function countActiveClasses(userId) {
    const r = await db.query(
        `SELECT COUNT(*)::int AS count
         FROM classes
         WHERE teacher_id = $1 AND status = 'active'`,
        [userId]
    );
    return toInt(r.rows[0]?.count);
}

async function syncClassUsage(userId) {
    const live = await countActiveClasses(userId);
    const { start, end } = currentPeriod();
    await ensureNewColumns();
    try {
        await db.query(
            `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used)
             VALUES ($1, $2, $3, 0, 0, 0, $4)
             ON CONFLICT (user_id, period_start)
             DO UPDATE SET classes_used = $4, updated_at = CURRENT_TIMESTAMP`,
            [userId, start, end, live]
        );
    } catch (_) {
        await db.query(
            `UPDATE usage_counters SET classes_used = $3, updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1 AND period_start = $2`,
            [userId, start, live]
        );
    }
    invalidateEntitlementsCache(userId);
    return live;
}


// ============================================
// 💳 ابزار پرداخت
// ============================================
let _paymentColumnsEnsured = false;
async function ensurePaymentColumns() {
    if (_paymentColumnsEnsured) return;
    const queries = [
        `CREATE TABLE IF NOT EXISTS payments (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            plan_id INTEGER NOT NULL REFERENCES plans(id),
            duration VARCHAR(10) NOT NULL,
            amount INTEGER NOT NULL DEFAULT 0,
            status VARCHAR(30) NOT NULL DEFAULT 'pending',
            description TEXT,
            ref_id VARCHAR(100),
            paid_at TIMESTAMP,
            created_at TIMESTAMP DEFAULT NOW()
        )`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway VARCHAR(50) DEFAULT 'zibal'`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS gateway_track_id VARCHAR(100)`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS order_id VARCHAR(100)`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS callback_status VARCHAR(50)`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS discount_code VARCHAR(100)`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS discount_amount INTEGER DEFAULT 0`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS original_amount INTEGER`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS verified_at TIMESTAMP`,
        `ALTER TABLE payments ADD COLUMN IF NOT EXISTS failed_reason TEXT`,
        `CREATE INDEX IF NOT EXISTS idx_payments_track_id ON payments(gateway_track_id)`,
        `CREATE INDEX IF NOT EXISTS idx_payments_user_status ON payments(user_id, status)`,
        `ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS expires_at TIMESTAMP`,
        `ALTER TABLE subscriptions ADD COLUMN IF NOT EXISTS payment_id INTEGER`
    ];
    for (const q of queries) await db.query(q);
    _paymentColumnsEnsured = true;
}

function applyDiscount(amount) {
    return { finalAmount: amount, discountAmount: 0, discountCode: null, isFullDiscount: false };
}

async function zibalRequest(path, body) {
    if (!ZIBAL_MERCHANT) {
        const err = new Error('تنظیمات درگاه پرداخت در سرور کامل نیست');
        err.status = 500;
        throw err;
    }
    const response = await fetch(`${ZIBAL_BASE_URL}${path}`, {
        method: 'POST',
        headers: {
            'Content-Type': 'application/json',
            'Accept': 'application/json',
            ...(ZIBAL_API_KEY ? { 'Authorization': `Bearer ${ZIBAL_API_KEY}` } : {})
        },
        body: JSON.stringify(body)
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const err = new Error(data.message || `خطای ارتباط با درگاه پرداخت (${response.status})`);
        err.status = 502;
        err.zibal = data;
        throw err;
    }
    return data;
}

async function createZibalPayment({ payment, user, amountToman }) {
    const amountRial = amountToman * 10;
    const orderId = `AZ-${payment.id}-${Date.now()}`;
    const callbackUrl = `${API_PUBLIC_URL}/subscription/zibal/callback`;
    const data = await zibalRequest('/v1/request', {
        merchant: ZIBAL_MERCHANT,
        amount: amountRial,
        callbackUrl,
        description: payment.description || 'خرید اشتراک آزمونیک',
        orderId,
        mobile: user?.phone || undefined,
        nationalCode: user?.national_id || undefined
    });
    if (data.result !== 100 || !data.trackId) {
        const err = new Error(data.message || `خطای ایجاد پرداخت: ${data.result}`);
        err.status = 502;
        err.zibal = data;
        throw err;
    }
    await db.query(
        `UPDATE payments SET gateway = 'zibal', gateway_track_id = $1, order_id = $2 WHERE id = $3`,
        [String(data.trackId), orderId, payment.id]
    );
    return {
        trackId: data.trackId,
        orderId,
        payment_url: `${ZIBAL_BASE_URL}/start/${data.trackId}`
    };
}

const DURATION_INTERVAL_SQL = `CASE COALESCE(duration, '1m')
    WHEN '3m' THEN INTERVAL '3 months'
    WHEN '9m' THEN INTERVAL '9 months'
    ELSE INTERVAL '1 month'
END`;

// فقط آخرین خرید معتبر است. زمان اشتراک‌های قبلی جمع نمی‌شود.
async function collapseStackedSubscriptions(userId, queryFn = null) {
    const q = queryFn || ((text, params) => db.query(text, params));
    await q(
        `UPDATE subscriptions s
         SET status = 'expired', updated_at = NOW()
         WHERE s.user_id = $1
           AND s.status = 'active'
           AND s.id <> (
                SELECT x.id FROM subscriptions x
                WHERE x.user_id = $1
                ORDER BY x.created_at DESC NULLS LAST, x.id DESC
                LIMIT 1
           )`,
        [userId]
    );
    await q(
        `UPDATE subscriptions s
         SET start_date = COALESCE(s.created_at::date, CURRENT_DATE),
             end_date = COALESCE(s.created_at::date, CURRENT_DATE) + (${DURATION_INTERVAL_SQL}),
             expires_at = (COALESCE(s.created_at::date, CURRENT_DATE) + (${DURATION_INTERVAL_SQL}))::timestamp,
             status = CASE
                WHEN COALESCE(s.created_at::date, CURRENT_DATE) + (${DURATION_INTERVAL_SQL}) < CURRENT_DATE THEN 'expired'
                ELSE 'active'
             END,
             updated_at = NOW()
         WHERE s.user_id = $1
           AND s.id = (
                SELECT x.id FROM subscriptions x
                WHERE x.user_id = $1
                ORDER BY x.created_at DESC NULLS LAST, x.id DESC
                LIMIT 1
           )`,
        [userId]
    );
}

// ============================================
// 1) expireStaleSubscriptions
// ============================================
async function expireStaleSubscriptions(userId = null) {
    const now = Date.now();
    if (!userId && (now - _lastExpireRun) < EXPIRE_INTERVAL_MS) return;
    if (!userId) _lastExpireRun = now;

    if (userId) {
        const lastRun = _userExpireCache.get(userId) || 0;
        if ((now - lastRun) < USER_EXPIRE_MS) return;
        _userExpireCache.set(userId, now);
    }

    try {
        if (userId) {
            await db.query(
                `UPDATE subscriptions SET status = 'expired', updated_at = NOW()
                 WHERE user_id = $1 AND status = 'active' AND end_date < CURRENT_DATE`,
                [userId]
            );
        } else {
            await db.query(
                `UPDATE subscriptions SET status = 'expired', updated_at = NOW()
                 WHERE status = 'active' AND end_date < CURRENT_DATE`
            );
        }
    } catch (e) {
        logger.warn('expireStaleSubscriptions:', e.message);
    }
}

// ============================================
// 2) getSubscription
// ============================================
async function getSubscription(userId) {
    await expireStaleSubscriptions(userId);
    try { await collapseStackedSubscriptions(userId); } catch (e) {
        logger.warn('collapseStackedSubscriptions:', e.message);
    }
    const r = await db.query(
        `SELECT
            s.id            AS subscription_id,
            s.user_id       AS user_id,
            s.plan_id       AS plan_id,
            s.duration      AS duration,
            s.start_date    AS start_date,
            s.end_date      AS end_date,
            s.status        AS status,
            s.created_at    AS created_at,
            p.name          AS plan_name,
            p.panel_type    AS panel_type
         FROM subscriptions s
         JOIN plans p ON p.id = s.plan_id
         WHERE s.user_id = $1 AND s.status = 'active' AND s.end_date >= CURRENT_DATE
         ORDER BY s.created_at DESC NULLS LAST, s.id DESC
         LIMIT 1`,
        [userId]
    );
    if (r.rows.length === 0) return null;
    const row = r.rows[0];
    return {
        id: row.subscription_id,
        user_id: row.user_id,
        plan_id: row.plan_id,
        plan_name: row.plan_name,
        panel_type: row.panel_type,
        duration: row.duration,
        start_date: row.start_date,
        end_date: row.end_date,
        status: row.status,
        created_at: row.created_at,
    };
}

// ============================================
// 3) getCurrentPlan
// ============================================
function isFreePlanRow(plan) {
    if (!plan) return false;
    const name = String(plan.name || '');
    return name === 'رایگان' || name.toLowerCase().includes('free') || toInt(plan.price_1m) === 0;
}

async function getFreePlanForRole(role) {
    const panel = role || 'student';
    try {
        const r = await db.query(
            `SELECT * FROM plans
             WHERE is_active = true
               AND (
                    panel_type = $1
                    OR panel_type IS NULL
               )
               AND (
                    name = 'رایگان'
                    OR name ILIKE '%رایگان%'
                    OR name ILIKE '%free%'
                    OR is_default = true
                    OR COALESCE(price_1m, 0) = 0
               )
             ORDER BY
                CASE WHEN panel_type = $1 THEN 0 ELSE 1 END,
                CASE WHEN name = 'رایگان' THEN 0 WHEN name ILIKE '%رایگان%' THEN 1 ELSE 2 END,
                COALESCE(price_1m, 0) ASC
             LIMIT 1`,
            [panel]
        );
        if (r.rows[0]) return r.rows[0];
    } catch (e) {
        logger.warn('getFreePlanForRole:', e.message);
    }
    try {
        const r = await db.query(
            `SELECT * FROM plans WHERE is_active = true AND COALESCE(price_1m, 0) = 0 ORDER BY id LIMIT 1`
        );
        return r.rows[0] || null;
    } catch (_) {
        return null;
    }
}

async function isEligibleForFreePlan(userId) {
    try {
        const r = await db.query(
            `SELECT
                COUNT(*)::int AS total,
                COUNT(*) FILTER (
                    WHERE status IN ('expired', 'cancelled')
                       OR COALESCE(end_date, CURRENT_DATE) < CURRENT_DATE
                )::int AS used_up
             FROM subscriptions
             WHERE user_id = $1`,
            [userId]
        );
        const total = toInt(r.rows[0]?.total);
        const usedUp = toInt(r.rows[0]?.used_up);
        if (usedUp > 0) return false;
        if (total === 0) return true;
        const paid = await db.query(
            `SELECT COUNT(*)::int AS count
             FROM subscriptions s
             JOIN plans p ON p.id = s.plan_id
             WHERE s.user_id = $1 AND COALESCE(p.price_1m, 0) > 0`,
            [userId]
        );
        return toInt(paid.rows[0]?.count) === 0;
    } catch (e) {
        logger.warn('isEligibleForFreePlan:', e.message);
        try {
            const r = await db.query('SELECT COUNT(*)::int AS count FROM subscriptions WHERE user_id = $1', [userId]);
            return toInt(r.rows[0]?.count) === 0;
        } catch (_) {
            return false;
        }
    }
}

async function insertFreeSubscription(userId, planId) {
    const attempts = [
        `INSERT INTO subscriptions (user_id, plan_id, duration, start_date, end_date, expires_at, status, created_at, updated_at)
         VALUES ($1, $2, '1m', CURRENT_DATE, CURRENT_DATE + INTERVAL '1 month', (CURRENT_DATE + INTERVAL '1 month')::timestamp, 'active', NOW(), NOW())
         RETURNING *`,
        `INSERT INTO subscriptions (user_id, plan_id, duration, start_date, end_date, status, created_at)
         VALUES ($1, $2, '1m', CURRENT_DATE, CURRENT_DATE + INTERVAL '1 month', 'active', NOW())
         RETURNING *`,
        `INSERT INTO subscriptions (user_id, plan_id, start_date, end_date, status)
         VALUES ($1, $2, CURRENT_DATE, CURRENT_DATE + INTERVAL '1 month', 'active')
         RETURNING *`,
    ];
    let lastErr = null;
    for (const sql of attempts) {
        try {
            const r = await db.query(sql, [userId, planId]);
            if (r.rows[0]) return r.rows[0];
        } catch (e) {
            lastErr = e;
            logger.warn('insertFreeSubscription:', e.message);
        }
    }
    if (lastErr) throw lastErr;
    return null;
}

async function getCurrentPlan(userId, role = null) {
    const subscription = await getSubscription(userId);
    if (subscription) {
        const p = await db.query('SELECT * FROM plans WHERE id = $1', [subscription.plan_id]);
        let plan = p.rows[0] || null;
        const userRole = role || (await db.query('SELECT role FROM users WHERE id = $1', [userId])).rows[0]?.role || null;
        if (plan && isFreePlanRow(plan) && userRole && ['teacher', 'university', 'student'].includes(userRole)) {
            const planPanel = String(plan.panel_type || '');
            if (planPanel && planPanel !== userRole) {
                try {
                    const switched = await switchFreePlanToRole(userId, userRole);
                    if (switched && Number(switched.plan_id) !== Number(subscription.plan_id)) {
                        const p2 = await db.query('SELECT * FROM plans WHERE id = $1', [switched.plan_id]);
                        if (p2.rows[0]) {
                            return { plan: p2.rows[0], subscription: switched, isFree: true };
                        }
                    }
                } catch (e) {
                    logger.warn('getCurrentPlan switch free panel:', e.message);
                }
            }
        }
        return { plan, subscription, isFree: isFreePlanRow(plan) };
    }

    const userRole = role || (await db.query('SELECT role FROM users WHERE id = $1', [userId])).rows[0]?.role || 'student';
    if (await isEligibleForFreePlan(userId)) {
        const granted = await ensureFreeSubscription(userId, userRole);
        const sub = granted || await getSubscription(userId);
        const freePlan = (sub && (await db.query('SELECT * FROM plans WHERE id = $1', [sub.plan_id])).rows[0])
            || await getFreePlanForRole(userRole);
        if (freePlan) {
            return { plan: freePlan, subscription: sub || null, isFree: true };
        }
    }

    return { plan: null, subscription: null, isFree: false };
}

async function ensureFreeSubscription(userId, role) {
    const existing = await getSubscription(userId);
    if (existing) return existing;
    if (!(await isEligibleForFreePlan(userId))) {
        logger.info(`Free plan skipped for user ${userId}: not eligible`);
        return null;
    }

    const freePlan = await getFreePlanForRole(role);
    if (!freePlan) {
        logger.warn(`No free plan found for role: ${role}`);
        return null;
    }

    const row = await insertFreeSubscription(userId, freePlan.id);
    if (row) logger.info(`Free plan ensured for user ${userId} (${role}) plan=${freePlan.id}`);
    invalidateEntitlementsCache(userId);
    return row;
}

async function switchFreePlanToRole(userId, role) {
    const freePlan = await getFreePlanForRole(role);
    if (!freePlan) return null;
    const current = await getSubscription(userId);
    if (!current) return ensureFreeSubscription(userId, role);
    const plan = (await db.query('SELECT * FROM plans WHERE id = $1', [current.plan_id])).rows[0];
    if (!isFreePlanRow(plan)) return current;
    if (Number(current.plan_id) === Number(freePlan.id)) return current;
    try {
        await db.query(
            `UPDATE subscriptions SET plan_id = $1, updated_at = NOW() WHERE id = $2`,
            [freePlan.id, current.id]
        );
    } catch (e) {
        try {
            await db.query(`UPDATE subscriptions SET plan_id = $1 WHERE id = $2`, [freePlan.id, current.id]);
        } catch (e2) {
            logger.warn('switchFreePlanToRole:', e2.message);
        }
    }
    invalidateEntitlementsCache(userId);
    return getSubscription(userId);
}

// ============================================
// 4) getFeatureLimits
// ============================================
async function getFeatureLimits(plan) {
    const limits = {};
    if (!plan || !plan.id) return limits;

    for (const key of FEATURE_KEYS) {
        const f = FEATURES[key];
        let limit = null;
        if (f.planColumn && plan[f.planColumn] !== undefined && plan[f.planColumn] !== null) {
            limit = f.kind === 'flag' ? null : toInt(plan[f.planColumn], null);
        }
        if (key === 'pdf_export') limit = null;
        limits[key] = {
            key, kind: f.kind, is_enabled: true, limit,
            label: f.label, unit: f.unit, reset_period: f.resetPeriod,
        };
    }

    if (await planFeaturesTableExists()) {
        try {
            const r = await db.query(
                'SELECT feature_key, is_enabled, limit_value, reset_period FROM plan_features WHERE plan_id = $1',
                [plan.id]
            );
            for (const row of r.rows) {
                if (!FEATURES[row.feature_key]) continue;
                const l = limits[row.feature_key];
                l.is_enabled = !!row.is_enabled;
                if (row.limit_value !== null && row.limit_value !== undefined) {
                    l.limit = toInt(row.limit_value, l.limit);
                }
                if (row.reset_period) l.reset_period = row.reset_period;
            }
        } catch (e) {
            logger.warn('plan_features read failed, using plans columns:', e.message);
        }
    }
    // دانش‌آموز: حداکثر ۲۰ کلاسی که می‌تواند عضو شود (نه ظرفیت عضو هر کلاس معلم).
    if (limits.class_membership) {
        limits.class_membership.limit = 20;
        limits.class_membership.is_enabled = true;
    }
    // اگر plan_features سقف را ۰ کرده ولی ستون پلن عدد دارد، ستون پلن منبع حقیقت است
    // (توضیح پلن معلم: ۱ کلاس · ۲ عضو نباید به ۰ از ۰ تبدیل شود)
    if (limits.class_create && (limits.class_create.limit == null || limits.class_create.limit === 0) && toInt(plan.max_classes, 0) > 0) {
        limits.class_create.limit = toInt(plan.max_classes);
        limits.class_create.is_enabled = true;
    }
    if (limits.class_students_per_class && (limits.class_students_per_class.limit == null || limits.class_students_per_class.limit === 0) && toInt(plan.max_students_class, 0) > 0) {
        limits.class_students_per_class.limit = toInt(plan.max_students_class);
        limits.class_students_per_class.is_enabled = true;
    }
    // پنل دانشجو: ساخت کلاس، عضویت کلاس و ظرفیت کلاس ندارد (حتی اگر ستون‌های پلن یا plan_features عدد داشته باشند).
    // این بازنویسی باید آخرین کار باشد، چون بازگشت‌های بالا آن را برمی‌گردانند.
    const panelName = String(plan.panel_type || '').trim().toLowerCase();
    if (panelName === 'university' || panelName === 'uni' || panelName.includes('دانشجو')) {
        for (const key of ['class_create', 'class_membership', 'class_students_per_class']) {
            if (limits[key]) {
                limits[key].is_enabled = false;
                limits[key].limit = 0;
            }
        }
    }
    return limits;
}

// ============================================
// 5) getUsage
// ============================================
async function getUsage(userId) {
    const { start, end } = currentPeriod();
    await ensureNewColumns();

    // مصرف پلن باید فقط از usage_counters دوره فعلی خوانده شود.
    // داده‌های تاریخی آزمون‌ها نباید سهمیه پلن جدید را مصرف‌شده نشان دهند.
    try {
        await db.query(
            `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used, class_exams_taken, class_questions_answered, personal_exams_completed, personal_questions_answered)
             VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, 0, 0)
             ON CONFLICT (user_id, period_start) DO NOTHING`,
            [userId, start, end]
        );
    } catch (_) {
        // اگر constraint موجود نبود
        await db.query(
            `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used, class_exams_taken, class_questions_answered, personal_exams_completed, personal_questions_answered)
             SELECT $1, $2, $3, 0, 0, 0, 0, 0, 0, 0, 0
             WHERE NOT EXISTS (SELECT 1 FROM usage_counters WHERE user_id = $1 AND period_start = $2)`,
            [userId, start, end]
        );
    }

    const r = await db.query(
        `SELECT * FROM usage_counters
         WHERE user_id = $1 AND period_start = $2
         ORDER BY id ASC LIMIT 1`,
        [userId, start]
    );
    const row = r.rows[0] || {};
    let live = {
        personal_exams_completed: 0,
        personal_questions_answered: 0,
        class_exams_taken: 0,
        class_questions_answered: 0,
    };
    try {
        live = await liveExamTracking(userId);
    } catch (e) {
        logger.warn('getUsage live tracking:', e.message);
    }
    return {
        id: row.id || null,
        user_id: userId,
        period_start: row.period_start || start,
        period_end: row.period_end || end,
        exams_used: toInt(row.exams_used),
        advisor_used: toInt(row.advisor_used),
        questions_used: toInt(row.questions_used),
        classes_used: toInt(row.classes_used),
        class_exams_taken: live.class_exams_taken,
        class_questions_answered: live.class_questions_answered,
        personal_exams_completed: live.personal_exams_completed,
        personal_questions_answered: live.personal_questions_answered,
    };
}

// ============================================
// 6) getEntitlements (کش ۳۰ ثانیه‌ای)
// ============================================
async function getEntitlements(userId, role = null) {
    const now = Date.now();
    const cached = _entCache.get(userId);
    if (cached && (now - cached.ts) < ENT_CACHE_MS) {
        return cached.data;
    }
    const { plan, subscription, isFree } = await getCurrentPlan(userId, role);
    const usage = await getUsage(userId);
    try {
        usage.classes_used = await countActiveClasses(userId);
    } catch (e) {
        logger.warn('live class count failed:', e.message);
    }

    if (!plan) {
        const features = {};
        for (const key of FEATURE_KEYS) {
            const meta = FEATURES[key];
            const used = meta.kind === 'metered' ? usage[meta.usageColumn] : null;
            const allowFree = !!meta.isTrackingOnly || key === 'class_membership' || key === 'pdf_export';
            features[key] = {
                key,
                kind: meta.kind,
                label: meta.label,
                unit: meta.unit,
                is_enabled: allowFree,
                limit: allowFree ? (key === 'class_membership' ? 20 : null) : 0,
                used,
                remaining: allowFree ? (key === 'class_membership' ? Math.max(0, 20 - toInt(used)) : null) : 0,
                reset_period: meta.resetPeriod,
            };
        }
        const blocked = {
            plan: null,
            subscription: null,
            usage: {
                exams_used: usage.exams_used,
                questions_used: usage.questions_used,
                advisor_used: usage.advisor_used,
                classes_used: usage.classes_used,
                class_exams_taken: usage.class_exams_taken,
                class_questions_answered: usage.class_questions_answered,
                personal_exams_completed: usage.personal_exams_completed,
                personal_questions_answered: usage.personal_questions_answered,
            },
            features,
            requires_subscription: true,
            renewal_notice: {
                show: true,
                message: 'اشتراک فعالی ندارید. برای ساخت آزمون، مشاور آموزشی و کلاس باید اشتراک تهیه کنید.'
            }
        };
        _entCache.set(userId, { ts: Date.now(), data: blocked });
        return blocked;
    }

    const featureLimits = await getFeatureLimits(plan);
    const features = {};

    for (const key of FEATURE_KEYS) {
        const f = featureLimits[key];
        const used = f.kind === 'metered' ? usage[FEATURES[key].usageColumn] : null;
        const remaining = f.kind === 'metered' && f.limit !== null
            ? Math.max(0, f.limit - used)
            : null;
        features[key] = {
            ...f,
            used,
            remaining,
        };
    }

    const result = {
        plan: {
            id: plan.id,
            name: plan.name || 'رایگان',
            panel_type: plan.panel_type,
            is_free: isFree || plan.name === 'رایگان' || toInt(plan.price_1m) === 0,
            price_1m: toInt(plan.price_1m),
            price_3m: toInt(plan.price_3m),
            price_9m: toInt(plan.price_9m),
            description: plan.description || null,
            max_exams_month: toInt(plan.max_exams_month, null),
            max_questions_exam: toInt(plan.max_questions_exam, null),
            max_file_chars: toInt(plan.max_file_chars, null),
            max_attempts_per_exam: toInt(plan.max_attempts_per_exam, null),
            max_classes: toInt(plan.max_classes, null),
            max_students_class: toInt(plan.max_students_class, null),
            max_advisor_month: toInt(plan.max_advisor_month, null),
            max_advisor_chars: toInt(plan.max_advisor_chars, null),
        },
        subscription,
        usage: {
            exams_used: usage.exams_used,
            questions_used: usage.questions_used,
            advisor_used: usage.advisor_used,
            classes_used: usage.classes_used,
            class_exams_taken: usage.class_exams_taken,
            class_questions_answered: usage.class_questions_answered,
            personal_exams_completed: usage.personal_exams_completed,
            personal_questions_answered: usage.personal_questions_answered,
        },
        features,
    };
    _entCache.set(userId, { ts: Date.now(), data: result });
    if (_entCache.size > 20000) {
        const nowTs = Date.now();
        for (const [key, value] of _entCache.entries()) {
            if (nowTs - value.ts > ENT_CACHE_MS) _entCache.delete(key);
        }
    }
    return result;
}

// ============================================
// 7) checkLimit — بررسی خالص (بدون مصرف)
// ============================================
async function checkLimit(userId, featureKey, opts = {}) {
    const { amount = 1, capValue = null, limitOwner = null } = opts;
    const f = FEATURES[featureKey];
    if (!f) return { allowed: true, reason: 'unknown_feature' };

    const ownerId = limitOwner || userId;
    const ent = await getEntitlements(ownerId);

    if (opts.isAdmin) {
        return { allowed: true, unlimited: true, feature: ent.features[featureKey] };
    }

    if (!ent.plan) {
        if (f.isTrackingOnly || featureKey === 'class_membership') {
            return { allowed: true, feature: ent.features?.[featureKey] || null };
        }
        return {
            allowed: false, reason: 'no_plan',
            message: 'برای استفاده از این بخش باید اشتراک فعال داشته باشید.',
            redirect: '/dashboard/subscription',
        };
    }

    const feature = ent.features[featureKey];
    if (!feature) {
        return { allowed: true, feature: null };
    }

    if (!feature.is_enabled) {
        return {
            allowed: false, reason: 'feature_disabled', feature,
            message: `${feature.label} در پلن «${ent.plan.name}» فعال نیست. برای استفاده، اشتراک خود را تمدید یا ارتقا دهید.`,
            redirect: '/dashboard/subscription',
        };
    }

    switch (feature.kind) {
        case 'flag':
            return { allowed: true, feature };

        case 'cap': {
            if (feature.limit === null || feature.limit === undefined) {
                return { allowed: true, feature };
            }
            if (capValue !== null && capValue > feature.limit) {
                return {
                    allowed: false, reason: 'cap_exceeded', feature,
                    limit: feature.limit, requested: capValue,
                    message: `${feature.label} در پلن «${ent.plan.name}» حداکثر ${feature.limit} ${feature.unit || ''} است.`,
                    redirect: '/dashboard/subscription',
                };
            }
            return { allowed: true, feature, limit: feature.limit };
        }

        case 'metered':
        default: {
            const used = feature.used || 0;
            if (feature.limit === null || feature.limit === undefined) {
                return { allowed: true, feature, used, remaining: null };
            }
            if (used + amount > feature.limit) {
                const remaining = Math.max(0, feature.limit - used);
                return {
                    allowed: false, reason: 'limit_exceeded', feature,
                    used, limit: feature.limit, remaining,
                    message: `سقف ${feature.limit} ${f.unit} ${f.label} در این ماه کامل شده است. تا زمانی که اشتراک خود را تمدید یا ارتقا نکنید، امکان استفاده بیشتر از این بخش را ندارید.`,
                    redirect: '/dashboard/subscription',
                };
            }
            return {
                allowed: true, feature,
                used, limit: feature.limit,
                remaining: feature.limit - used - amount,
            };
        }
    }
}

// ============================================
// 8) checkFeature — بررسی ساده فعال/غیرفعال
// ============================================
async function checkFeature(userId, featureKey) {
    const ent = await getEntitlements(userId);
    if (!ent.plan) {
        if (FEATURES[featureKey]?.isTrackingOnly || featureKey === 'class_membership' || featureKey === 'pdf_export') {
            return { allowed: true, reason: 'no_plan_free_feature' };
        }
        return { allowed: false, reason: 'no_plan' };
    }
    const f = ent.features[featureKey];
    if (!f) return { allowed: true, reason: 'unknown_feature' };
    return { allowed: f.is_enabled, feature: f };
}

// ============================================
// 9) consumeMetered — بررسی + مصرف اتمیک
// ============================================
async function consumeMetered(userId, featureKey, amount = 1) {
    const f = FEATURES[featureKey];
    if (!f || f.kind !== 'metered') {
        return { allowed: true, skipped: true };
    }
    const column = f.usageColumn;
    const { start, end } = currentPeriod();

    // 📌 مطمئن بش ستون‌های جدید وجود دارن
    await ensureNewColumns();
    const { plan } = await getCurrentPlan(userId);
    if (!plan && !f.isTrackingOnly) {
        return {
            allowed: false,
            reason: 'no_plan',
            message: 'برای استفاده از این بخش باید اشتراک فعال داشته باشید.',
            redirect: '/dashboard/subscription',
        };
    }
    const featureLimits = plan ? await getFeatureLimits(plan) : {};

    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');

        try {
            await client.query(
                `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used, class_exams_taken, class_questions_answered, personal_exams_completed, personal_questions_answered)
                 VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, 0, 0)
                 ON CONFLICT (user_id, period_start) DO NOTHING`,
                [userId, start, end]
            );
        } catch (e) {
            // 📌 اگه INSERT با ستون‌های جدید شکست خورد، بدون اونا تلاش کن
            try {
                await client.query(
                    `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used)
                     VALUES ($1, $2, $3, 0, 0, 0, 0)
                     ON CONFLICT (user_id, period_start) DO NOTHING`,
                    [userId, start, end]
                );
            } catch (e2) {
                await client.query(
                    `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used)
                     SELECT $1, $2, $3, 0, 0, 0, 0
                     WHERE NOT EXISTS (SELECT 1 FROM usage_counters WHERE user_id = $1 AND period_start = $2)`,
                    [userId, start, end]
                );
            }
        }

        const locked = await client.query(
            `SELECT id, ${column} AS used FROM usage_counters
             WHERE user_id = $1 AND period_start = $2
             ORDER BY id ASC LIMIT 1 FOR UPDATE`,
            [userId, start]
        );

        if (locked.rows.length === 0) {
            await client.query('ROLLBACK');
            // 📌 اگه رکورد پیدا نشد، برای isTrackingOnly فقط skip کن
            if (f.isTrackingOnly) {
                return { allowed: true, skipped: true, reason: 'no_usage_row' };
            }
            return { allowed: true, skipped: true };
        }

        const feat = featureLimits[featureKey];
        const used = toInt(locked.rows[0]?.used);

        if (feat && feat.is_enabled === false) {
            await client.query('ROLLBACK');
            return {
                allowed: false, reason: 'feature_disabled',
                message: `${f.label} در پلن «${plan?.name || '—'}» فعال نیست.`,
                redirect: '/dashboard/subscription',
            };
        }
        if (feat && feat.limit !== null && feat.limit !== undefined && used + amount > feat.limit) {
            await client.query('ROLLBACK');
            return {
                allowed: false, reason: 'limit_exceeded',
                used, limit: feat.limit,
                remaining: Math.max(0, feat.limit - used),
                message: `سقف ${feat.limit} ${f.unit} ${f.label} در این ماه کامل شده است. تا زمانی که اشتراک خود را تمدید یا ارتقا نکنید، امکان استفاده بیشتر از این بخش را ندارید.`,
                redirect: '/dashboard/subscription',
            };
        }

        // 📌 سعی کن UPDATE رو انجام بدی، اگه ستون وجود نداره skip کن
        try {
            const upd = await client.query(
                `UPDATE usage_counters SET ${column} = ${column} + $1, updated_at = CURRENT_TIMESTAMP
                 WHERE id = $2 RETURNING *`,
                [amount, locked.rows[0].id]
            );
            await client.query('COMMIT');
            invalidateEntitlementsCache(userId);
            return { allowed: true, used: used + amount, usage: upd.rows[0] };
        } catch (updateErr) {
            await client.query('ROLLBACK');
            // 📌 اگه UPDATE شکست خورد (مثلاً ستون وجود نداره)، برای isTrackingOnly فقط لاگ بزن
            if (f.isTrackingOnly) {
                logger.warn(`⚠️ Tracking column '${column}' not found in DB. Skipping tracking for '${featureKey}'. Run migration!`);
                return { allowed: true, skipped: true, reason: 'column_missing' };
            }
            throw updateErr;
        }
    } catch (e) {
        try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
        logger.error(`consumeMetered(${featureKey}) error:`, e.message);
        throw e;
    } finally {
        client.release();
    }
}

// ============================================
// 10) consumeExam — بررسی + مصرف اتمیک آزمون
// 📌 همچنین سقف سوال هر آزمون (cap) را بررسی می‌کند
// ============================================
async function consumeExam(userId, numQuestions = 0) {
    await ensureNewColumns();
    const { plan } = await getCurrentPlan(userId);
    if (!plan) {
        return {
            allowed: false,
            reason: 'no_plan',
            message: 'برای ساخت آزمون باید اشتراک فعال داشته باشید.',
            redirect: '/dashboard/subscription',
        };
    }
    const featureLimits = await getFeatureLimits(plan);

    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const periodR = await client.query(
            `SELECT date_trunc('month', CURRENT_DATE)::date AS start,
                    (date_trunc('month', CURRENT_DATE) + INTERVAL '1 month')::date AS end`
        );
        const start = periodR.rows[0].start;
        const end = periodR.rows[0].end;

        const insertAttempts = [
            `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used, class_exams_taken, class_questions_answered, personal_exams_completed, personal_questions_answered)
             VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, 0, 0)
             ON CONFLICT (user_id, period_start) DO NOTHING`,
            `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used)
             VALUES ($1, $2, $3, 0, 0, 0, 0)
             ON CONFLICT (user_id, period_start) DO NOTHING`,
            `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used)
             SELECT $1, $2, $3, 0, 0, 0, 0
             WHERE NOT EXISTS (SELECT 1 FROM usage_counters WHERE user_id = $1 AND period_start = $2)`,
        ];
        for (const sql of insertAttempts) {
            try {
                await client.query(sql, [userId, start, end]);
                break;
            } catch (e) {
                logger.warn('consumeExam usage insert:', e.message);
            }
        }

        let locked = await client.query(
            `SELECT id, exams_used, questions_used FROM usage_counters
             WHERE user_id = $1 AND period_start = $2
             ORDER BY id ASC LIMIT 1 FOR UPDATE`,
            [userId, start]
        );
        if (!locked.rows[0]) {
            locked = await client.query(
                `SELECT id, exams_used, questions_used FROM usage_counters
                 WHERE user_id = $1
                 ORDER BY period_start DESC NULLS LAST, id DESC
                 LIMIT 1 FOR UPDATE`,
                [userId]
            );
        }

        // 🔒 بررسی ۱: سقف تعداد آزمون ماهانه (metered)
        const examFeat = featureLimits.exam_generation;
        const examsUsed = toInt(locked.rows[0]?.exams_used);

        if (examFeat && examFeat.is_enabled === false) {
            await client.query('ROLLBACK');
            return {
                allowed: false, reason: 'feature_disabled',
                message: 'ساخت آزمون در پلن شما فعال نیست. اشتراک خود را تمدید یا ارتقا دهید.',
                redirect: '/dashboard/subscription',
            };
        }

        if (examFeat && examFeat.limit !== null && examFeat.limit !== undefined && examsUsed + 1 > examFeat.limit) {
            await client.query('ROLLBACK');
            return {
                allowed: false, reason: 'limit_exceeded', feature: 'exam_generation',
                used: examsUsed, limit: examFeat.limit,
                remaining: Math.max(0, examFeat.limit - examsUsed),
                message: `سقف ${examFeat.limit} آزمون ماهانه شما کامل شده است. تا زمانی که اشتراک خود را تمدید یا ارتقا نکنید، امکان ساخت آزمون جدید را ندارید.`,
                redirect: '/dashboard/subscription',
            };
        }

        // 🔒 بررسی ۲: سقف تعداد سوال هر آزمون (cap) — 🐛 قبلاً چک نمی‌شد!
        const questionFeat = featureLimits.exam_questions_per_exam;
        if (questionFeat && questionFeat.limit !== null && questionFeat.limit !== undefined && numQuestions > questionFeat.limit) {
            await client.query('ROLLBACK');
            return {
                allowed: false, reason: 'cap_exceeded', feature: 'exam_questions_per_exam',
                limit: questionFeat.limit, requested: numQuestions,
                message: `حداکثر ${questionFeat.limit} سوال در هر آزمون مجاز است. شما ${numQuestions} سوال درخواست کرده‌اید.`,
                redirect: '/dashboard/subscription',
            };
        }

        if (!locked.rows[0]) {
            await client.query('COMMIT');
            logger.warn('consumeExam: no usage row, allowing exam without increment');
            return { allowed: true, skipped: true, reason: 'usage_row_missing' };
        }

        const upd = await client.query(
            `UPDATE usage_counters
             SET exams_used = exams_used + 1,
                 questions_used = questions_used + $1,
                 updated_at = CURRENT_TIMESTAMP
             WHERE id = $2
             RETURNING *`,
            [numQuestions, locked.rows[0].id]
        );

        await client.query('COMMIT');
        invalidateEntitlementsCache(userId);
        return { allowed: true, usage: upd.rows[0] };
    } catch (e) {
        try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
        logger.error('consumeExam error:', e.message);
        return { allowed: true, skipped: true, reason: 'usage_error' };
    } finally {
        client.release();
    }
}

// ============================================
// 11) decrementUsage — جبران مصرف
// ============================================
async function decrementUsage(userId, featureKey, amount = 1) {
    const f = FEATURES[featureKey];
    if (!f || f.kind !== 'metered') return;
    const { start } = currentPeriod();
    await db.query(
        `UPDATE usage_counters
         SET ${f.usageColumn} = GREATEST(0, ${f.usageColumn} - $1), updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $2 AND period_start = $3`,
        [amount, userId, start]
    );
    invalidateEntitlementsCache(userId);
}

// ============================================
// 12) resetUsage — ریست مصرف (فقط برای ماه جدید)
// 📌 upgrade: مصرف فعلی حفظ می‌شود (صفر نمی‌شود)
// 📌 فقط برای ماه جدید (period_start جدید) رکورد صفر ایجاد می‌شود
// ============================================
async function resetUsage(userId) {
    const { start, end } = currentPeriod();

    // 📌 مطمئن بش ستون‌های جدید وجود دارن
    await ensureNewColumns();

    try {
        await db.query(
            `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used, class_exams_taken, class_questions_answered, personal_exams_completed, personal_questions_answered)
             VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, 0, 0)
             ON CONFLICT (user_id, period_start)
             DO UPDATE SET exams_used = 0, advisor_used = 0, questions_used = 0, classes_used = 0, class_exams_taken = 0, class_questions_answered = 0, personal_exams_completed = 0, personal_questions_answered = 0, updated_at = CURRENT_TIMESTAMP`,
            [userId, start, end]
        );
    } catch (e) {
        await db.query(
            `UPDATE usage_counters SET exams_used = 0, advisor_used = 0, questions_used = 0, classes_used = 0, class_exams_taken = 0, class_questions_answered = 0, personal_exams_completed = 0, personal_questions_answered = 0
             WHERE user_id = $1 AND period_start = $2`,
            [userId, start]
        );
    }
    invalidateEntitlementsCache(userId);
}

// ریست کامل مصرف دوره فعلی هنگام خرید/تمدید/ارتقای اشتراک
async function resetAllUsageOnSubscriptionChange(userId, client = null) {
    const query = client ? client.query.bind(client) : db.query.bind(db);
    const { start, end } = currentPeriod();
    await ensureNewColumns();
    try {
        await query(
            `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used, class_exams_taken, class_questions_answered, personal_exams_completed, personal_questions_answered)
             VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, 0, 0)
             ON CONFLICT (user_id, period_start)
             DO UPDATE SET
                exams_used = 0,
                advisor_used = 0,
                questions_used = 0,
                classes_used = 0,
                class_exams_taken = 0,
                class_questions_answered = 0,
                personal_exams_completed = 0,
                personal_questions_answered = 0,
                updated_at = CURRENT_TIMESTAMP`,
            [userId, start, end]
        );
    } catch (_) {
        await query(
            `UPDATE usage_counters SET
                exams_used = 0,
                advisor_used = 0,
                questions_used = 0,
                classes_used = 0,
                class_exams_taken = 0,
                class_questions_answered = 0,
                personal_exams_completed = 0,
                personal_questions_answered = 0,
                updated_at = CURRENT_TIMESTAMP
             WHERE user_id = $1 AND period_start = $2`,
            [userId, start]
        );
    }
    invalidateEntitlementsCache(userId);
}

// ============================================
// 12b) carryOverUsage — حفظ مصرف فعلی هنگام upgrade
// 📌 مصرف فعلی حفظ می‌شود، فقط سقف‌ها عوض می‌شوند
// ============================================
async function carryOverUsage(userId) {
    // مصرف فعلی حفظ می‌شود — فقط کش رو باطل کن تا سقف‌های جدید اعمال بشه
    invalidateEntitlementsCache(userId);
}

// ============================================
// 12c) resetFeatureUsage — ریست مصرف یک قابلیت خاص
// 📌 فقط ستون usage مربوطه صفر می‌شود
// ============================================
async function resetFeatureUsage(userId, featureKey) {
    const f = FEATURES[featureKey];
    if (!f || f.kind !== 'metered' || !f.usageColumn) return;
    const { start } = currentPeriod();
    await db.query(
        `UPDATE usage_counters SET ${f.usageColumn} = 0, updated_at = CURRENT_TIMESTAMP
         WHERE user_id = $1 AND period_start = $2`,
        [userId, start]
    );
    invalidateEntitlementsCache(userId);
}

// ============================================
// 12d) resetFeaturesOnPlanChange — ریست قابلیت‌هایی که هنگام تغییر اشتراک باید صفر شوند
// 📌 قابلیت‌هایی با resetOnPlanChange: true ریست می‌شوند
// 📌 مشاور آموزشی: ریست می‌شود (سهمیه جدید)
// 📌 آزمون و کلاس: حفظ می‌شوند (داده‌های قبلی)
// ============================================
async function resetFeaturesOnPlanChange(userId, client = null) {
    const query = client ? client.query.bind(client) : db.query.bind(db);
    const { start } = currentPeriod();
    for (const key of FEATURE_KEYS) {
        const f = FEATURES[key];
        if (f.resetOnPlanChange && f.kind === 'metered' && f.usageColumn) {
            await query(
                `UPDATE usage_counters SET ${f.usageColumn} = 0, updated_at = CURRENT_TIMESTAMP
                 WHERE user_id = $1 AND period_start = $2`,
                [userId, start]
            );
        }
    }
    invalidateEntitlementsCache(userId);
}

// ============================================
// 13) purchase / verify / cancel
// ============================================
const DURATIONS = {
    '1m': { interval: '1 month', label: '۱ ماهه', priceCol: 'price_1m' },
    '3m': { interval: '3 months', label: '۳ ماهه', priceCol: 'price_3m' },
    '9m': { interval: '9 months', label: '۹ ماهه', priceCol: 'price_9m' },
};

const PANEL_ALIASES = {
    student: ['student', 'students', 'دانش آموز', 'دانش‌آموز', 'دانشاموز', 'دانشآموز', 'شاگرد'],
    teacher: ['teacher', 'teachers', 'معلم', 'دبیر', 'استاد'],
    university: ['university', 'uni', 'دانشجو', 'studentuni'],
    admin: ['admin', 'ادمین'],
};

function foldPanel(v) {
    return String(v || '')
        .trim()
        .toLowerCase()
        .replace(/[\u200c\u200f\u202a-\u202e]/g, '')
        .replace(/\s+/g, '');
}

function panelsCompatible(planPanel, userRole) {
    const role = foldPanel(userRole);
    const panel = foldPanel(planPanel);
    if (!role || role === 'admin') return true;
    if (!panel) return true;
    if (panel === role) return true;
    const expand = (key) => [key, ...(PANEL_ALIASES[key] || [])].map(foldPanel);
    const roleSet = new Set(expand(role));
    for (const [k, aliases] of Object.entries(PANEL_ALIASES)) {
        const norms = [k, ...aliases].map(foldPanel);
        if (norms.includes(role)) norms.forEach((x) => roleSet.add(x));
    }
    if (roleSet.has(panel)) return true;
    for (const a of roleSet) {
        if (a && (panel.includes(a) || a.includes(panel))) return true;
    }
    return false;
}

async function purchaseRequest(userId, userRole, planId, duration) {
    await ensurePaymentColumns();
    const d = DURATIONS[duration];
    if (!d) {
        const err = new Error('مدت زمان اشتراک نامعتبر است');
        err.status = 400;
        throw err;
    }

    const planR = await db.query('SELECT * FROM plans WHERE id = $1 AND is_active = true', [planId]);
    const plan = planR.rows[0];
    if (!plan) {
        const err = new Error('پلن مورد نظر یافت نشد');
        err.status = 404;
        throw err;
    }

    if (plan.panel_type && userRole && plan.panel_type !== userRole && userRole !== 'admin') {
        const err = new Error(`این پلن مخصوص پنل «${plan.panel_type}» است و با نقش شما سازگار نیست`);
        err.status = 403;
        throw err;
    }

    const originalAmount = toInt(plan[d.priceCol]); // تومان
    const isAdminPurchase = userRole === 'admin';

    if (originalAmount <= 0 && !isAdminPurchase) {
        const err = new Error('پلن رایگان به صورت خودکار برای کاربران بدون اشتراک فعال می‌شود و قابل خرید نیست. برای تمدید یا ارتقا، یکی از پلن‌های غیررایگان را انتخاب کنید.');
        err.status = 400;
        throw err;
    }

    const discount = applyDiscount(originalAmount);
    const finalAmount = isAdminPurchase ? 0 : discount.finalAmount;

    const userR = await db.query('SELECT id, name, phone, national_id FROM users WHERE id = $1', [userId]);
    const user = userR.rows[0] || {};

    const payR = await db.query(
        `INSERT INTO payments (user_id, plan_id, duration, amount, status, description, created_at,
                               gateway, discount_code, discount_amount, original_amount)
         VALUES ($1, $2, $3, $4, 'pending', $5, CURRENT_TIMESTAMP,
                 'zibal', $6, $7, $8)
         RETURNING *`,
        [
            userId,
            planId,
            duration,
            finalAmount,
            `${isAdminPurchase ? 'فعال‌سازی رایگان ادمین' : 'خرید اشتراک'} ${plan.name} - ${d.label}`,
            discount.discountCode,
            isAdminPurchase ? originalAmount : discount.discountAmount,
            originalAmount
        ]
    );
    let payment = payR.rows[0];

    // ادمین برای همه پنل‌ها و پلن‌ها پرداخت نمی‌کند؛ اشتراک انتخابی مستقیم فعال می‌شود.
    if (isAdminPurchase) {
        const verified = await verifyPayment(payment.id, userId, `ADMIN-FREE-${payment.id}-${Date.now()}`, { source: 'admin' });
        return { payment: verified.payment, subscription: verified.subscription, simulated: false, adminFree: true };
    }

    const zibal = await createZibalPayment({ payment, user, amountToman: finalAmount });
    payment = { ...payment, gateway_track_id: String(zibal.trackId), order_id: zibal.orderId };
    return {
        payment,
        subscription: null,
        simulated: false,
        payment_url: zibal.payment_url,
        trackId: zibal.trackId
    };
}

// ============================================
// 14) verifyPayment — فعال‌سازی اشتراک
// 📌 آزمون‌ها و کلاس‌ها: مصرف فعلی حفظ می‌شود (صفر نمی‌شود!)
// 📌 مشاور آموزشی: ریست می‌شود (سهمیه کامل پلن جدید)
// 📌 آزمون‌های قبلی همیشه قابل دسترسی‌اند
// ============================================
async function verifyPayment(paymentId, userId, refId = null, options = {}) {
    const source = options.source;
    if (source !== 'zibal' && source !== 'admin') {
        const err = new Error('تأیید پرداخت فقط از طریق درگاه امکان‌پذیر است');
        err.status = 403;
        throw err;
    }
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');

        const payR = await client.query(
            `SELECT * FROM payments WHERE id = $1 AND user_id = $2 FOR UPDATE`,
            [paymentId, userId]
        );
        const payment = payR.rows[0];
        if (!payment) {
            await client.query('ROLLBACK');
            const err = new Error('پرداخت یافت نشد');
            err.status = 404;
            throw err;
        }

        if (payment.status === 'success') {
            await client.query('COMMIT');
            const sub = await getSubscription(userId);
            return { payment, subscription: sub, already: true };
        }
        if (payment.status !== 'pending') {
            await client.query('ROLLBACK');
            const err = new Error('این پرداخت قابل تایید نیست');
            err.status = 400;
            throw err;
        }

        const d = DURATIONS[payment.duration] || DURATIONS['1m'];

        // ۱) ثبت موفقیت پرداخت
        await client.query(
            `UPDATE payments SET status = 'success', ref_id = $2, paid_at = COALESCE(paid_at, CURRENT_TIMESTAMP), verified_at = CURRENT_TIMESTAMP WHERE id = $1`,
            [paymentId, refId]
        );

        // ۲) قفل اشتراک فعال فعلی (اگر باشد) تا همزمان دو اشتراک ساخته نشود
        await client.query(
            `SELECT id FROM subscriptions
             WHERE user_id = $1 AND status = 'active'
             FOR UPDATE`,
            [userId]
        );

        // ۳) اشتراک قبلی — تمام‌شده یا ناتمام — بسته می‌شود.
        // زمان باقی‌مانده جمع نمی‌شود؛ پلن جدید از امروز و به اندازه مدت خریداری‌شده شروع می‌شود.
        await client.query(
            `UPDATE subscriptions SET status = 'expired', updated_at = NOW()
             WHERE user_id = $1 AND status = 'active'`,
            [userId]
        );

        // ۴) فعال‌سازی اشتراک جدید: شروع = امروز، پایان = امروز + مدت پلن
        const subR = await client.query(
            `INSERT INTO subscriptions (user_id, plan_id, duration, start_date, end_date, expires_at, status, payment_id, created_at, updated_at)
             VALUES (
                $1, $2, $3,
                CURRENT_DATE,
                CURRENT_DATE + $4::interval,
                (CURRENT_DATE + $4::interval)::timestamp,
                'active', $5, NOW(), NOW()
             )
             RETURNING *`,
            [userId, payment.plan_id, payment.duration, d.interval, payment.id]
        );

        // ۴) 📌 مصرف فعلی حفظ می‌شود — فقط رکورد ماه جاری مطمئن بشه وجود داره
        // قبلاً اینجا صفر می‌کردیم (resetUsage) که باعث می‌شد upgrade هم مصرف رو صفر کنه!
        const { start, end } = currentPeriod();
        try {
            await client.query(
                `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used, class_exams_taken, class_questions_answered, personal_exams_completed, personal_questions_answered)
                 VALUES ($1, $2, $3, 0, 0, 0, 0, 0, 0, 0, 0)
                 ON CONFLICT (user_id, period_start) DO NOTHING`,
                [userId, start, end]
            );
        } catch (e) {
            // table might not have the unique constraint
            try {
                await client.query(
                    `INSERT INTO usage_counters (user_id, period_start, period_end, exams_used, advisor_used, questions_used, classes_used, class_exams_taken, class_questions_answered, personal_exams_completed, personal_questions_answered)
                     SELECT $1, $2, $3, 0, 0, 0, 0, 0, 0, 0, 0
                     WHERE NOT EXISTS (SELECT 1 FROM usage_counters WHERE user_id = $1 AND period_start = $2)`,
                    [userId, start, end]
                );
            } catch (e2) { /* ignore */ }
        }

        // ۴b) خرید/تمدید اشتراک یعنی شروع سهمیه جدید: همه مصرف دوره فعلی صفر می‌شود.
        await resetAllUsageOnSubscriptionChange(userId, client);
        await collapseStackedSubscriptions(userId, (text, params) => client.query(text, params));

        await client.query('COMMIT');
        invalidateEntitlementsCache(userId);
        logger.info(`Subscription activated: user=${userId} plan=${payment.plan_id} duration=${payment.duration} (time starts today, not stacked)`);

        return { payment: { ...payment, status: 'success', ref_id: refId }, subscription: subR.rows[0] };
    } catch (e) {
        try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
        logger.error('verifyPayment error:', e.message);
        throw e;
    } finally {
        client.release();
    }
}

// ============================================
// 15) cancel — لغو اشتراک + بازگشت به رایگان
// 📌 آزمون/کلاس: مصرف فعلی حفظ می‌شود (downgrade نیست، لغو هست)
// 📌 مشاور آموزشی: ریست می‌شود (سهمیه کامل پلن رایگان)
// ============================================
async function cancelActiveSubscription(userId, userRole) {
    const client = await db.pool.connect();
    try {
        await client.query('BEGIN');
        const r = await client.query(
            `UPDATE subscriptions SET status = 'cancelled', updated_at = NOW()
             WHERE user_id = $1 AND status = 'active'
             RETURNING *`,
            [userId]
        );
        await client.query('COMMIT');
        invalidateEntitlementsCache(userId);

        if (r.rows.length === 0) return null;

        // بعد از لغو، پلن رایگان دوباره فعال نمی‌شود؛ کاربر باید اشتراک جدید بخرد.
        try { invalidateEntitlementsCache(userId); } catch (e) { /* بی‌اثر */ }

        return r.rows[0];
    } catch (e) {
        try { await client.query('ROLLBACK'); } catch (_) { /* ignore */ }
        throw e;
    } finally {
        client.release();
    }
}


// ============================================
// 15b) verifyZibalCallback — تایید callback زیبال بدون نیاز به JWT
// ============================================
async function verifyZibalCallback({ trackId, success, status, orderId }) {
    await ensurePaymentColumns();
    if (!trackId) {
        const err = new Error('شناسه پیگیری پرداخت ارسال نشده است');
        err.status = 400;
        throw err;
    }

    const payR = await db.query(
        `SELECT * FROM payments WHERE gateway = 'zibal' AND gateway_track_id = $1 ORDER BY id DESC LIMIT 1`,
        [String(trackId)]
    );
    const payment = payR.rows[0];
    if (!payment) {
        const err = new Error('پرداخت متناظر با تراکنش یافت نشد');
        err.status = 404;
        throw err;
    }

    await db.query(
        `UPDATE payments SET callback_status = $1 WHERE id = $2`,
        [String(status || success || ''), payment.id]
    );

    if (String(success) !== '1') {
        await db.query(`UPDATE payments SET status = 'failed', failed_reason = $1 WHERE id = $2`, [`callback_failed_${status || 'unknown'}`, payment.id]);
        return { success: false, payment: { ...payment, status: 'failed' }, reason: 'callback_failed' };
    }

    const data = await zibalRequest('/v1/verify', {
        merchant: ZIBAL_MERCHANT,
        trackId: Number(trackId)
    });

    if (data.result !== 100 && data.result !== 201) {
        await db.query(`UPDATE payments SET status = 'failed', failed_reason = $1 WHERE id = $2`, [data.message || `verify_${data.result}`, payment.id]);
        return { success: false, payment: { ...payment, status: 'failed' }, zibal: data };
    }

    const expectedRial = Number(payment.amount) * 10;
    if (data.amount != null && Number(data.amount) !== expectedRial) {
        await db.query(`UPDATE payments SET status = 'failed', failed_reason = $1 WHERE id = $2`, ['amount_mismatch', payment.id]);
        return { success: false, payment: { ...payment, status: 'failed' }, reason: 'amount_mismatch', zibal: data };
    }

    const refId = data.refNumber ? String(data.refNumber) : String(trackId);
    const verified = await verifyPayment(payment.id, payment.user_id, refId, { source: 'zibal' });
    return { success: true, ...verified, zibal: data };
}

// ============================================
// 16) getLegacyLimitsPayload
// ============================================
async function getLegacyLimitsPayload(userId, userRole) {
    const ent = await getEntitlements(userId, userRole);
    if (!ent.plan) {
        return {
            plan: {
                id: null,
                name: 'بدون اشتراک',
                is_free: false,
                max_exams_month: 0,
                max_questions_exam: 0,
                max_total_questions: 0,
                max_file_chars: 0,
                max_attempts_per_exam: 0,
                max_classes: 0,
                max_students_class: 0,
                max_advisor_month: 0,
                max_advisor_chars: 0,
            },
            usage: ent.usage,
            limits: {
                exams_remaining: 0,
                questions_remaining: 0,
                advisor_remaining: 0,
                classes_remaining: 0,
            },
            features: ent.features,
            subscription: null,
            requires_subscription: true,
        };
    }

    const f = ent.features;
    const lim = (key) => f[key]?.limit ?? null;

    return {
        plan: {
            id: ent.plan.id,
            name: ent.plan.name,
            is_free: ent.plan.is_free,
            max_exams_month: lim('exam_generation'),
            max_questions_exam: lim('exam_questions_per_exam'),
            max_total_questions: (lim('exam_generation') || 0) * (lim('exam_questions_per_exam') || 0),
            max_file_chars: lim('file_upload_size'),
            max_attempts_per_exam: ent.plan?.max_attempts_per_exam ?? null,
            max_classes: lim('class_create'),
            max_students_class: lim('class_students_per_class'),
            max_advisor_month: lim('advisor_chat'),
            max_advisor_chars: lim('advisor_message_chars'),
        },
        usage: ent.usage,
        limits: {
            exams_remaining: f.exam_generation?.remaining ?? null,
            questions_remaining: null,
            advisor_remaining: f.advisor_chat?.remaining ?? null,
            classes_remaining: f.class_create?.remaining ?? null,
        },
        features: ent.features,
        subscription: ent.subscription,
    };
}

// ============================================
// 17) adminGrantSubscription — فعال‌سازی دستی اشتراک توسط ادمین
// مدت از امروز شروع می‌شود (روی end_date قبلی جمع نمی‌شود).
// پلن باید با نقش کاربر یکی باشد؛ ادمین می‌تواند هر پلنی بگیرد.
// بدون درگاه؛ پرداخت صفر با gateway=admin فقط برای سابقه ثبت می‌شود.
// ============================================
async function adminGrantSubscription(adminId, targetUserId, planId, duration) {
    await ensurePaymentColumns();
    const d = DURATIONS[duration];
    if (!d) {
        const err = new Error('مدت زمان اشتراک نامعتبر است. یکی از ۱ ماه، ۳ ماه یا ۹ ماه را انتخاب کنید.');
        err.status = 400;
        throw err;
    }

    const userId = Number(targetUserId);
    const pid = Number(planId);
    if (!userId || !pid) {
        const err = new Error('شناسه کاربر یا پلن نامعتبر است');
        err.status = 400;
        throw err;
    }

    const userR = await db.query(
        `SELECT id, role, name, phone, is_active FROM users WHERE id = $1`,
        [userId]
    );
    const user = userR.rows[0];
    if (!user) {
        const err = new Error('کاربر یافت نشد');
        err.status = 404;
        throw err;
    }

    const planR = await db.query('SELECT * FROM plans WHERE id = $1', [pid]);
    const plan = planR.rows[0];
    if (!plan) {
        const err = new Error('پلن مورد نظر یافت نشد');
        err.status = 404;
        throw err;
    }

    const userRole = String(user.role || '').trim().toLowerCase();
    if (!panelsCompatible(plan.panel_type, userRole)) {
        logger.warn(`Admin grant panel mismatch allowed: user=${userId} role=${userRole} plan=${pid} panel=${plan.panel_type}`);
    }

    const originalAmount = toInt(plan[d.priceCol]);
    const adminLabel = Number(adminId) || 0;
    const payR = await db.query(
        `INSERT INTO payments (user_id, plan_id, duration, amount, status, description, created_at,
                               gateway, discount_code, discount_amount, original_amount)
         VALUES ($1, $2, $3, 0, 'pending', $4, CURRENT_TIMESTAMP,
                 'admin', 'ADMIN_GRANT', $5, $6)
         RETURNING *`,
        [
            userId,
            pid,
            duration,
            `فعال‌سازی دستی ادمین #${adminLabel} — ${plan.name} - ${d.label}`,
            originalAmount,
            originalAmount
        ]
    );

    let verified;
    try {
        verified = await verifyPayment(
            payR.rows[0].id,
            userId,
            `ADMIN-GRANT-${adminLabel}-${Date.now()}`,
            { source: 'admin' }
        );
    } catch (e) {
        try {
            await db.query(
                `UPDATE payments SET status = 'failed', failed_reason = $2 WHERE id = $1 AND status = 'pending'`,
                [payR.rows[0].id, String(e.message || 'admin grant failed').slice(0, 400)]
            );
        } catch (_) { /* ignore */ }
        throw e;
    }
    // فاکتور صفرتومانی اعطای ادمین در صورتحساب خود کاربر دیده نشود.
    try {
        await db.query(
            `UPDATE payments SET user_deleted_at = COALESCE(user_deleted_at, NOW()) WHERE id = $1`,
            [verified.payment?.id || payR.rows[0].id]
        );
    } catch (e) {
        logger.warn('adminGrant hide invoice:', e.message);
    }
    const ent = await getEntitlements(userId, user.role);
    logger.info(`Admin grant: admin=${adminLabel} user=${userId} role=${userRole} plan=${pid} duration=${duration}`);
    return {
        payment: verified.payment,
        subscription: verified.subscription,
        entitlements: ent,
        user: { id: user.id, name: user.name, role: user.role, phone: user.phone },
        plan: { id: plan.id, name: plan.name, panel_type: plan.panel_type },
        duration,
        duration_label: d.label,
    };
}

// سقف «تلاش هر دانش‌آموز در آزمون کلاسی» بر اساس پلن معلمِ سازندهٔ آزمون
async function getAttemptCapForOwner(ownerId) {
    const id = Number(ownerId);
    if (!id) return 1;
    const ent = await getEntitlements(id);
    if (!ent.plan) return 1;
    const cap = Number(ent.plan.max_attempts_per_exam);
    return Number.isFinite(cap) && cap >= 1 ? Math.floor(cap) : 1;
}

module.exports = {
    getAttemptCapForOwner,
    FEATURES,
    FEATURE_KEYS,
    getSubscription,
    getCurrentPlan,
    getFreePlanForRole,
    getEntitlements,
    getFeatureLimits,
    getUsage,
    getRemainingUsage: getUsage,
    getLegacyLimitsPayload,
    checkFeature,
    checkLimit,
    validateSubscription: getSubscription,
    ensureFreeSubscription,
    switchFreePlanToRole,
    isEligibleForFreePlan,
    consumeMetered,
    consumeExam,
    decrementUsage,
    resetUsage,
    resetAllUsageOnSubscriptionChange,
    carryOverUsage,
    resetFeatureUsage,
    resetFeaturesOnPlanChange,
    expireStaleSubscriptions,
    invalidateEntitlementsCache,
    purchaseRequest,
    verifyPayment,
    verifyZibalCallback,
    cancelActiveSubscription,
    adminGrantSubscription,
    panelsCompatible,
    DURATIONS,
    liveExamTracking,
    getExamTrackingData: liveExamTracking,
};
