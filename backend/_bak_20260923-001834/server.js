// backend/server.js
const express = require('express');
const cors = require('cors');
const cookieParser = require('cookie-parser');
const logger = require('./utils/logger');
require('dotenv').config();

const { authMiddleware, adminMiddleware } = require('./middleware/auth');
function loadRouter(label, p) {
    try {
        return require(p);
    } catch (e) {
        logger.error(label + ' load failed:', e.message);
        return require('express').Router();
    }
}
const authRoutes = loadRouter('authRoutes', './routes/authRoutes');
const examRoutes = loadRouter('examRoutes', './routes/examRoutes');
const contactRoutes = loadRouter('contactRoutes', './routes/contactRoutes');
const adminRoutes = loadRouter('adminRoutes', './routes/adminRoutes');
const classRoutes = loadRouter('classRoutes', './routes/classRoutes');
let deleteClassController = { deleteClass: (req, res) => res.status(500).json({ success: false, message: 'ماژول حذف کلاس روی سرور نیست' }) };
try { deleteClassController = require('./controllers/deleteClassController'); } catch (_) {}
const classExamRoutes = loadRouter('classExamRoutes', './routes/classExamRoutes');
const ticketRoutes = loadRouter('ticketRoutes', './routes/ticketRoutes');
const gamificationRoutes = loadRouter('gamificationRoutes', './routes/gamificationRoutes');
const notificationRoutes = loadRouter('notificationRoutes', './routes/notificationRoutes');
const advisorRoutes = loadRouter('advisorRoutes', './routes/advisorRoutes');
const subscriptionRoutes = loadRouter('subscriptionRoutes', './routes/subscriptionRoutes');
const generationRoutes = loadRouter('generationRoutes', './routes/generationRoutes');
const profileRoutes = loadRouter('profileRoutes', './routes/profileRoutes');
let profileController = { getProfile: (req, res) => res.status(500).json({ success: false, message: 'پروفایل در دسترس نیست' }), updateProfile: (req, res) => res.status(500).json({ success: false, message: 'پروفایل در دسترس نیست' }), changePassword: (req, res) => res.status(500).json({ success: false, message: 'پروفایل در دسترس نیست' }) };
try { profileController = require('./controllers/profileController'); } catch (e) { logger.error('profileController load failed:', e.message); }
let adminControllerDirect = {};
try { adminControllerDirect = require('./controllers/adminController'); } catch (e) { logger.error('adminController load failed:', e.message); }
let adminAccessGuard = (req, res, next) => next();
let adminRateLimit = (req, res, next) => next();
let auditAdminAction = (req, res, next) => next();
let adminCsrfProtection = (req, res, next) => next();
try {
    ({ adminAccessGuard, adminRateLimit, auditAdminAction, adminCsrfProtection } = require('./middleware/adminSecurity'));
} catch (e) {
    logger.error('adminSecurity load failed:', e.message);
}
const {
    allowedOrigins,
    corsOptions,
    requestId,
    securityHeaders,
    noStoreForSensitive,
    sanitizeRequest,
    trafficMonitor,
    validateContentType,
    rateLimit,
    createConcurrencyLimiter,
    getClientIp,
} = require('./middleware/security');

const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);

app.use((req, res, next) => {
    const origin = req.headers.origin;
    if (origin === 'https://azmoonik.ir' || origin === 'https://www.azmoonik.ir') {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Access-Control-Allow-Methods', 'GET,POST,PUT,PATCH,DELETE,OPTIONS');
        res.setHeader(
            'Access-Control-Allow-Headers',
            req.headers['access-control-request-headers'] ||
                'Content-Type, Authorization, Cookie, X-Requested-With, Accept, Origin, X-Request-Id, X-Admin-CSRF-Token, X-Admin-Reauth-Token'
        );
        res.setHeader('Access-Control-Max-Age', '86400');
        res.setHeader('Vary', 'Origin');
    }
    if (req.method === 'OPTIONS') return res.status(204).end();
    next();
});

// ============================================
// 🛡️ Security / Stability Middleware
// ============================================
app.use(requestId);
app.use(securityHeaders);
app.use(cors(corsOptions));
app.options('*', cors(corsOptions));
app.use(noStoreForSensitive);
app.use(trafficMonitor);
app.use(validateContentType);

const rateKey = (req) => `${getClientIp(req)}:${String(req.body?.phone || '').replace(/\D/g, '').slice(0, 15)}`;
const globalLimiter = rateLimit({
    name: 'global',
    windowMs: Number(process.env.RATE_LIMIT_WINDOW_MS || 5 * 60 * 1000),
    max: Number(process.env.RATE_LIMIT_GLOBAL_MAX || 400),
    skip: (req) => req.path === '/api/health',
});
const authLimiter = rateLimit({
    name: 'auth',
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.RATE_LIMIT_AUTH_MAX || 25),
    keyGenerator: rateKey,
    message: 'تعداد تلاش‌های ورود/ثبت‌نام زیاد است. لطفاً چند دقیقه بعد دوباره تلاش کنید.'
});
const otpLimiter = rateLimit({
    name: 'otp',
    windowMs: 60 * 60 * 1000,
    max: Number(process.env.RATE_LIMIT_OTP_MAX || 6),
    keyGenerator: rateKey,
    message: 'تعداد درخواست کد تأیید زیاد است. لطفاً بعداً دوباره تلاش کنید.'
});
const verifyLimiter = rateLimit({
    name: 'verify',
    windowMs: 15 * 60 * 1000,
    max: Number(process.env.RATE_LIMIT_VERIFY_MAX || 12),
    keyGenerator: rateKey,
    message: 'تعداد تلاش برای ورود کد تأیید زیاد است. کمی بعد دوباره تلاش کنید.'
});
const writeLimiter = rateLimit({
    name: 'write',
    windowMs: 60 * 1000,
    max: Number(process.env.RATE_LIMIT_WRITE_MAX || 80),
    skip: (req) => ['GET', 'HEAD', 'OPTIONS'].includes(req.method),
});
const expensiveLimiter = rateLimit({
    name: 'expensive',
    windowMs: 60 * 1000,
    max: Number(process.env.RATE_LIMIT_EXPENSIVE_MAX || 12),
    message: 'تعداد درخواست‌های سنگین زیاد است. لطفاً کمی بعد دوباره تلاش کنید.'
});
const expensiveConcurrency = createConcurrencyLimiter({
    name: 'expensive',
    maxGlobal: Number(process.env.MAX_EXPENSIVE_CONCURRENCY || 8),
    maxPerIp: Number(process.env.MAX_EXPENSIVE_CONCURRENCY_PER_IP || 2),
    timeoutMs: Number(process.env.EXPENSIVE_REQUEST_TIMEOUT_MS || 120000),
});

app.use(globalLimiter);
app.use(writeLimiter);

// ============================================
// 📦 Body parsing
// - مقدار قبلی 50mb برای کل API خطرناک بود.
// - برای پایداری، پیش‌فرض محدود شد و قابل تنظیم با env است.
// ============================================
const jsonLimit = process.env.JSON_BODY_LIMIT || '2mb';
app.use(express.json({ limit: jsonLimit, strict: true }));
app.use(express.urlencoded({ extended: true, limit: '2mb', parameterLimit: 200 }));
app.use(cookieParser());
app.use(sanitizeRequest);

// ============================================
// 🚀 Routes
// ============================================
// DIRECT_AUTH_PROFILE_ROUTES_FINAL - must stay before app.use('/api/auth', authRoutes)
app.get('/api/auth/profile-ping', (req, res) => res.json({ success: true, source: 'DIRECT_AUTH_PROFILE_ROUTES_FINAL' }));
let authControllerDirect = {};
try { authControllerDirect = require('./controllers/authController'); } catch (e) { logger.error('authController load failed:', e.message); }
app.post('/api/auth/refresh', (req, res, next) => {
    const fn = authControllerDirect.refreshSession;
    if (typeof fn !== 'function') {
        return res.status(500).json({ success: false, message: 'تمدید نشست روی سرور در دسترس نیست' });
    }
    return fn(req, res, next);
});
app.get('/api/auth/me', authMiddleware, (req, res, next) => {
    const fn = authControllerDirect.getMe;
    if (typeof fn !== 'function') {
        return res.status(500).json({ success: false, message: 'دریافت کاربر روی سرور در دسترس نیست' });
    }
    return fn(req, res, next);
});
app.get('/api/auth/profile', authMiddleware, profileController.getProfile);
app.post('/api/auth/profile', authMiddleware, profileController.updateProfile);
app.put('/api/auth/profile', authMiddleware, profileController.updateProfile);
app.patch('/api/auth/profile', authMiddleware, profileController.updateProfile);
app.post('/api/auth/profile/password', authMiddleware, profileController.changePassword);
app.put('/api/auth/profile/password', authMiddleware, profileController.changePassword);
app.patch('/api/auth/profile/password', authMiddleware, profileController.changePassword);

// DIRECT_ADMIN_CRITICAL_ROUTES_V1
// این مسیرها علاوه بر adminRoutes ثبت می‌شوند تا در production اگر route bundle قدیمی/stale باشد،
// مسیرهای حیاتی داشبورد ادمین 404 نشوند. همچنان همه لایه‌های امنیتی ادمین اعمال می‌شوند.
const directAdminStack = [authMiddleware, adminMiddleware, adminRateLimit, adminAccessGuard, auditAdminAction];
const directAdminWriteStack = [authMiddleware, adminMiddleware, adminRateLimit, adminAccessGuard, auditAdminAction, adminCsrfProtection];
const directAdminHandler = (name) => async (req, res, next) => {
    const fn = adminControllerDirect[name];
    if (typeof fn !== 'function') {
        return res.status(500).json({
            success: false,
            message: `هندلر مدیریت «${name}» روی سرور در دسترس نیست. فایل controllers/adminController.js ناقص یا نسخه قدیمی است.`,
            code: 'ADMIN_HANDLER_MISSING'
        });
    }
    return fn(req, res, next);
};
app.get('/api/admin/system-health', ...directAdminStack, directAdminHandler('getSystemHealth'));
app.get('/api/admin/security/audit-logs', ...directAdminStack, directAdminHandler('getAdminAuditLogs'));
app.post('/api/admin/tickets/:id/reply', ...directAdminWriteStack, directAdminHandler('replyTicket'));
app.post('/api/admin/tickets/:id/answer', ...directAdminWriteStack, directAdminHandler('replyTicket'));

app.use('/api/auth/login', authLimiter);
app.use('/api/auth/register', authLimiter, otpLimiter);
app.use('/api/auth/verify', verifyLimiter);
app.use('/api/auth/resend-verification', otpLimiter);
app.use('/api/auth/forgot-password', authLimiter, otpLimiter);
app.use('/api/auth/reset-password', verifyLimiter);

// DIRECT_AUTH_PUBLIC_ROUTES_V2 — اگر authRoutes قدیمی هنوز email validation دارد، ثبت‌نام ۴۰۰ نشود
const directAuthPublic = (name) => (req, res, next) => {
    const fn = authControllerDirect[name];
    if (typeof fn !== 'function') {
        return res.status(500).json({ success: false, message: 'ماژول احراز هویت روی سرور ناقص است', code: 'AUTH_HANDLER_MISSING' });
    }
    return Promise.resolve(fn(req, res, next)).catch(next);
};
app.post('/api/auth/register', directAuthPublic('register'));
app.post('/api/auth/verify', directAuthPublic('verifyCode'));
app.post('/api/auth/resend-verification', directAuthPublic('resendVerification'));
app.post('/api/auth/login', directAuthPublic('login'));
app.post('/api/auth/forgot-password', directAuthPublic('forgotPassword'));
app.post('/api/auth/reset-password', directAuthPublic('resetPassword'));
app.post('/api/auth/select-role', authMiddleware, (req, res, next) => {
    const fn = authControllerDirect.selectRole;
    if (typeof fn !== 'function') {
        return res.status(500).json({ success: false, message: 'ماژول انتخاب نقش روی سرور نیست' });
    }
    return Promise.resolve(fn(req, res, next)).catch(next);
});

app.use('/api/generation/exam', expensiveLimiter, expensiveConcurrency);
app.use('/api/advisor/chat', expensiveLimiter, expensiveConcurrency);

app.get('/api/exams/start-ping', (req, res) => {
    res.json({ success: true, build: 'exam-start-inline-v4' });
});

app.post('/api/exams/start', authMiddleware, async (req, res) => {
    const ok = (examId) => {
        if (res.headersSent) return;
        return res.status(201).json({
            success: true,
            message: 'آزمون شروع شد',
            data: { examId: examId || null, status: examId ? 'in_progress' : 'ephemeral' },
            build: 'exam-start-inline-v4'
        });
    };
    try {
        const userId = req.user && req.user.id;
        const body = req.body || {};
        const examData = body.examData || body.exam || {};
        const questions = examData && examData.questions;
        if (!userId) {
            return res.status(401).json({ success: false, message: 'برای ادامه وارد شوید' });
        }
        if (!Array.isArray(questions) || questions.length === 0) {
            return res.status(400).json({ success: false, message: 'داده‌های آزمون ناقص است' });
        }
        let examId = null;
        try {
            const db = require('./config/db');
            let payload = '{}';
            try { payload = JSON.stringify(examData).replace(/\u0000/g, ''); } catch (_) {}
            const tries = [
                ['INSERT INTO saved_exams (user_id, exam_data, status, created_at) VALUES ($1,$2,$3,NOW()) RETURNING id', [userId, payload, 'in_progress']],
                ['INSERT INTO saved_exams (user_id, exam_data) VALUES ($1,$2) RETURNING id', [userId, payload]],
                ['INSERT INTO saved_exams (user_id) VALUES ($1) RETURNING id', [userId]],
            ];
            for (const [sql, params] of tries) {
                try {
                    const r = await db.query(sql, params);
                    if (r.rows && r.rows[0] && r.rows[0].id) {
                        examId = r.rows[0].id;
                        break;
                    }
                } catch (e) {
                    logger.warn('inline exams/start insert:', e.message);
                }
            }
        } catch (e) {
            logger.warn('inline exams/start db:', e.message);
        }
        return ok(examId);
    } catch (e) {
        logger.error('inline exams/start:', e && e.message);
        return ok(null);
    }
});
app.use('/api/class-exams', (req, res, next) => {
    if (req.method === 'POST') return expensiveLimiter(req, res, () => expensiveConcurrency(req, res, next));
    next();
});

app.use('/api/auth', authRoutes);
app.use('/api/exams', examRoutes);
app.use('/api/contact', contactRoutes);
app.use('/api/admin', adminRoutes);

// DIRECT_DELETE_CLASS_ROUTES_V5
app.get('/api/classes/delete-ping', (req, res) => {
    res.json({ success: true, deleteClass: true, build: 'class-delete-hard-v5' });
});
app.post('/api/classes/class/:id/delete', authMiddleware, deleteClassController.deleteClass);
app.delete('/api/classes/class/:id', authMiddleware, deleteClassController.deleteClass);

// DIRECT_CLASS_MY_V2 — کاملاً inline؛ به classRoutes وابسته نیست
app.get('/api/classes/my-classes-ping', (req, res) => {
    res.json({ success: true, build: 'class-my-v2' });
});
app.get('/api/classes/class/my-classes', authMiddleware, async (req, res) => {
    try {
        const userId = req.user && req.user.id;
        if (!userId) {
            return res.status(401).json({ success: false, message: 'برای ادامه وارد شوید' });
        }
        const db = require('./config/db');
        let owned = { rows: [] };
        let joined = { rows: [] };
        try {
            owned = await db.query(
                `SELECT c.*, u.name as teacher_name,
                        (SELECT COUNT(*) FROM class_members WHERE class_id = c.id AND role = 'student' AND status = 'active') as member_count
                 FROM classes c
                 JOIN users u ON c.teacher_id = u.id
                 WHERE c.teacher_id = $1 AND COALESCE(c.status, 'active') = 'active'
                 ORDER BY c.created_at DESC`,
                [userId]
            );
        } catch (e) {
            logger.warn('my-classes owned:', e.message);
            try {
                owned = await db.query(
                    `SELECT c.* FROM classes c WHERE c.teacher_id = $1 ORDER BY c.id DESC`,
                    [userId]
                );
            } catch (e2) {
                logger.warn('my-classes owned fallback:', e2.message);
            }
        }
        try {
            joined = await db.query(
                `SELECT c.*, u.name as teacher_name, cm.joined_at,
                        (SELECT COUNT(*) FROM class_members WHERE class_id = c.id AND role = 'student' AND status = 'active') as member_count
                 FROM classes c
                 JOIN class_members cm ON c.id = cm.class_id
                 JOIN users u ON c.teacher_id = u.id
                 WHERE cm.user_id = $1 AND cm.status = 'active' AND COALESCE(c.status, 'active') = 'active'
                 ORDER BY c.created_at DESC`,
                [userId]
            );
        } catch (e) {
            logger.warn('my-classes joined:', e.message);
        }
        const byId = new Map();
        for (const row of owned.rows || []) byId.set(row.id, row);
        for (const row of joined.rows || []) {
            if (!byId.has(row.id)) byId.set(row.id, row);
        }
        return res.json({
            success: true,
            data: { classes: Array.from(byId.values()) },
            build: 'class-my-v2'
        });
    } catch (e) {
        logger.error('inline my-classes:', e.message);
        return res.json({ success: true, data: { classes: [] }, build: 'class-my-v2' });
    }
});
app.get('/api/classes/class/:id/members', authMiddleware, async (req, res, next) => {
    try {
        const fn = require('./controllers/classController').getClassMembers;
        if (typeof fn === 'function') return fn(req, res, next);
    } catch (_) {}
    return res.json({ success: true, data: { members: [] } });
});
app.post('/api/classes/class/create', authMiddleware, async (req, res, next) => {
    try {
        const fn = require('./controllers/classController').createClass;
        if (typeof fn === 'function') return fn(req, res, next);
    } catch (e) {
        logger.warn('createClass load:', e.message);
    }
    return res.status(500).json({ success: false, message: 'ساخت کلاس روی سرور در دسترس نیست' });
});
app.post('/api/classes/class/join', authMiddleware, async (req, res, next) => {
    try {
        const fn = require('./controllers/classController').joinClassByCode;
        if (typeof fn === 'function') return fn(req, res, next);
    } catch (e) {
        logger.warn('joinClass load:', e.message);
    }
    return res.status(500).json({ success: false, message: 'پیوستن به کلاس روی سرور در دسترس نیست' });
});

app.use('/api/classes', classRoutes);
app.use('/api/class-exams', classExamRoutes);
app.use('/api/tickets', ticketRoutes);
app.use('/api/gamification', gamificationRoutes);
app.use('/api/notifications', notificationRoutes);
app.use('/api/advisor', advisorRoutes);
app.use('/api/subscription', subscriptionRoutes);

// DIRECT_SUBSCRIPTION_ROUTES_V1 — اگر فایل routes روی production قدیمی باشد، entitlements 404 نشود
let subscriptionControllerDirect = {};
try { subscriptionControllerDirect = require('./controllers/subscriptionController'); } catch (e) {
    logger.error('subscriptionController load failed:', e.message);
}
const subHandler = (name) => (req, res, next) => {
    const fn = subscriptionControllerDirect[name];
    if (typeof fn !== 'function') {
        return res.status(404).json({ success: false, message: 'Route not found', code: 'SUB_HANDLER_MISSING' });
    }
    return fn(req, res, next);
};
app.get('/api/subscription/entitlements', authMiddleware, subHandler('getEntitlements'));
app.get('/api/subscription/limits', authMiddleware, subHandler('getUserLimits'));
app.get('/api/subscription/my', authMiddleware, subHandler('getMySubscription'));
app.post('/api/subscription/cancel', authMiddleware, subHandler('cancelSubscription'));
app.get('/api/subscription/exam-tracking', authMiddleware, async (req, res, next) => {
    try {
        const tracking = require('./controllers/examTrackingController');
        return tracking.getExamTracking(req, res);
    } catch (e) {
        logger.warn('exam-tracking load failed:', e.message);
        if (typeof subscriptionControllerDirect.getExamTracking === 'function') {
            return subscriptionControllerDirect.getExamTracking(req, res, next);
        }
        return res.json({
            success: true,
            data: {
                personal_exams_completed: 0,
                personal_questions_answered: 0,
                class_exams_taken: 0,
                class_questions_answered: 0,
            },
        });
    }
});
app.use('/api/generation', generationRoutes);
app.use('/api/profile', profileRoutes);

// ============================================
// 💚 Health Check
// ============================================
app.get('/api/health', async (req, res) => {
    let dbOk = true;
    try {
        await require('./config/db').query('SELECT 1');
    } catch (_) {
        dbOk = false;
    }
    res.status(dbOk ? 200 : 503).json({
        status: dbOk ? 'OK' : 'DEGRADED',
        timestamp: new Date().toISOString(),
        build: 'launch-2026-08-30'
    });
});

// ============================================
// ❌ 404 Handler
// ============================================
app.use((req, res) => {
    res.status(404).json({ success: false, message: 'Route not found' });
});

// ============================================
// ⚠️ Error Handler
// ============================================
app.use((err, req, res, next) => {
    const origin = req.headers.origin;
    if (origin === 'https://azmoonik.ir' || origin === 'https://www.azmoonik.ir') {
        res.setHeader('Access-Control-Allow-Origin', origin);
        res.setHeader('Access-Control-Allow-Credentials', 'true');
        res.setHeader('Vary', 'Origin');
    }
    const status = err.status || err.statusCode || (err.type === 'entity.too.large' ? 413 : 500);
    const requestIdText = req.id ? ` requestId=${req.id}` : '';
    logger.error(`Server error:${requestIdText}`, err.message);

    if (err.message === 'CORS_NOT_ALLOWED') {
        return res.status(403).json({ success: false, message: 'Origin not allowed' });
    }
    if (status === 413) {
        return res.status(413).json({ success: false, message: 'حجم درخواست بیش از حد مجاز است' });
    }
    res.status(status >= 400 && status < 600 ? status : 500).json({
        success: false,
        message: status >= 500 ? 'خطای داخلی سرور' : (err.message || 'خطای درخواست'),
        requestId: req.id
    });
});

// ============================================
// 🗄️ اجرای مایگریشن‌های خودکار سبک
// ============================================
async function runAutoMigrations() {
    try {
        const db = require('./config/db');

        try {
            await db.query(`
                CREATE TABLE IF NOT EXISTS otp_codes (
                    id SERIAL PRIMARY KEY,
                    phone VARCHAR(20) NOT NULL,
                    purpose VARCHAR(32) NOT NULL DEFAULT 'verify',
                    code_hash VARCHAR(128) NOT NULL,
                    expires_at TIMESTAMP NOT NULL,
                    is_used BOOLEAN NOT NULL DEFAULT false,
                    used_at TIMESTAMP,
                    created_at TIMESTAMP DEFAULT NOW()
                )
            `);
            await db.query(`CREATE INDEX IF NOT EXISTS idx_otp_codes_lookup ON otp_codes(phone, purpose, is_used, created_at DESC)`);
            await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT true`);
            await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true`);
            await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS role_selected BOOLEAN DEFAULT false`);
            await db.query(`ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255)`);
            await db.query(`ALTER TABLE users ALTER COLUMN password TYPE VARCHAR(255)`);
            await db.query(`ALTER TABLE users ALTER COLUMN phone TYPE VARCHAR(20)`);
            try { await db.query(`ALTER TABLE users ALTER COLUMN email DROP NOT NULL`); } catch (_) {}
            try { await db.query(`ALTER TABLE verification_codes ALTER COLUMN code TYPE VARCHAR(128) USING code::text`); } catch (_) {}
            try { await db.query(`ALTER TABLE password_resets ALTER COLUMN code TYPE VARCHAR(128) USING code::text`); } catch (_) {}
            logger.info('Auto-migrations: auth/otp schema OK');
        } catch (e) {
            logger.warn('Auto-migrations auth/otp:', e.message);
        }

        const newColumns = [
            'class_exams_taken',
            'class_questions_answered',
            'personal_exams_completed',
            'personal_questions_answered',
        ];
        for (const col of newColumns) {
            await db.query(`ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS ${col} INTEGER NOT NULL DEFAULT 0`);
        }
        logger.info('✅ Auto-migrations: usage_counters columns OK');

        await db.query(`
            CREATE TABLE IF NOT EXISTS user_points (
                user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                total_points INTEGER NOT NULL DEFAULT 0,
                level INTEGER NOT NULL DEFAULT 1,
                experience INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS point_transactions (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                points INTEGER NOT NULL,
                reason VARCHAR(100) NOT NULL,
                reference_id INTEGER,
                reference_type VARCHAR(50),
                created_at TIMESTAMP DEFAULT NOW()
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS badges (
                id SERIAL PRIMARY KEY,
                name VARCHAR(50) NOT NULL UNIQUE,
                title VARCHAR(100) NOT NULL,
                icon VARCHAR(10) DEFAULT '🏅',
                description TEXT,
                requirement_type VARCHAR(50) NOT NULL,
                requirement_value INTEGER NOT NULL DEFAULT 1,
                subject_filter VARCHAR(50),
                category VARCHAR(50) DEFAULT 'general',
                created_at TIMESTAMP DEFAULT NOW()
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS user_badges (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
                earned_at TIMESTAMP DEFAULT NOW(),
                UNIQUE(user_id, badge_id)
            )
        `);
        try { await db.query(`CREATE INDEX IF NOT EXISTS idx_pt_user ON point_transactions(user_id)`); } catch(_) {}
        try { await db.query(`CREATE INDEX IF NOT EXISTS idx_ub_user ON user_badges(user_id)`); } catch(_) {}

        const defaultBadges = [
            ['first_exam', 'اولین آزمون', '📝', 'اولین آزمون خود را تکمیل کنید', 'exam_count', 1, 'exam'],
            ['five_exams', 'پنج آزمون', '📚', '۵ آزمون تکمیل کنید', 'exam_count', 5, 'exam'],
            ['ten_exams', 'ده آزمون', '🎓', '۱۰ آزمون تکمیل کنید', 'exam_count', 10, 'exam'],
            ['twenty_exams', 'بیست آزمون', '🏆', '۲۰ آزمون تکمیل کنید', 'exam_count', 20, 'exam'],
            ['high_score', 'نمره عالی', '⭐', 'در یک آزمون نمره بالای ۹۰ بگیرید', 'high_score', 1, 'exam'],
            ['three_high_scores', 'سه نمره عالی', '🌟', 'در ۳ آزمون نمره بالای ۹۰ بگیرید', 'high_score', 3, 'exam'],
            ['perfect_score', 'نمره کامل', '💎', 'در یک آزمون نمره ۱۰۰ بگیرید', 'perfect_score', 1, 'exam'],
            ['first_class', 'اولین کلاس', '🏫', 'اولین کلاس خود را بسازید', 'class_count', 1, 'class'],
            ['three_classes', 'سه کلاس', '👨‍🏫', '۳ کلاس بسازید', 'class_count', 3, 'class'],
        ];
        for (const b of defaultBadges) {
            await db.query(
                `INSERT INTO badges (name, title, icon, description, requirement_type, requirement_value, category)
                 VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (name) DO NOTHING`,
                b
            );
        }

        const fs = require('fs');
        const path = require('path');
        const indexSqlPath = path.join(__dirname, 'migrations', '001_launch_hardening.sql');
        if (fs.existsSync(indexSqlPath)) {
            const raw = fs.readFileSync(indexSqlPath, 'utf8');
            const statements = raw.split(';').map((s) => s.replace(/--[^\n]*/g, '').trim()).filter(Boolean);
            for (const stmt of statements) {
                try { await db.query(stmt); } catch (e) { logger.warn('launch index:', e.message); }
            }
            logger.info('✅ Auto-migrations: launch indexes OK');
        }

        logger.info('✅ Auto-migrations applied successfully');
    } catch (e) {
        logger.warn('⚠️ Auto-migration warning:', e.message);
    }
}

const PORT = process.env.PORT || 5001;
const server = app.listen(PORT, '0.0.0.0', async () => {
    if (String(process.env.NODE_ENV || '').toLowerCase() !== 'production') {
        logger.warn('NODE_ENV is not production. For launch set NODE_ENV=production so Secure cookie and HSTS stay on.');
    }
    await runAutoMigrations();
    logger.info(`\n✅ Server is running on port ${PORT}`);
    logger.info(`📍 API available at http://localhost:${PORT}/api`);
    logger.info(`🌐 CORS enabled for: ${allowedOrigins.join(', ')}\n`);
});

server.keepAliveTimeout = Number(process.env.KEEP_ALIVE_TIMEOUT_MS || 65000);
server.headersTimeout = Number(process.env.HEADERS_TIMEOUT_MS || 70000);
server.requestTimeout = Number(process.env.REQUEST_TIMEOUT_MS || 120000);

function shutdown(signal) {
    logger.info(`${signal} received, shutting down gracefully...`);
    server.close(() => {
        try { require('./config/db').pool.end(); } catch (_) {}
        process.exit(0);
    });
    setTimeout(() => process.exit(1), 10000).unref();
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
process.on('unhandledRejection', (err) => logger.error('Unhandled rejection:', err));
process.on('uncaughtException', (err) => {
    logger.error('Uncaught exception:', err);
    shutdown('uncaughtException');
});
