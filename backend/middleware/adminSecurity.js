// middleware/adminSecurity.js
// لایه امنیتی اختصاصی پنل مدیریت: محدودسازی IP اختیاری، rate limit اختصاصی و audit log.
const crypto = require('crypto');
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const logger = require('../utils/logger');
const { getClientIp } = require('./security');

let ensured = false;
async function ensureAdminAuditTable() {
  if (ensured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS admin_audit_logs (
      id SERIAL PRIMARY KEY,
      admin_id INTEGER REFERENCES users(id) ON DELETE SET NULL,
      action VARCHAR(120) NOT NULL,
      method VARCHAR(12) NOT NULL,
      path TEXT NOT NULL,
      target_id VARCHAR(80),
      ip_address VARCHAR(80),
      user_agent TEXT,
      status_code INTEGER,
      request_id VARCHAR(120),
      metadata JSONB DEFAULT '{}'::jsonb,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_admin_audit_created ON admin_audit_logs(created_at DESC)`);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_admin_audit_admin_created ON admin_audit_logs(admin_id, created_at DESC)`);
  ensured = true;
}

function parseList(v) {
  return String(v || '').split(',').map(x => x.trim()).filter(Boolean);
}

const adminHits = new Map();
function adminRateLimit(req, res, next) {
  const windowMs = Number(process.env.ADMIN_RATE_LIMIT_WINDOW_MS || 5 * 60 * 1000);
  const max = Number(process.env.ADMIN_RATE_LIMIT_MAX || 260);
  const key = `${getClientIp(req)}:${req.user?.id || 'anon'}`;
  const now = Date.now();
  let item = adminHits.get(key);
  if (!item || item.resetAt <= now) {
    item = { count: 0, resetAt: now + windowMs };
    adminHits.set(key, item);
  }
  item.count++;
  if (item.count > max) {
    logger.warn(`Admin rate limit exceeded: admin=${req.user?.id} ip=${getClientIp(req)} path=${req.method} ${req.originalUrl}`);
    return res.status(429).json({ success: false, message: 'تعداد درخواست‌های پنل مدیریت زیاد است. کمی بعد تلاش کنید.' });
  }
  next();
}

async function adminAccessGuard(req, res, next) {
  try {
    const allowedIps = parseList(process.env.ADMIN_ALLOWED_IPS);
    const ip = getClientIp(req);
    if (allowedIps.length > 0 && !allowedIps.includes(ip)) {
      logger.warn(`Blocked admin IP: admin=${req.user?.id} ip=${ip}`);
      return res.status(403).json({ success: false, message: 'دسترسی مدیریت از این IP مجاز نیست' });
    }

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
    await ensureAdminAuditTable();
    next();
  } catch (e) {
    logger.error('adminAccessGuard error:', e.message);
    res.status(500).json({ success: false, message: 'خطا در بررسی امنیت پنل مدیریت' });
  }
}

function csrfSecret() {
  return process.env.ADMIN_CSRF_SECRET || process.env.JWT_SECRET || 'dev_admin_csrf_secret_change_me';
}

function signCsrf(raw, adminId) {
  return crypto.createHmac('sha256', csrfSecret()).update(`${raw}:${adminId}`).digest('hex');
}

function makeCsrfToken(adminId) {
  const raw = crypto.randomBytes(32).toString('hex');
  return `${raw}.${signCsrf(raw, adminId)}`;
}

function verifyCsrfToken(token, adminId) {
  if (!token || typeof token !== 'string' || token.length > 200) return false;
  const [raw, sig] = token.split('.');
  if (!raw || !sig) return false;
  const expected = signCsrf(raw, adminId);
  try {
    return crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected));
  } catch (_) {
    return false;
  }
}

function issueAdminCsrfToken(req, res) {
  const token = makeCsrfToken(req.user.id);
  const isProduction = process.env.NODE_ENV === 'production';
  res.cookie('ADMIN_CSRF_TOKEN', token, {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'strict',
    maxAge: Number(process.env.ADMIN_CSRF_MAX_AGE_MS || 30 * 60 * 1000),
    path: '/',
  });
  return res.json({ success: true, data: { csrfToken: token } });
}

function adminCsrfProtection(req, res, next) {
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const cookieToken = req.cookies?.ADMIN_CSRF_TOKEN;
  const headerToken = req.headers['x-admin-csrf-token'];
  if (!cookieToken || !headerToken || cookieToken !== headerToken || !verifyCsrfToken(headerToken, req.user?.id)) {
    logger.warn(`Admin CSRF blocked: admin=${req.user?.id} ip=${getClientIp(req)} path=${req.method} ${req.originalUrl}`);
    return res.status(403).json({ success: false, message: 'درخواست مدیریت نامعتبر است. صفحه را بروزرسانی کنید و دوباره تلاش کنید.', code: 'ADMIN_CSRF_INVALID' });
  }
  next();
}

function reauthSecret() {
  return process.env.ADMIN_REAUTH_SECRET || process.env.JWT_SECRET || 'dev_admin_reauth_secret_change_me';
}

function signReauth(payloadB64) {
  return crypto.createHmac('sha256', reauthSecret()).update(payloadB64).digest('hex');
}

function makeAdminReauthToken(adminId) {
  const ttlMs = Number(process.env.ADMIN_REAUTH_TTL_MS || 10 * 60 * 1000);
  const now = Date.now();
  const payload = {
    adminId,
    iat: now,
    exp: now + ttlMs,
    nonce: crypto.randomBytes(16).toString('hex')
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  return { token: `${payloadB64}.${signReauth(payloadB64)}`, expiresAt: payload.exp };
}

function verifyAdminReauthToken(token, adminId) {
  if (!token || typeof token !== 'string' || token.length > 1000) return false;
  const [payloadB64, sig] = token.split('.');
  if (!payloadB64 || !sig) return false;
  const expected = signReauth(payloadB64);
  try {
    if (!crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(expected))) return false;
    const payload = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    return Number(payload.adminId) === Number(adminId) && Number(payload.exp) > Date.now();
  } catch (_) {
    return false;
  }
}

async function issueAdminReauthToken(req, res) {
  try {
    const password = String(req.body?.password || '');
    const reason = String(req.body?.reason || 'admin_sensitive_action').slice(0, 120);
    if (!password || password.length > 256) {
      return res.status(400).json({ success: false, message: 'رمز عبور ادمین الزامی است' });
    }
    const r = await db.query('SELECT id, password, role, is_active FROM users WHERE id = $1', [req.user.id]);
    const admin = r.rows[0];
    if (!admin || admin.role !== 'admin' || admin.is_active !== true) {
      return res.status(403).json({ success: false, message: 'دسترسی مدیریت معتبر نیست' });
    }
    const ok = await bcrypt.compare(password, admin.password || '');
    if (!ok) {
      logger.warn(`Admin reauth failed: admin=${req.user.id} ip=${getClientIp(req)} reason=${reason}`);
      return res.status(401).json({ success: false, message: 'رمز عبور ادمین نادرست است' });
    }
    const issued = makeAdminReauthToken(req.user.id);
    logger.warn(`Admin reauth success: admin=${req.user.id} ip=${getClientIp(req)} reason=${reason}`);
    return res.json({ success: true, data: { reauthToken: issued.token, expiresAt: issued.expiresAt } });
  } catch (e) {
    logger.error('issueAdminReauthToken error:', e.message);
    return res.status(500).json({ success: false, message: 'خطا در تأیید مجدد ادمین' });
  }
}

function requireAdminReauth(req, res, next) {
  const token = req.headers['x-admin-reauth-token'];
  if (!verifyAdminReauthToken(token, req.user?.id)) {
    logger.warn(`Admin reauth required/failed: admin=${req.user?.id} ip=${getClientIp(req)} path=${req.method} ${req.originalUrl}`);
    return res.status(403).json({ success: false, message: 'برای این عملیات حساس، تأیید مجدد ادمین لازم است.', code: 'ADMIN_REAUTH_REQUIRED' });
  }
  next();
}

function auditAdminAction(req, res, next) {
  const started = Date.now();
  res.once('finish', async () => {
    try {
      await ensureAdminAuditTable();
      const mutating = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      const importantGet =
        req.path.includes('/export') ||
        req.path.includes('/security') ||
        req.path.includes('/system') ||
        /^\/users\/(\d+)/.test(req.path);
      if (!mutating && !importantGet) return;

      await db.query(
        `INSERT INTO admin_audit_logs
         (admin_id, action, method, path, target_id, ip_address, user_agent, status_code, request_id, metadata)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10::jsonb)`,
        [
          req.user?.id || null,
          `${req.method} ${req.path}`.slice(0, 120),
          req.method,
          req.originalUrl,
          req.params?.id || req.params?.type || null,
          getClientIp(req),
          String(req.headers['user-agent'] || '').slice(0, 500),
          res.statusCode,
          req.id || null,
          JSON.stringify({ duration_ms: Date.now() - started })
        ]
      );
    } catch (e) {
      logger.warn('admin audit log failed:', e.message);
    }
  });
  next();
}

module.exports = { adminAccessGuard, adminRateLimit, auditAdminAction, ensureAdminAuditTable, issueAdminCsrfToken, adminCsrfProtection, issueAdminReauthToken, requireAdminReauth };
