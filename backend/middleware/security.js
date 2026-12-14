// middleware/security.js
// App-level hardening without external dependencies.
// نکته: دفاع کامل DDoS باید در لایه CDN/WAF/Load Balancer انجام شود؛ این فایل لایه دفاع داخل اپلیکیشن است.
const crypto = require('crypto');
const logger = require('../utils/logger');

const isProduction = process.env.NODE_ENV === 'production';

function parseList(value, fallback = []) {
  if (!value) return fallback;
  return String(value).split(',').map(v => v.trim()).filter(Boolean);
}

const DEFAULT_ALLOWED_ORIGINS = [
  'https://azmoonik.ir',
  'https://www.azmoonik.ir',
  ...(isProduction ? [] : ['http://localhost:6484', 'http://localhost:5173', 'http://localhost:5000'])
];

const allowedOrigins = [...new Set([
  ...DEFAULT_ALLOWED_ORIGINS,
  ...parseList(process.env.ALLOWED_ORIGINS, []),
])];

function getClientIp(req) {
  // با trust proxy، Express مقدار واقعی کلاینت را در req.ip می‌گذارد.
  // خواندن اولین X-Forwarded-For به مهاجم اجازه جعل کلید rate-limit می‌داد.
  const ip = req.ip || req.socket?.remoteAddress || 'unknown';
  return String(ip).replace(/^::ffff:/, '');
}

function requestId(req, res, next) {
  const incoming = req.headers['x-request-id'];
  const id = typeof incoming === 'string' && incoming.length <= 80 ? incoming : crypto.randomUUID();
  req.id = id;
  res.setHeader('X-Request-Id', id);
  next();
}

function securityHeaders(req, res, next) {
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('X-Permitted-Cross-Domain-Policies', 'none');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('Cross-Origin-Resource-Policy', 'same-site');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Content-Security-Policy', "default-src 'none'; frame-ancestors 'none'; base-uri 'none'");
  res.removeHeader('X-Powered-By');
  if (isProduction) {
    res.setHeader('Strict-Transport-Security', 'max-age=15552000; includeSubDomains');
  }
  next();
}

function corsOrigin(origin, callback) {
  if (!origin) return callback(null, true);
  if (allowedOrigins.includes(origin)) return callback(null, true);
  try {
    const host = new URL(origin).hostname;
    if (host === 'azmoonik.ir' || host === 'www.azmoonik.ir') return callback(null, true);
  } catch (_) {}
  logger.warn('Blocked CORS origin:', origin);
  return callback(null, false);
}

const corsOptions = {
  origin: corsOrigin,
  credentials: true,
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'Cookie', 'X-Requested-With', 'Accept', 'Origin', 'X-Request-Id', 'X-Admin-CSRF-Token', 'X-Admin-Reauth-Token', 'X-Azmoonik-Client'],
  exposedHeaders: ['X-Request-Id'],
  optionsSuccessStatus: 204,
};

function noStoreForSensitive(req, res, next) {
  if (/^\/api\/(auth|profile|subscription|admin)/.test(req.path)) {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
    res.setHeader('Pragma', 'no-cache');
    res.setHeader('Expires', '0');
  }
  next();
}

function normalizeDigits(value = '') {
  return String(value)
    .replace(/[۰-۹]/g, d => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
    .replace(/[٠-٩]/g, d => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)));
}

function sanitizeObject(value, depth = 0) {
  if (value === null || value === undefined || depth > 8) return value;
  if (typeof value === 'string') return normalizeDigits(value);
  if (Array.isArray(value)) {
    for (let i = 0; i < value.length; i++) value[i] = sanitizeObject(value[i], depth + 1);
    return value;
  }
  if (typeof value !== 'object') return value;
  for (const key of Object.keys(value)) {
    if (key === '__proto__' || key === 'constructor' || key === 'prototype') {
      delete value[key];
      continue;
    }
    value[key] = sanitizeObject(value[key], depth + 1);
  }
  return value;
}

function sanitizeRequest(req, res, next) {
  sanitizeObject(req.body);
  sanitizeObject(req.query);
  sanitizeObject(req.params);
  next();
}

const stores = new Map();
function cleanupStore(store, windowMs) {
  const now = Date.now();
  for (const [key, entry] of store.entries()) {
    if (entry.resetAt + windowMs < now) store.delete(key);
  }
}

function rateLimit({ name, windowMs, max, keyGenerator, skip, message }) {
  const store = new Map();
  stores.set(name, store);
  const cleanupEvery = Math.max(windowMs, 60_000);
  setInterval(() => cleanupStore(store, windowMs), cleanupEvery).unref?.();

  return (req, res, next) => {
    if (skip?.(req)) return next();
    const key = keyGenerator ? keyGenerator(req) : getClientIp(req);
    const now = Date.now();
    let entry = store.get(key);
    if (!entry || entry.resetAt <= now) {
      entry = { count: 0, resetAt: now + windowMs };
      store.set(key, entry);
    }
    entry.count += 1;
    if (store.size > 80000) cleanupStore(store, windowMs);

    const remaining = Math.max(0, max - entry.count);
    res.setHeader('RateLimit-Limit', String(max));
    res.setHeader('RateLimit-Remaining', String(remaining));
    res.setHeader('RateLimit-Reset', String(Math.ceil(entry.resetAt / 1000)));

    if (entry.count > max) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      if (entry.count === max + 1 || entry.count % 25 === 0) {
        logger.warn(`Rate limit exceeded: name=${name} key=${key} ip=${getClientIp(req)} path=${req.method} ${req.originalUrl}`);
      }
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        success: false,
        message: message || 'تعداد درخواست‌ها زیاد است. لطفاً کمی بعد دوباره تلاش کنید.',
        retryAfter
      });
    }
    next();
  };
}

function createConcurrencyLimiter({ name, maxGlobal = 100, maxPerIp = 8, timeoutMs = 120000 }) {
  let activeGlobal = 0;
  const activeByIp = new Map();

  return (req, res, next) => {
    const ip = getClientIp(req);
    const activeIp = activeByIp.get(ip) || 0;
    if (activeGlobal >= maxGlobal || activeIp >= maxPerIp) {
      return res.status(429).json({
        success: false,
        message: 'در حال حاضر درخواست‌های هم‌زمان زیادی در حال پردازش است. لطفاً چند لحظه دیگر دوباره تلاش کنید.',
        code: 'CONCURRENCY_LIMIT'
      });
    }

    activeGlobal += 1;
    activeByIp.set(ip, activeIp + 1);
    req.setTimeout?.(timeoutMs);
    res.setTimeout?.(timeoutMs);

    let finished = false;
    const done = () => {
      if (finished) return;
      finished = true;
      activeGlobal = Math.max(0, activeGlobal - 1);
      const current = activeByIp.get(ip) || 1;
      if (current <= 1) activeByIp.delete(ip);
      else activeByIp.set(ip, current - 1);
    };
    res.once('finish', done);
    res.once('close', done);
    next();
  };
}

function trafficMonitor(req, res, next) {
  const started = Date.now();
  res.once('finish', () => {
    const ms = Date.now() - started;
    if (res.statusCode >= 500 || ms > Number(process.env.SLOW_REQUEST_MS || 3000)) {
      logger.warn(`Traffic monitor: status=${res.statusCode} ms=${ms} ip=${getClientIp(req)} path=${req.method} ${req.originalUrl} requestId=${req.id || '-'}`);
    }
  });
  next();
}

function validateContentType(req, res, next) {
  if (['POST', 'PUT', 'PATCH'].includes(req.method)) {
    const type = req.headers['content-type'] || '';
    // callbackهای بعضی درگاه‌ها GET هستند؛ درخواست‌های bodyدار باید JSON یا فرم باشند.
    if (type && !String(type).includes('application/json') && !String(type).includes('application/x-www-form-urlencoded') && !String(type).includes('multipart/form-data')) {
      return res.status(415).json({ success: false, message: 'نوع محتوای درخواست پشتیبانی نمی‌شود' });
    }
  }
  next();
}

module.exports = {
  allowedOrigins,
  corsOptions,
  getClientIp,
  requestId,
  securityHeaders,
  noStoreForSensitive,
  sanitizeRequest,
  trafficMonitor,
  validateContentType,
  normalizeDigits,
  rateLimit,
  createConcurrencyLimiter,
};
