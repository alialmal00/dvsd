// controllers/authController.js
const db = require('../config/db');
const bcrypt = require('bcryptjs');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const SmsService = require('../services/smsService');
const logger = require('../utils/logger');
let hashOtp, hashRefreshToken, generateRefreshToken, sanitizeAvatar;
try {
  ({ hashOtp, hashRefreshToken, generateRefreshToken, sanitizeAvatar } = require('../utils/securityTokens'));
} catch (_) {
  const cryptoFb = require('crypto');
  const sha = (v) => cryptoFb.createHash('sha256').update(String(v)).digest('hex');
  hashOtp = (phone, code) => sha(`${phone}:${code}:${process.env.OTP_PEPPER || process.env.JWT_SECRET || 'x'}`);
  hashRefreshToken = (token) => sha(token);
  generateRefreshToken = () => cryptoFb.randomBytes(48).toString('hex');
  sanitizeAvatar = (avatar) => (avatar === undefined || avatar === null || avatar === '' ? null : String(avatar));
}
let getClientIp = (req) => String(req.ip || req.socket?.remoteAddress || '').replace(/^::ffff:/, '');
try { ({ getClientIp } = require('../middleware/security')); } catch (_) {}

// =============================================
// 🔑 توابع کمکی
// =============================================
const getJwtSecret = () => {
  if (process.env.JWT_SECRET && process.env.JWT_SECRET.length >= 32) return process.env.JWT_SECRET;
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET قوی و حداقل ۳۲ کاراکتری در سرور تنظیم نشده است');
  }
  return process.env.JWT_SECRET || 'dev_only_change_this_secret_please_32_chars';
};

const generateToken = (user) => {
  return jwt.sign(
    { id: user.id, phone: user.phone, role: user.role || 'student' },
    getJwtSecret(),
    { expiresIn: '3650d' }
  );
};

const ACCESS_COOKIE_MS = 3650 * 24 * 60 * 60 * 1000;
const REFRESH_DAYS = 3650;
const REFRESH_COOKIE_MS = REFRESH_DAYS * 24 * 60 * 60 * 1000;

const cookieBase = () => {
  const isProduction = process.env.NODE_ENV === 'production';
  const domain = process.env.COOKIE_DOMAIN ? String(process.env.COOKIE_DOMAIN).trim() : '';
  const opts = {
    httpOnly: true,
    secure: isProduction,
    sameSite: 'lax',
    path: '/',
  };
  if (domain) opts.domain = domain;
  return opts;
};

const setTokenCookie = (res, token) => {
  res.cookie('token', token, { ...cookieBase(), maxAge: ACCESS_COOKIE_MS });
};

const setRefreshCookie = (res, token) => {
  res.cookie('refresh_token', token, { ...cookieBase(), maxAge: REFRESH_COOKIE_MS });
};

const clearTokenCookie = (res) => {
  const names = ['token', 'refresh_token'];
  const variants = [
    cookieBase(),
    { path: '/', httpOnly: true, secure: true, sameSite: 'lax' },
    { path: '/', httpOnly: true, secure: false, sameSite: 'lax' },
    { path: '/' },
  ];
  const domain = process.env.COOKIE_DOMAIN ? String(process.env.COOKIE_DOMAIN).trim() : '';
  if (domain) {
    variants.push({ ...cookieBase(), domain });
    const dotted = domain.startsWith('.') ? domain : `.${domain.replace(/^\./, '')}`;
    variants.push({ path: '/', httpOnly: true, secure: true, sameSite: 'lax', domain: dotted });
  }
  for (const name of names) {
    for (const opts of variants) {
      try { res.clearCookie(name, opts); } catch (_) {}
    }
  }
};

let _sessionsEnsured = false;
const ensureSessionsTable = async () => {
  if (_sessionsEnsured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS sessions (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      token VARCHAR(128) NOT NULL,
      ip_address VARCHAR(80),
      user_agent TEXT,
      expires_at TIMESTAMP NOT NULL,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS idx_sessions_token_unique ON sessions(token)`);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)`);
  _sessionsEnsured = true;
};

const issueRefreshToken = async (req, res, userId) => {
  await ensureSessionsTable();
  const raw = generateRefreshToken();
  const hashed = hashRefreshToken(raw);
  await db.query(
    `INSERT INTO sessions (user_id, token, ip_address, user_agent, expires_at)
     VALUES ($1, $2, $3, $4, NOW() + ($5 * INTERVAL '1 day'))`,
    [userId, hashed, getClientIp(req), String(req.headers['user-agent'] || '').slice(0, 400), REFRESH_DAYS]
  );
  setRefreshCookie(res, raw);
};

const revokeRefreshToken = async (rawToken) => {
  if (!rawToken) return;
  await ensureSessionsTable();
  await db.query('DELETE FROM sessions WHERE token = $1', [hashRefreshToken(rawToken)]);
};

const generateCode = () => {
  const n = crypto.randomInt ? crypto.randomInt(100000, 1000000) : Math.floor(100000 + Math.random() * 900000);
  return String(n);
};

const CODE_EXPIRY_MINUTES = 15;
let _otpTablesEnsured = false;
const ensureOtpTables = async () => {
  // جدول otp_codes مستقل از ستون کوتاه code در جداول قدیمی است (SHA256 = ۶۴ کاراکتر).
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
    _otpTablesEnsured = true;
  } catch (e) {
    logger.warn('ensureOtpTables otp_codes:', e.message);
  }
  const stmts = [
    `CREATE TABLE IF NOT EXISTS verification_codes (
      id SERIAL PRIMARY KEY,
      phone VARCHAR(20) NOT NULL,
      code VARCHAR(128) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      is_used BOOLEAN NOT NULL DEFAULT false,
      used_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE verification_codes ADD COLUMN IF NOT EXISTS is_used BOOLEAN DEFAULT false`,
    `ALTER TABLE verification_codes ADD COLUMN IF NOT EXISTS used_at TIMESTAMP`,
    `ALTER TABLE verification_codes ALTER COLUMN code TYPE VARCHAR(128) USING code::text`,
    `CREATE TABLE IF NOT EXISTS password_resets (
      id SERIAL PRIMARY KEY,
      phone VARCHAR(20) NOT NULL,
      code VARCHAR(128) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      is_used BOOLEAN NOT NULL DEFAULT false,
      used_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )`,
    `ALTER TABLE password_resets ADD COLUMN IF NOT EXISTS is_used BOOLEAN DEFAULT false`,
    `ALTER TABLE password_resets ADD COLUMN IF NOT EXISTS used_at TIMESTAMP`,
    `ALTER TABLE password_resets ALTER COLUMN code TYPE VARCHAR(128) USING code::text`,
  ];
  for (const q of stmts) {
    try { await db.query(q); } catch (e) { logger.warn('ensureOtpTables:', e.message); }
  }
};

const LOGIN_FAIL_WINDOW_MS = 15 * 60 * 1000;
const LOGIN_FAIL_MAX = 8;
const loginFails = new Map();
const loginFailCount = (phone) => {
  const e = loginFails.get(phone);
  if (!e || e.resetAt <= Date.now()) return 0;
  return e.count;
};
const hitLoginFail = (phone) => {
  const now = Date.now();
  let e = loginFails.get(phone);
  if (!e || e.resetAt <= now) e = { count: 0, resetAt: now + LOGIN_FAIL_WINDOW_MS };
  e.count += 1;
  loginFails.set(phone, e);
  if (loginFails.size > 20000) {
    for (const [key, value] of loginFails.entries()) {
      if (value.resetAt <= now) loginFails.delete(key);
    }
  }
  return e.count;
};
const clearLoginFail = (phone) => loginFails.delete(phone);


// =============================================
// 👤 ستون‌های تکمیلی پروفایل (auto-migration سبک)
// =============================================
let _userAuthColumnsEnsured = false;
const ensureUserAuthColumns = async () => {
  if (_userAuthColumnsEnsured) return;
  const stmts = [
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS role_selected BOOLEAN DEFAULT false`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT true`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW()`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMP`,
    `ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255)`,
    `ALTER TABLE users ALTER COLUMN password TYPE VARCHAR(255)`,
    `ALTER TABLE users ALTER COLUMN phone TYPE VARCHAR(20)`,
    `ALTER TABLE users ALTER COLUMN email DROP NOT NULL`,
  ];
  for (const q of stmts) {
    try { await db.query(q); } catch (e) { logger.warn('ensureUserAuthColumns:', e.message); }
  }
  _userAuthColumnsEnsured = true;
};

let _userColsCache = null;
const getUserColumns = async () => {
  if (_userColsCache) return _userColsCache;
  const r = await db.query(
    `SELECT column_name, is_nullable, data_type, column_default
     FROM information_schema.columns
     WHERE table_schema = 'public' AND table_name = 'users'`
  );
  _userColsCache = r.rows || [];
  return _userColsCache;
};

const insertUserAdaptive = async ({ name, phone, passwordHash }) => {
  const cols = await getUserColumns();
  const byName = {};
  for (const c of cols) byName[c.column_name] = c;
  const has = (n) => Boolean(byName[n]);
  const fieldList = [];
  const valueSql = [];
  const values = [];
  const pushVal = (field, val) => {
    if (!has(field)) return;
    fieldList.push(field);
    values.push(val);
    valueSql.push(`$${values.length}`);
  };
  const pushNow = (field) => {
    if (!has(field)) return;
    fieldList.push(field);
    valueSql.push('NOW()');
  };
  pushVal('name', name);
  pushVal('phone', phone);
  pushVal('password', passwordHash);
  pushVal('role', 'student');
  pushVal('role_selected', false);
  pushVal('is_active', true);
  pushVal('is_verified', false);
  if (has('email') && byName.email.is_nullable === 'NO' && !byName.email.column_default) {
    pushVal('email', `${phone}@noreply.azmoonik.ir`);
  }
  pushNow('created_at');
  pushNow('updated_at');
  for (const c of cols) {
    if (c.is_nullable !== 'NO' || c.column_default) continue;
    if (c.column_name === 'id' || fieldList.includes(c.column_name)) continue;
    if ((c.data_type || '').includes('timestamp') || c.data_type === 'date') {
      fieldList.push(c.column_name);
      valueSql.push('NOW()');
      continue;
    }
    if ((c.data_type || '').includes('int') || (c.data_type || '').includes('numeric')) pushVal(c.column_name, 0);
    else if ((c.data_type || '').includes('bool')) pushVal(c.column_name, false);
    else pushVal(c.column_name, '');
  }
  const sql = `INSERT INTO users (${fieldList.join(',')}) VALUES (${valueSql.join(',')}) RETURNING *`;
  try {
    const r = await db.query(sql, values);
    return r.rows[0];
  } catch (e) {
    if (e.code === '23505') {
      const existing = await db.query('SELECT * FROM users WHERE phone = $1 LIMIT 1', [phone]);
      if (existing.rows[0]) return existing.rows[0];
    }
    logger.warn('insertUserAdaptive failed:', e.code, e.message);
    throw e;
  }
};

const saveOtp = async (phone, purpose, hashed, plainCode) => {
  await ensureOtpTables();
  const expirySql = `NOW() + INTERVAL '${CODE_EXPIRY_MINUTES} minutes'`;
  try {
    await db.query(
      `INSERT INTO otp_codes (phone, purpose, code_hash, expires_at, is_used, created_at)
       VALUES ($1, $2, $3, ${expirySql}, false, NOW())`,
      [phone, purpose, hashed]
    );
    return true;
  } catch (e) {
    logger.warn('otp_codes insert failed:', e.message);
  }
  const legacyTable = purpose === 'reset' ? 'password_resets' : 'verification_codes';
  const tryLegacy = async (codeValue) => {
    try {
      await db.query(
        `INSERT INTO ${legacyTable} (phone, code, expires_at, is_used, created_at)
         VALUES ($1, $2, ${expirySql}, false, NOW())`,
        [phone, codeValue]
      );
      return true;
    } catch (e) {
      logger.warn(`legacy ${legacyTable} insert:`, e.message);
      return false;
    }
  };
  if (await tryLegacy(hashed)) return true;
  try {
    await db.query(`ALTER TABLE ${legacyTable} ALTER COLUMN code TYPE VARCHAR(128) USING code::text`);
    await db.query(`ALTER TABLE ${legacyTable} ADD COLUMN IF NOT EXISTS is_used BOOLEAN DEFAULT false`);
  } catch (_) {}
  if (await tryLegacy(hashed)) return true;
  try {
    await db.query(
      `INSERT INTO ${legacyTable} (phone, code, expires_at)
       VALUES ($1, $2, ${expirySql})`,
      [phone, String(plainCode)]
    );
    return true;
  } catch (e) {
    logger.error('all otp insert paths failed:', e.message);
    throw e;
  }
};

const insertHashedCode = async (table, phone, hashed, plainCode) => {
  const purpose = table === 'password_resets' ? 'reset' : 'verify';
  return saveOtp(phone, purpose, hashed, plainCode);
};

const consumeOtp = async (phone, purpose, hashed, plainCode) => {
  await ensureOtpTables();
  try {
    const r = await db.query(
      `SELECT * FROM otp_codes
       WHERE phone = $1 AND purpose = $2 AND is_used = false AND expires_at > NOW()
         AND code_hash = $3
       ORDER BY created_at DESC LIMIT 1`,
      [phone, purpose, hashed]
    );
    if (r.rows[0]) {
      await db.query('UPDATE otp_codes SET is_used = true, used_at = NOW() WHERE id = $1', [r.rows[0].id]);
      return r.rows[0];
    }
  } catch (e) {
    logger.warn('consumeOtp otp_codes:', e.message);
  }
  const legacyTable = purpose === 'reset' ? 'password_resets' : 'verification_codes';
  const tryLegacy = async (codeValue) => {
    try {
      const r = await db.query(
        `SELECT * FROM ${legacyTable}
         WHERE phone = $1 AND code = $2 AND expires_at > NOW()
         ORDER BY created_at DESC LIMIT 1`,
        [phone, codeValue]
      );
      const row = r.rows[0];
      if (!row) return null;
      if (row.is_used === true || row.is_used === 't' || row.is_used === 'true') return null;
      try {
        await db.query(`UPDATE ${legacyTable} SET is_used = true, used_at = NOW() WHERE id = $1`, [row.id]);
      } catch (_) {
        try { await db.query(`DELETE FROM ${legacyTable} WHERE id = $1`, [row.id]); } catch (__) {}
      }
      return row;
    } catch (e) {
      logger.warn(`consumeOtp ${legacyTable}:`, e.message);
      return null;
    }
  };
  return (await tryLegacy(hashed)) || (await tryLegacy(String(plainCode))) || null;
};

let _profileColumnsEnsured = false;
const ensureProfileColumns = async () => {
  if (_profileColumnsEnsured) return;
  try {
    const columns = [
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id VARCHAR(20)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(20)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_phone VARCHAR(20)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS education_level VARCHAR(50)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS grade VARCHAR(50)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS field_of_study VARCHAR(120)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS school_name VARCHAR(200)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS university_name VARCHAR(200)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS province VARCHAR(100)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS city VARCHAR(100)`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN DEFAULT false`,
      `ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_completed_at TIMESTAMP`
    ];
    for (const q of columns) await db.query(q);
    _profileColumnsEnsured = true;
  } catch (e) {
    logger.warn('ensureProfileColumns warning:', e.message);
    _profileColumnsEnsured = true;
  }
};

const hasValue = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const normalizePhone = (v) => {
  let s = String(v || '')
    .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\D/g, '');
  if (s.startsWith('0098')) s = s.slice(4);
  else if (s.startsWith('98')) s = s.slice(2);
  if (s.length === 10 && s.startsWith('9')) s = `0${s}`;
  if (s.length > 11) s = s.slice(0, 11);
  return s;
};
const isVerifiedFlag = (v) => v === true || v === 'true' || v === 't' || v === 1 || v === '1';
const isValidNationalId = (v) => /^\d{10}$/.test(String(v || '').trim());
const isValidIranPhone = (v) => /^09\d{9}$/.test(normalizePhone(v));
const safeText = (v, max = 120) => String(v || '').trim().replace(/[<>]/g, '').slice(0, max);

const computeProfileCompleted = (data = {}) => {
  const commonRequired = ['name', 'phone', 'national_id', 'birth_date', 'gender', 'province', 'city'];
  for (const key of commonRequired) {
    if (!hasValue(data[key])) return false;
  }
  if (!isValidNationalId(data.national_id)) return false;

  if (data.role === 'student') {
    if (!hasValue(data.education_level) || !hasValue(data.grade) || !hasValue(data.school_name)) return false;
    if (data.education_level === 'high_school' && !hasValue(data.field_of_study)) return false;
    if (hasValue(data.parent_phone) && !isValidIranPhone(data.parent_phone)) return false;
    return true;
  }
  if (data.role === 'university') {
    return !!(hasValue(data.grade) && hasValue(data.field_of_study) && hasValue(data.university_name));
  }
  if (data.role === 'teacher') {
    return !!(hasValue(data.field_of_study) && hasValue(data.school_name));
  }
  return true;
};

// =============================================
// 🎁 فعال‌سازی خودکار پلن رایگان
// =============================================
const activateFreePlan = async (userId, role) => {
  try {
    let svc = null;
    try { svc = require('../services/subscriptionService'); } catch (_) {}
    if (svc && typeof svc.ensureFreeSubscription === 'function') {
      const row = await svc.ensureFreeSubscription(userId, role || 'student');
      if (row) logger.info(`Free plan activated for user ${userId} (role: ${role})`);
      return row;
    }
    const anySub = await db.query(
      `SELECT COUNT(*)::int AS count FROM subscriptions WHERE user_id = $1`,
      [userId]
    );
    if (parseInt(anySub.rows[0]?.count || 0, 10) > 0) return null;
    const freePlan = await db.query(
      `SELECT id FROM plans WHERE is_active = true AND (panel_type = $1 OR panel_type IS NULL)
         AND (name = 'رایگان' OR COALESCE(price_1m, 0) = 0)
       ORDER BY CASE WHEN panel_type = $1 THEN 0 ELSE 1 END LIMIT 1`,
      [role || 'student']
    );
    if (freePlan.rows.length === 0) return null;
    try {
      await db.query(
        `INSERT INTO subscriptions (user_id, plan_id, duration, start_date, end_date, status, created_at)
         VALUES ($1, $2, '1m', CURRENT_DATE, CURRENT_DATE + INTERVAL '1 month', 'active', NOW())`,
        [userId, freePlan.rows[0].id]
      );
    } catch (e) {
      logger.warn('activateFreePlan insert:', e.message);
    }
    return true;
  } catch (error) {
    logger.error('Error activating free plan:', error.message);
    return null;
  }
};

// =============================================
// 📝 ثبت‌نام
// =============================================
const register = async (req, res) => {
  try {
    await ensureUserAuthColumns();
    await ensureOtpTables();
    const { name, phone, password, agreeTerms } = req.body || {};
    logger.info('Register request:', { name, phone });

    const agreed = agreeTerms === true || agreeTerms === 'true' || agreeTerms === 1 || agreeTerms === '1' || agreeTerms === 'on' || agreeTerms === undefined || agreeTerms === null;
    if (!agreed) {
      return res.status(400).json({
        success: false,
        message: 'لطفاً با قوانین و حریم خصوصی موافقت کنید'
      });
    }

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: 'شماره موبایل الزامی است'
      });
    }

    const cleanPhone = normalizePhone(phone);
    const cleanName = safeText(name, 80);
    if (!isValidIranPhone(cleanPhone)) {
      return res.status(400).json({
        success: false,
        message: 'شماره موبایل باید با 09 شروع شود و 11 رقم باشد'
      });
    }
    if (!cleanName || cleanName.length < 2) {
      return res.status(400).json({ success: false, message: 'نام باید حداقل ۲ کاراکتر باشد' });
    }

    if (!password || password.length < 8 || password.length > 128) {
      return res.status(400).json({
        success: false,
        message: 'رمز عبور باید حداقل ۸ کاراکتر باشد'
      });
    }

    let existingUser;
    try {
      existingUser = await db.query('SELECT * FROM users WHERE phone = $1 LIMIT 1', [cleanPhone]);
    } catch (selErr) {
      logger.warn('register select * failed, fallback:', selErr.message);
      existingUser = await db.query('SELECT id, name, phone FROM users WHERE phone = $1 LIMIT 1', [cleanPhone]);
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(password, salt);

    let userRow;
    if (existingUser.rows.length > 0) {
      const user = existingUser.rows[0];
      if (Object.prototype.hasOwnProperty.call(user, 'is_verified') && isVerifiedFlag(user.is_verified)) {
        return res.status(400).json({
          success: false,
          message: 'این شماره موبایل قبلاً ثبت‌نام و تأیید شده است. لطفاً وارد شوید.',
          redirect: '/login'
        });
      }
      logger.info(`Updating unverified user instead of delete: ${cleanPhone}`);
      try {
        await db.query(
          `UPDATE users SET name = $1, password = $2, is_active = true, is_verified = false, updated_at = NOW() WHERE id = $3`,
          [cleanName, hashedPassword, user.id]
        );
      } catch (updErr) {
        logger.warn('unverified update fallback:', updErr.message);
        await db.query(`UPDATE users SET name = $1, password = $2 WHERE id = $3`, [cleanName, hashedPassword, user.id]);
      }
      try { await db.query('DELETE FROM verification_codes WHERE phone = $1', [cleanPhone]); } catch (_) {}
      try { await db.query('DELETE FROM otp_codes WHERE phone = $1 AND purpose = $2', [cleanPhone, 'verify']); } catch (_) {}
      userRow = { id: user.id, name: cleanName, phone: cleanPhone, role: user.role || 'student', role_selected: false, is_active: true, is_verified: false };
    } else {
      userRow = await insertUserAdaptive({ name: cleanName, phone: cleanPhone, passwordHash: hashedPassword });
    }

    logger.info(`Register user id: ${userRow && userRow.id} (unverified)`);

    const code = generateCode();
    await insertHashedCode('verification_codes', cleanPhone, hashOtp(cleanPhone, code), code);

    let smsResult = { success: false };
    try {
      smsResult = await SmsService.sendVerificationCode(cleanPhone, code);
    } catch (smsErr) {
      logger.error('SMS send failed during register:', smsErr.message);
    }
    logger.info(`Verification SMS for ${cleanPhone}: ${smsResult.success ? 'ok' : 'failed'}`);

    res.status(200).json({
      success: true,
      message: smsResult.success
        ? 'کد تأیید به شماره موبایل شما ارسال شد. لطفاً کد را وارد کنید.'
        : 'ثبت‌نام انجام شد اما ارسال کد تأیید با مشکل مواجه شد. لطفاً از گزینه ارسال مجدد کد استفاده کنید.',
      data: {
        phone: cleanPhone,
        testCode: process.env.NODE_ENV === 'development' ? code : undefined,
        smsSent: smsResult.success,
        expiresIn: CODE_EXPIRY_MINUTES
      }
    });
  } catch (error) {
    logger.error('Register error:', error.code || '', error.message);
    res.status(500).json({
      success: false,
      message: 'خطا در ثبت‌نام. لطفاً کمی بعد دوباره تلاش کنید',
      code: error.code || 'REGISTER_FAILED'
    });
  }
};

// =============================================
// ✅ تأیید کد
// =============================================
const verifyCode = async (req, res) => {
  try {
    await ensureOtpTables();
    const { phone, code } = req.body;
    logger.info('Verifying code for:', phone);

    if (!phone || !code) {
      return res.status(400).json({
        success: false,
        message: 'شماره موبایل و کد تأیید الزامی است'
      });
    }

    const cleanPhone = normalizePhone(phone);
    const cleanCode = code.trim();
    const hashedCode = hashOtp(cleanPhone, cleanCode);

    const consumed = await consumeOtp(cleanPhone, 'verify', hashedCode, cleanCode);
    if (!consumed) {
      return res.status(400).json({
        success: false,
        message: 'کد تأیید نامعتبر یا منقضی است. لطفاً دوباره تلاش کنید.'
      });
    }

    const user = await db.query(
      `UPDATE users
       SET is_verified = true, updated_at = NOW()
       WHERE phone = $1
       RETURNING id, name, phone, role, role_selected, is_active, is_verified`,
      [cleanPhone]
    );

    if (user.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '❌ کاربر یافت نشد. لطفاً دوباره ثبت‌نام کنید.'
      });
    }

    // 🎁 فعال‌سازی پلن رایگان پس از تأیید
    await activateFreePlan(user.rows[0].id, user.rows[0].role || 'student');

    const token = generateToken(user.rows[0]);
    setTokenCookie(res, token);
    try { await issueRefreshToken(req, res, user.rows[0].id); } catch (e) { logger.warn('issueRefreshToken skipped:', e.message); }

    logger.info(`User verified: ${cleanPhone}`);

    res.json({
      success: true,
      message: '✅ حساب کاربری شما با موفقیت تأیید شد',
      data: {
        user: {
          id: user.rows[0].id,
          name: user.rows[0].name,
          phone: user.rows[0].phone,
          role: user.rows[0].role,
          role_selected: user.rows[0].role_selected || false,
          is_verified: true
        }
      }
    });
  } catch (error) {
    logger.error('Verify code error:', error);
    res.status(500).json({
      success: false,
      message: 'خطا در تأیید کد. لطفاً کمی بعد دوباره تلاش کنید'
    });
  }
};

// =============================================
// 🔄 ارسال مجدد کد
// =============================================
const resendVerification = async (req, res) => {
  try {
    await ensureOtpTables();
    const { phone } = req.body;
    logger.info('Resend verification for:', phone);

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: 'شماره موبایل الزامی است'
      });
    }

    const cleanPhone = normalizePhone(phone);

    const user = await db.query(
      'SELECT id, name, phone, is_verified FROM users WHERE phone = $1',
      [cleanPhone]
    );

    if (user.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: '❌ کاربری با این شماره موبایل یافت نشد. لطفاً ثبت‌نام کنید.'
      });
    }

    if (isVerifiedFlag(user.rows[0].is_verified)) {
      return res.status(400).json({
        success: false,
        message: 'حساب کاربری شما قبلاً تأیید شده است. لطفاً وارد شوید.'
      });
    }

    const attempts = await db.query(
      `SELECT COUNT(*) as count FROM verification_codes
       WHERE phone = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
      [cleanPhone]
    );

    if (parseInt(attempts.rows[0].count) >= 5) {
      return res.status(429).json({
        success: false,
        message: '⏳ تعداد درخواست‌های شما زیاد شده است. لطفاً ۱ ساعت بعد تلاش کنید.'
      });
    }

    try { await db.query('DELETE FROM verification_codes WHERE phone = $1 AND is_used = false', [cleanPhone]); } catch (_) {}
    try { await db.query('DELETE FROM otp_codes WHERE phone = $1 AND purpose = $2 AND is_used = false', [cleanPhone, 'verify']); } catch (_) {}

    const code = generateCode();
    await insertHashedCode('verification_codes', cleanPhone, hashOtp(cleanPhone, code), code);

    let smsResult = { success: false };
    try {
      smsResult = await SmsService.sendVerificationCode(cleanPhone, code);
    } catch (smsErr) {
      logger.error('SMS send failed during resend:', smsErr.message);
    }
    logger.info(`Verification code resent to ${cleanPhone}: ${smsResult.success ? 'ok' : 'failed'}`);

    res.json({
      success: true,
      message: smsResult.success
        ? '✅ کد تأیید مجدداً با موفقیت ارسال شد'
        : '⚠️ خطا در ارسال کد تأیید. لطفاً دوباره تلاش کنید.',
      data: {
        testCode: process.env.NODE_ENV === 'development' ? code : undefined,
        expiresIn: CODE_EXPIRY_MINUTES
      }
    });
  } catch (error) {
    logger.error('Resend verification error:', error);
    res.status(500).json({
      success: false,
      message: 'خطا در ارسال مجدد کد. لطفاً کمی بعد دوباره تلاش کنید'
    });
  }
};

// =============================================
// 🔐 ورود
// =============================================
const login = async (req, res) => {
  try {
    await ensureProfileColumns();
    await ensureUserAuthColumns();
    await ensureOtpTables();
    const { phone, password } = req.body;
    logger.info('Login request:', phone);

    if (!phone || !password) {
      return res.status(400).json({
        success: false,
        message: 'شماره موبایل و رمز عبور الزامی است'
      });
    }

    const cleanPhone = normalizePhone(phone);
    if (!isValidIranPhone(cleanPhone) || String(password).length > 128) {
      return res.status(401).json({ success: false, message: '❌ شماره موبایل یا رمز عبور اشتباه است' });
    }
    if (loginFailCount(cleanPhone) >= LOGIN_FAIL_MAX) {
      return res.status(429).json({
        success: false,
        message: 'تعداد تلاش ورود زیاد است. ۱۵ دقیقه بعد دوباره تلاش کنید.'
      });
    }

    const userResult = await db.query(
      'SELECT * FROM users WHERE phone = $1',
      [cleanPhone]
    );

    if (userResult.rows.length === 0) {
      hitLoginFail(cleanPhone);
      return res.status(401).json({
        success: false,
        message: '❌ شماره موبایل یا رمز عبور اشتباه است'
      });
    }

    const user = userResult.rows[0];

    if (user.is_active === false || user.is_active === 'f' || user.is_active === 'false' || user.is_active === 0) {
      return res.status(403).json({
        success: false,
        message: 'حساب کاربری شما غیرفعال شده است'
      });
    }

    if (!isVerifiedFlag(user.is_verified)) {
      try {
        try { await db.query('DELETE FROM verification_codes WHERE phone = $1 AND is_used = false', [cleanPhone]); } catch (_) {}
        try { await db.query('DELETE FROM otp_codes WHERE phone = $1 AND purpose = $2 AND is_used = false', [cleanPhone, 'verify']); } catch (_) {}
        const code = generateCode();
        await insertHashedCode('verification_codes', cleanPhone, hashOtp(cleanPhone, code), code);
        const smsResult = await SmsService.sendVerificationCode(cleanPhone, code);
        logger.debug(`SMS Result for ${cleanPhone}:`, smsResult.success ? 'success' : 'failed');

        if (!smsResult.success) {
          logger.warn(`SMS failed for ${cleanPhone}: ${smsResult.message}`);
        }

        return res.status(403).json({
          success: false,
          message: '⚠️ حساب کاربری شما تأیید نشده است. کد تأیید جدید به شماره موبایل شما ارسال شد.',
          requiresVerification: true,
          redirect: '/verify',
          data: {
            phone: cleanPhone,
            testCode: process.env.NODE_ENV === 'development' ? code : undefined,
            smsSent: smsResult.success,
            expiresIn: CODE_EXPIRY_MINUTES
          }
        });
      } catch (smsError) {
        logger.error('Error in verification flow:', smsError);
        return res.status(403).json({
          success: false,
          message: '⚠️ حساب کاربری شما تأیید نشده است. لطفاً از گزینه "ارسال مجدد کد" استفاده کنید.',
          requiresVerification: true,
          redirect: '/verify',
          data: { phone: cleanPhone }
        });
      }
    }

    const isValidPassword = await bcrypt.compare(password, user.password);
    if (!isValidPassword) {
      return res.status(401).json({
        success: false,
        message: '❌ شماره موبایل یا رمز عبور اشتباه است'
      });
    }

    try { await db.query('UPDATE users SET last_login = NOW() WHERE id = $1', [user.id]); } catch (_) {}
    try { await activateFreePlan(user.id, user.role || 'student'); } catch (_) {}

    const token = generateToken(user);
    setTokenCookie(res, token);
    try { await issueRefreshToken(req, res, user.id); } catch (e) { logger.warn('issueRefreshToken skipped:', e.message); }

    res.json({
      success: true,
      message: '✅ ورود موفقیت‌آمیز بود',
      data: {
        user: {
          id: user.id,
          name: user.name,
          phone: user.phone,
          email: user.email,
          role: user.role,
          role_selected: user.role_selected || false,
          avatar: user.avatar,
          national_id: user.national_id,
          birth_date: user.birth_date,
          gender: user.gender,
          parent_phone: user.parent_phone,
          education_level: user.education_level,
          grade: user.grade,
          field_of_study: user.field_of_study,
          school_name: user.school_name,
          university_name: user.university_name,
          province: user.province,
          city: user.city,
          address: user.address,
          postal_code: user.postal_code,
          bio: user.bio,
          profile_completed: user.profile_completed || false,
          is_verified: user.is_verified || false
        }
      }
    });
  } catch (error) {
    logger.error('Login error:', error);
    res.status(500).json({
      success: false,
      message: 'خطا در ورود. لطفاً کمی بعد دوباره تلاش کنید'
    });
  }
};

// =============================================
// 🔑 فراموشی رمز عبور
// =============================================
const forgotPassword = async (req, res) => {
  try {
    await ensureOtpTables();
    const { phone } = req.body;
    logger.info('Forgot password for:', phone);

    if (!phone) {
      return res.status(400).json({
        success: false,
        message: 'شماره موبایل الزامی است'
      });
    }

    const cleanPhone = normalizePhone(phone);

    const user = await db.query(
      'SELECT id, name, phone, is_verified FROM users WHERE phone = $1',
      [cleanPhone]
    );

    const genericMessage = 'اگر این شماره در سیستم ثبت شده باشد، کد بازیابی ارسال می‌شود.';
    if (user.rows.length === 0 || !isVerifiedFlag(user.rows[0].is_verified)) {
      return res.json({
        success: true,
        message: genericMessage,
        data: { expiresIn: CODE_EXPIRY_MINUTES }
      });
    }

    try {
      const attempts = await db.query(
        `SELECT COUNT(*) as count FROM password_resets
         WHERE phone = $1 AND created_at > NOW() - INTERVAL '1 hour'`,
        [cleanPhone]
      );
      if (parseInt(attempts.rows[0].count) >= 5) {
        return res.status(429).json({
          success: false,
          message: 'تعداد درخواست‌های شما زیاد شده است. لطفاً ۱ ساعت بعد تلاش کنید.'
        });
      }
    } catch (_) {}

    try { await db.query('DELETE FROM password_resets WHERE phone = $1 AND is_used = false', [cleanPhone]); } catch (_) {}
    try { await db.query('DELETE FROM otp_codes WHERE phone = $1 AND purpose = $2 AND is_used = false', [cleanPhone, 'reset']); } catch (_) {}

    const code = generateCode();
    await insertHashedCode('password_resets', cleanPhone, hashOtp(cleanPhone, code), code);

    let smsResult = { success: false };
    try {
      smsResult = await SmsService.sendResetCode(cleanPhone, code);
    } catch (smsErr) {
      logger.error('SMS send failed during forgot-password:', smsErr.message);
    }
    logger.info(`Password reset SMS for ${cleanPhone}: ${smsResult.success ? 'ok' : 'failed'}`);

    res.json({
      success: true,
      message: 'اگر این شماره در سیستم ثبت شده باشد، کد بازیابی ارسال می‌شود.',
      data: {
        testCode: process.env.NODE_ENV === 'development' ? code : undefined,
        expiresIn: CODE_EXPIRY_MINUTES
      }
    });
  } catch (error) {
    logger.error('Forgot password error:', error);
    res.status(500).json({
      success: false,
      message: 'خطا در ارسال کد بازیابی. لطفاً کمی بعد دوباره تلاش کنید'
    });
  }
};

// =============================================
// 🔓 بازیابی رمز عبور
// =============================================
const resetPassword = async (req, res) => {
  try {
    const { phone, code, newPassword } = req.body;
    logger.info('Reset password for:', phone);

    if (!phone || !code || !newPassword) {
      return res.status(400).json({
        success: false,
        message: 'شماره موبایل، کد بازیابی و رمز عبور جدید الزامی است'
      });
    }

    if (newPassword.length < 8) {
      return res.status(400).json({
        success: false,
        message: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد'
      });
    }

    const cleanPhone = normalizePhone(phone);
    const cleanCode = code.trim();
    const hashedCode = hashOtp(cleanPhone, cleanCode);

    const reset = { rows: [] };
    const consumedReset = await consumeOtp(cleanPhone, 'reset', hashedCode, cleanCode);
    if (!consumedReset) {
      return res.status(400).json({
        success: false,
        message: 'کد بازیابی نامعتبر یا منقضی است.'
      });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);

    await db.query(
      'UPDATE users SET password = $1, updated_at = NOW() WHERE phone = $2',
      [hashedPassword, cleanPhone]
    );

    logger.info(`Password reset for: ${cleanPhone}`);

    res.json({
      success: true,
      message: '✅ رمز عبور شما با موفقیت تغییر کرد'
    });
  } catch (error) {
    logger.error('Reset password error:', error);
    res.status(500).json({
      success: false,
      message: 'خطا در تغییر رمز عبور. لطفاً کمی بعد دوباره تلاش کنید'
    });
  }
};

// =============================================
// 👤 دریافت اطلاعات کاربر
// =============================================
const getMe = async (req, res) => {
  try {
    await ensureProfileColumns();
    const userId = req.user.id;
    const userResult = await db.query(
      `SELECT id, name, phone, email, role, role_selected, avatar, is_active, is_verified, last_login, created_at,
              national_id, birth_date, gender, parent_phone, education_level, grade, field_of_study, school_name, university_name, province, city, address, postal_code, bio, profile_completed, profile_completed_at
       FROM users
       WHERE id = $1`,
      [userId]
    );

    if (userResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'کاربر یافت نشد'
      });
    }

    res.json({
      success: true,
      data: { user: userResult.rows[0] }
    });
  } catch (error) {
    logger.error('Get me error:', error);
    res.status(500).json({
      success: false,
      message: 'خطا در دریافت اطلاعات کاربر'
    });
  }
};

// =============================================
// ✏️ به‌روزرسانی پروفایل
// =============================================
const updateProfile = async (req, res) => {
  try {
    await ensureProfileColumns();
    const userId = req.user.id;
    const {
      name, email, avatar, national_id, birth_date, gender, parent_phone, education_level, grade, field_of_study,
      school_name, university_name, province, city, address, postal_code, bio
    } = req.body;

    if (!name || String(name).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'نام و نام خانوادگی معتبر وارد کنید' });
    }

    const cleanEmail = email ? String(email).trim().toLowerCase() : null;
    if (cleanEmail && !/^\S+@\S+\.\S+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'ایمیل وارد شده معتبر نیست' });
    }
    if (national_id && !isValidNationalId(national_id)) {
      return res.status(400).json({ success: false, message: 'کد ملی باید ۱۰ رقم باشد' });
    }
    if (parent_phone && !isValidIranPhone(parent_phone)) {
      return res.status(400).json({ success: false, message: 'شماره ولی/همراه باید با 09 شروع شود و 11 رقم باشد' });
    }

    const current = await db.query('SELECT phone, role FROM users WHERE id = $1', [userId]);
    if (current.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'کاربر یافت نشد' });
    }

    const role = current.rows[0].role || req.user.role || 'student';
    const profileData = {
      name: String(name).trim(),
      phone: current.rows[0].phone,
      role,
      national_id: national_id ? String(national_id).trim() : null,
      birth_date: birth_date || null,
      gender: gender || null,
      parent_phone: parent_phone ? String(parent_phone).trim() : null,
      education_level: education_level || null,
      grade: grade || null,
      field_of_study: field_of_study || null,
      school_name: school_name || null,
      university_name: university_name || null,
      province: province || null,
      city: city || null,
      address: address || null,
      postal_code: postal_code || null,
      bio: bio || null,
    };
    const completed = computeProfileCompleted(profileData);

    const result = await db.query(
      `UPDATE users SET
          name = $1,
          email = $2,
          avatar = COALESCE($3, avatar),
          national_id = $4,
          birth_date = $5,
          gender = $6,
          parent_phone = $7,
          education_level = $8,
          grade = $9,
          field_of_study = $10,
          school_name = $11,
          university_name = $12,
          province = $13,
          city = $14,
          address = $15,
          postal_code = $16,
          bio = $17,
          profile_completed = $18,
          profile_completed_at = CASE WHEN $18 = true THEN COALESCE(profile_completed_at, NOW()) ELSE NULL END,
          updated_at = NOW()
       WHERE id = $19
       RETURNING id, name, phone, email, role, role_selected, avatar, is_active, is_verified, created_at,
                 national_id, birth_date, gender, parent_phone, education_level, grade, field_of_study, school_name, university_name, province, city, address, postal_code, bio, profile_completed, profile_completed_at`,
      [
        profileData.name,
        cleanEmail,
        sanitizeAvatar(avatar),
        profileData.national_id,
        profileData.birth_date,
        profileData.gender,
        profileData.parent_phone,
        profileData.education_level,
        profileData.grade,
        profileData.field_of_study,
        profileData.school_name,
        profileData.university_name,
        profileData.province,
        profileData.city,
        profileData.address,
        profileData.postal_code,
        profileData.bio,
        completed,
        userId
      ]
    );

    res.json({
      success: true,
      message: completed ? 'پروفایل شما کامل و ذخیره شد' : 'اطلاعات ذخیره شد؛ برای تکمیل پروفایل فیلدهای پیشنهادی را کامل کنید',
      data: { user: result.rows[0] }
    });
  } catch (error) {
    logger.error('Update profile error:', error);
    res.status(error.status || 500).json({ success: false, message: error.status === 400 ? error.message : 'خطا در به‌روزرسانی پروفایل. لطفاً کمی بعد دوباره تلاش کنید' });
  }
};

// =============================================
// 🔐 تغییر رمز عبور
// =============================================
const changePassword = async (req, res) => {
  try {
    const userId = req.user.id;
    const { currentPassword, newPassword } = req.body;

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ success: false, message: 'رمز فعلی و رمز جدید الزامی است' });
    }
    if (String(newPassword).length < 8) {
      return res.status(400).json({ success: false, message: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد' });
    }

    const result = await db.query('SELECT password FROM users WHERE id = $1', [userId]);
    if (result.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'کاربر یافت نشد' });
    }

    const isValid = await bcrypt.compare(currentPassword, result.rows[0].password);
    if (!isValid) {
      return res.status(400).json({ success: false, message: 'رمز عبور فعلی اشتباه است' });
    }

    const salt = await bcrypt.genSalt(10);
    const hashedPassword = await bcrypt.hash(newPassword, salt);
    await db.query('UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2', [hashedPassword, userId]);

    res.json({ success: true, message: 'رمز عبور با موفقیت تغییر کرد' });
  } catch (error) {
    logger.error('Change password error:', error);
    res.status(500).json({ success: false, message: 'خطا در تغییر رمز عبور. لطفاً کمی بعد دوباره تلاش کنید' });
  }
};

// =============================================
// 🚪 خروج
// =============================================
const logout = async (req, res) => {
  try { await revokeRefreshToken(req.cookies?.refresh_token); } catch (_) {}
  clearTokenCookie(res);
  res.json({
    success: true,
    message: 'با موفقیت خارج شدید'
  });
};

const refreshSession = async (req, res) => {
  try {
    const raw = req.cookies?.refresh_token;
    if (!raw) {
      return res.status(401).json({ success: false, message: 'نشست شما منقضی شده است؛ دوباره وارد شوید' });
    }
    await ensureSessionsTable();
    const hashed = hashRefreshToken(raw);
    const row = await db.query(
      `SELECT s.id, s.user_id, u.phone, u.role, u.is_active, u.is_verified
       FROM sessions s
       JOIN users u ON u.id = s.user_id
       WHERE s.token = $1 AND s.expires_at > NOW()`,
      [hashed]
    );
    const session = row.rows[0];
    const sessionInactive = session && (session.is_active === false || session.is_active === 'f' || session.is_active === 'false' || session.is_active === 0);
    if (!session || sessionInactive) {
      clearTokenCookie(res);
      return res.status(401).json({ success: false, message: 'نشست شما منقضی شده است؛ دوباره وارد شوید' });
    }
    await db.query('DELETE FROM sessions WHERE id = $1', [session.id]);
    const user = { id: session.user_id, phone: session.phone, role: session.role };
    const token = generateToken(user);
    setTokenCookie(res, token);
    await issueRefreshToken(req, res, user.id);
    return res.json({ success: true, message: 'نشست تمدید شد' });
  } catch (error) {
    logger.error('Refresh session error:', error);
    return res.status(500).json({ success: false, message: 'خطا در تمدید نشست' });
  }
};

// =============================================
// 🎭 انتخاب نقش + فعال‌سازی پلن رایگان
// =============================================
const normalizePanelRole = (raw) => {
  const s = String(raw || '').trim().toLowerCase().replace(/\s+/g, '');
  if (['teacher', 'معلم', 'استاد', 'دبیر'].includes(s)) return 'teacher';
  if (['university', 'دانشجو', 'uni', 'studentuni'].includes(s)) return 'university';
  if (['student', 'دانش‌آموز', 'دانشاموز', 'دانشآموز', 'شاگرد'].includes(s)) return 'student';
  return 'student';
};

const selectRole = async (req, res) => {
  try {
    await ensureUserAuthColumns();
    await ensureProfileColumns();
    const body = req.body || {};
    const role = normalizePanelRole(body.role || body.panel || body.userRole || body.selectedRole);
    const userId = req.user && req.user.id;
    if (!userId) {
      return res.status(401).json({ success: false, message: 'برای ادامه وارد شوید' });
    }

    let current;
    try {
      current = await db.query(
        `SELECT id, name, phone, email, role, role_selected, avatar, is_active, is_verified, created_at,
                national_id, birth_date, gender, parent_phone, education_level, grade,
                field_of_study, school_name, university_name, province, city, address,
                postal_code, bio, profile_completed, profile_completed_at
         FROM users WHERE id = $1`,
        [userId]
      );
    } catch (selErr) {
      logger.warn('selectRole wide select fallback:', selErr.message);
      current = await db.query(
        'SELECT id, name, phone, role, role_selected, avatar, is_active, is_verified FROM users WHERE id = $1',
        [userId]
      );
    }
    if (!current.rows[0]) {
      return res.status(404).json({ success: false, message: 'کاربر یافت نشد' });
    }
    let updatedUser;
    try {
      updatedUser = await db.query(
        `UPDATE users
         SET role = $1, role_selected = true, updated_at = NOW()
         WHERE id = $2
         RETURNING id, name, phone, email, role, role_selected, avatar, is_active, is_verified, created_at,
                   national_id, birth_date, gender, parent_phone, education_level, grade,
                   field_of_study, school_name, university_name, province, city, address,
                   postal_code, bio, profile_completed, profile_completed_at`,
        [role, userId]
      );
    } catch (updErr) {
      logger.warn('selectRole wide update fallback:', updErr.message);
      updatedUser = await db.query(
        `UPDATE users
         SET role = $1, role_selected = true, updated_at = NOW()
         WHERE id = $2
         RETURNING id, name, phone, role, role_selected, avatar, is_active, is_verified`,
        [role, userId]
      );
    }

    if (updatedUser.rows.length === 0) {
      return res.status(404).json({
        success: false,
        message: 'کاربر یافت نشد'
      });
    }

    const user = updatedUser.rows[0];

    try {
      const svc = require('../services/subscriptionService');
      if (typeof svc.switchFreePlanToRole === 'function') {
        await svc.switchFreePlanToRole(userId, role);
      } else {
        await activateFreePlan(userId, role);
      }
    } catch (_) {
      await activateFreePlan(userId, role);
    }

    const newToken = generateToken(user);
    setTokenCookie(res, newToken);
    try { await issueRefreshToken(req, res, userId); } catch (e) { logger.warn('issueRefreshToken skipped:', e.message); }

    res.json({
      success: true,
      message: 'نقش کاربری با موفقیت انتخاب شد',
      data: { user }
    });
  } catch (error) {
    logger.error('Select role error:', error);
    res.status(500).json({
      success: false,
      message: 'خطا در انتخاب نقش. لطفاً کمی بعد دوباره تلاش کنید'
    });
  }
};

// =============================================
// 📤 صادر کردن
// =============================================
module.exports = {
  register,
  verifyCode,
  resendVerification,
  login,
  forgotPassword,
  resetPassword,
  getMe,
  updateProfile,
  changePassword,
  logout,
  refreshSession,
  selectRole
};
