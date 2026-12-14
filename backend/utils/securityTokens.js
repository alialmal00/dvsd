const crypto = require('crypto');

function sha256(value) {
  return crypto.createHash('sha256').update(String(value)).digest('hex');
}

function otpPepper() {
  return process.env.OTP_PEPPER || process.env.JWT_SECRET || 'dev-otp-pepper-change-me';
}

function hashOtp(phone, code) {
  return sha256(`${String(phone).trim()}:${String(code).trim()}:${otpPepper()}`);
}

function hashRefreshToken(token) {
  return sha256(token);
}

function generateRefreshToken() {
  return crypto.randomBytes(48).toString('hex');
}

function generateClassCode(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  const bytes = crypto.randomBytes(length);
  let out = '';
  for (let i = 0; i < length; i++) out += chars[bytes[i] % chars.length];
  return out;
}

function timingSafeEqualStr(a, b) {
  const left = Buffer.from(String(a || ''));
  const right = Buffer.from(String(b || ''));
  if (left.length !== right.length) return false;
  return crypto.timingSafeEqual(left, right);
}

function sanitizeAvatar(avatar) {
  if (avatar === undefined || avatar === null || avatar === '') return null;
  const value = String(avatar);
  if (value.length > 100000) {
    const err = new Error('حجم تصویر پروفایل بیش از حد مجاز است (حداکثر حدود ۷۵ کیلوبایت)');
    err.status = 400;
    throw err;
  }
  if (!/^data:image\/(png|jpe?g|webp|gif);base64,/i.test(value)) {
    const err = new Error('فرمت تصویر پروفایل نامعتبر است');
    err.status = 400;
    throw err;
  }
  return value;
}

module.exports = {
  sha256,
  hashOtp,
  hashRefreshToken,
  generateRefreshToken,
  generateClassCode,
  timingSafeEqualStr,
  sanitizeAvatar,
};
