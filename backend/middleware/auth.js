// middleware/auth.js
const jwt = require('jsonwebtoken');
const logger = require('../utils/logger');
const db = require('../config/db');

const getJwtSecret = () => {
    if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) return process.env.JWT_SECRET;
    if (process.env.NODE_ENV === 'production') {
        throw new Error('JWT_SECRET قوی و حداقل ۳۲ کاراکتری در سرور تنظیم نشده است');
    }
    return process.env.JWT_SECRET || 'dev_only_change_this_secret_please_32_chars';
};

const statusCache = new Map();
const STATUS_TTL_MS = 15000;

async function loadUserAuthRow(userId) {
    const cached = statusCache.get(userId);
    if (cached && (Date.now() - cached.ts) < STATUS_TTL_MS) return cached.user;
    let user = null;
    try {
        const r = await db.query(
            `SELECT id, phone, role, is_active, is_verified FROM users WHERE id = $1`,
            [userId]
        );
        user = r.rows[0] || null;
    } catch (e) {
        logger.warn('loadUserAuthRow fallback:', e.message);
        try {
            const r = await db.query(`SELECT id, phone, role FROM users WHERE id = $1`, [userId]);
            user = r.rows[0] || null;
        } catch (e2) {
            logger.warn('loadUserAuthRow minimal failed:', e2.message);
        }
    }
    statusCache.set(userId, { ts: Date.now(), user });
    if (statusCache.size > 20000) {
        const now = Date.now();
        for (const [key, value] of statusCache.entries()) {
            if (now - value.ts > STATUS_TTL_MS) statusCache.delete(key);
        }
    }
    return user;
}

function invalidateUserAuthCache(userId) {
    if (userId) statusCache.delete(userId);
}

async function refreshUserAuthState(req) {
    if (!req.user?.id) return null;
    const user = await loadUserAuthRow(req.user.id);
    if (!user) return null;
    req.user = {
        ...req.user,
        id: user.id,
        phone: user.phone || req.user.phone,
        role: user.role || req.user.role,
        is_active: user.is_active,
        is_verified: user.is_verified,
    };
    return user;
}

// =============================================
// 🔐 میدلور اصلی احراز هویت
// =============================================
const authMiddleware = async (req, res, next) => {
    let token = req.cookies?.token;

    if (!token) {
        const authHeader = req.headers.authorization;
        if (authHeader && authHeader.startsWith('Bearer ')) {
            token = authHeader.substring(7);
        }
    }

    if (!token || typeof token !== 'string' || token.length > 4096) {
        return res.status(401).json({ success: false, message: 'برای ادامه، لطفاً وارد حساب کاربری شوید' });
    }

    try {
        const decoded = jwt.verify(token, getJwtSecret(), {
            algorithms: ['HS256'],
            clockTolerance: 10,
        });
        if (!decoded?.id) {
            return res.status(401).json({ success: false, message: 'نشست کاربری نامعتبر است' });
        }
        const current = await loadUserAuthRow(decoded.id);
        const inactive = current && (current.is_active === false || current.is_active === 'f' || current.is_active === 'false' || current.is_active === 0);
        if (!current || inactive) {
            const isProduction = process.env.NODE_ENV === 'production';
            const domain = process.env.COOKIE_DOMAIN ? String(process.env.COOKIE_DOMAIN).trim() : '';
            const cookieOpts = { path: '/', httpOnly: true, secure: isProduction, sameSite: 'lax' };
            if (domain) cookieOpts.domain = domain;
            res.clearCookie('token', cookieOpts);
            return res.status(401).json({ success: false, message: 'حساب کاربری شما فعال نیست' });
        }
        req.user = {
            ...decoded,
            id: current.id,
            phone: current.phone || decoded.phone,
            role: current.role || decoded.role,
            is_active: current.is_active,
            is_verified: current.is_verified,
        };
        next();
    } catch (err) {
        logger.info('Invalid token:', err.message);
        const isProduction = process.env.NODE_ENV === 'production';
        const domain = process.env.COOKIE_DOMAIN ? String(process.env.COOKIE_DOMAIN).trim() : '';
        const cookieOpts = { path: '/', httpOnly: true, secure: isProduction, sameSite: 'lax' };
        if (domain) cookieOpts.domain = domain;
        res.clearCookie('token', cookieOpts);
        return res.status(401).json({ success: false, message: 'نشست شما منقضی شده است؛ دوباره وارد شوید' });
    }
};

// =============================================
// 🎭 میدلور بررسی نقش کاربر
// نکته امنیتی: role داخل JWT ممکن است قدیمی باشد؛ نقش و وضعیت حساب از دیتابیس refresh می‌شود.
// =============================================
const roleMiddleware = (...roles) => {
    return async (req, res, next) => {
        try {
            if (!req.user) {
                return res.status(401).json({ success: false, message: 'برای ادامه، لطفاً وارد حساب کاربری شوید' });
            }
            const current = await refreshUserAuthState(req);
            if (!current || current.is_active !== true) {
                return res.status(403).json({ success: false, message: 'حساب کاربری شما فعال نیست' });
            }
            if (req.user.role === 'admin') return next();
            if (roles.includes(req.user.role)) return next();
            return res.status(403).json({ success: false, message: 'شما مجوز دسترسی به این بخش را ندارید' });
        } catch (error) {
            logger.error('roleMiddleware error:', error.message);
            return res.status(500).json({ success: false, message: 'خطا در بررسی مجوز دسترسی' });
        }
    };
};

// =============================================
// 🛡️ میدلور مخصوص ادمین
// نکته امنیتی: admin بودن از دیتابیس بررسی می‌شود، نه صرفاً از role داخل JWT.
// =============================================
const adminMiddleware = async (req, res, next) => {
    try {
        if (!req.user) return res.status(401).json({ success: false, message: 'برای ادامه، لطفاً وارد حساب کاربری شوید' });
        const current = await refreshUserAuthState(req);
        if (!current || current.is_active !== true) {
            return res.status(403).json({ success: false, message: 'حساب کاربری شما فعال نیست' });
        }
        if (current.role !== 'admin') return res.status(403).json({ success: false, message: 'دسترسی فقط برای ادمین' });
        req.user.role = 'admin';
        next();
    } catch (error) {
        logger.error('adminMiddleware error:', error.message);
        return res.status(500).json({ success: false, message: 'خطا در بررسی دسترسی ادمین' });
    }
};

module.exports = { authMiddleware, roleMiddleware, adminMiddleware, refreshUserAuthState };
