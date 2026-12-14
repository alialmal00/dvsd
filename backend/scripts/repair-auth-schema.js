#!/usr/bin/env node
/**
 * یک‌بار روی سرور اجرا شود:
 *   cd /home/azmoonik/backend
 *   node scripts/repair-auth-schema.js
 *
 * جداول/ستون‌های لازم برای ثبت‌نام و SMS را درست می‌کند.
 * بعد از آن بک‌اند را ریستارت کنید.
 */
require('dotenv').config();
const db = require('../config/db');

const stmts = [
  `CREATE TABLE IF NOT EXISTS otp_codes (
      id SERIAL PRIMARY KEY,
      phone VARCHAR(20) NOT NULL,
      purpose VARCHAR(32) NOT NULL DEFAULT 'verify',
      code_hash VARCHAR(128) NOT NULL,
      expires_at TIMESTAMP NOT NULL,
      is_used BOOLEAN NOT NULL DEFAULT false,
      used_at TIMESTAMP,
      created_at TIMESTAMP DEFAULT NOW()
    )`,
  `CREATE INDEX IF NOT EXISTS idx_otp_codes_lookup ON otp_codes(phone, purpose, is_used, created_at DESC)`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS role_selected BOOLEAN DEFAULT false`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_verified BOOLEAN DEFAULT true`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT true`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS updated_at TIMESTAMP DEFAULT NOW()`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS last_login TIMESTAMP`,
  `ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255)`,
  `ALTER TABLE users ALTER COLUMN password TYPE VARCHAR(255)`,
  `ALTER TABLE users ALTER COLUMN phone TYPE VARCHAR(20)`,
  `ALTER TABLE users ALTER COLUMN email DROP NOT NULL`,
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
  `CREATE TABLE IF NOT EXISTS saved_exams (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      exam_data JSONB,
      user_answers JSONB,
      config JSONB,
      exam_title VARCHAR(255),
      exam_type VARCHAR(80),
      difficulty VARCHAR(80),
      status VARCHAR(30) DEFAULT 'in_progress',
      score NUMERIC,
      total_points NUMERIC,
      score_percentage NUMERIC,
      correct_count INTEGER DEFAULT 0,
      wrong_count INTEGER DEFAULT 0,
      time_spent INTEGER DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      completed_at TIMESTAMP
    )`,
  `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'in_progress'`,
  `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS exam_title VARCHAR(255)`,
  `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS exam_type VARCHAR(80)`,
  `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS difficulty VARCHAR(80)`,
  `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS exam_data JSONB`,
  `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS config JSONB`,
  `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS user_answers JSONB`,
  `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW()`,
  `ALTER TABLE saved_exams ALTER COLUMN user_answers DROP NOT NULL`,
  `ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS class_exams_taken INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS class_questions_answered INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS personal_exams_completed INTEGER NOT NULL DEFAULT 0`,
  `ALTER TABLE usage_counters ADD COLUMN IF NOT EXISTS personal_questions_answered INTEGER NOT NULL DEFAULT 0`,
];

(async () => {
  let ok = 0;
  let fail = 0;
  for (const q of stmts) {
    try {
      await db.query(q);
      ok += 1;
      console.log('OK:', q.split('\n')[0].slice(0, 90));
    } catch (e) {
      fail += 1;
      console.warn('SKIP:', e.message);
    }
  }
  console.log(`Done. ok=${ok} skipped=${fail}`);
  try { await db.pool.end(); } catch (_) {}
  process.exit(fail && ok === 0 ? 1 : 0);
})().catch((e) => {
  console.error('FATAL:', e.message);
  process.exit(1);
});
