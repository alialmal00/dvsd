#!/usr/bin/env node
/**
 * Installs/repairs the standalone profile module on the production backend.
 * Run from /home/azmoonik/backend:
 *   node scripts/installProfileFeature.js
 *   node -c server.js && node -c controllers/profileController.js && node -c routes/profileRoutes.js
 *   pm2 restart azmoonik-backend --update-env
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const controllerPath = path.join(root, 'controllers', 'profileController.js');
const routesPath = path.join(root, 'routes', 'profileRoutes.js');
const serverPath = path.join(root, 'server.js');

const controllerContent = `// controllers/profileController.js
const db = require('../config/db');
const bcrypt = require('bcryptjs');
const logger = require('../utils/logger');

let _profileColumnsEnsured = false;
const ensureProfileColumns = async () => {
  if (_profileColumnsEnsured) return;
  const columns = [
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS email VARCHAR(255)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS avatar TEXT\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS national_id VARCHAR(20)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS birth_date DATE\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS gender VARCHAR(20)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS parent_phone VARCHAR(20)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS education_level VARCHAR(50)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS grade VARCHAR(50)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS field_of_study VARCHAR(120)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS school_name VARCHAR(200)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS university_name VARCHAR(200)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS province VARCHAR(100)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS city VARCHAR(100)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS address TEXT\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS postal_code VARCHAR(20)\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS bio TEXT\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_completed BOOLEAN DEFAULT false\`,
    \`ALTER TABLE users ADD COLUMN IF NOT EXISTS profile_completed_at TIMESTAMP\`
  ];
  for (const q of columns) await db.query(q);
  _profileColumnsEnsured = true;
};

const hasValue = (v) => v !== undefined && v !== null && String(v).trim() !== '';
const isValidNationalId = (v) => /^\\d{10}$/.test(String(v || '').trim());
const isValidIranPhone = (v) => /^09\\d{9}$/.test(String(v || '').trim());
const computeProfileCompleted = (data = {}) => {
  const common = ['name', 'phone', 'national_id', 'birth_date', 'gender', 'province', 'city'];
  for (const k of common) if (!hasValue(data[k])) return false;
  if (!isValidNationalId(data.national_id)) return false;
  if (data.role === 'student') {
    if (!hasValue(data.education_level) || !hasValue(data.grade) || !hasValue(data.school_name)) return false;
    if (data.education_level === 'high_school' && !hasValue(data.field_of_study)) return false;
    if (hasValue(data.parent_phone) && !isValidIranPhone(data.parent_phone)) return false;
    return true;
  }
  if (data.role === 'university') return !!(hasValue(data.grade) && hasValue(data.field_of_study) && hasValue(data.university_name));
  if (data.role === 'teacher') return !!(hasValue(data.field_of_study) && hasValue(data.school_name));
  return true;
};

const selectUserFields = \`
  id, name, phone, email, role, role_selected, avatar, is_active, is_verified, created_at, updated_at,
  national_id, birth_date, gender, parent_phone, education_level, grade, field_of_study,
  school_name, university_name, province, city, address, postal_code, bio,
  profile_completed, profile_completed_at
\`;

const getProfile = async (req, res) => {
  try {
    await ensureProfileColumns();
    const result = await db.query(\`SELECT \${selectUserFields} FROM users WHERE id = $1\`, [req.user.id]);
    if (result.rows.length === 0) return res.status(404).json({ success: false, message: 'کاربر یافت نشد' });
    return res.json({ success: true, data: { user: result.rows[0], source: 'PROFILE_CONTROLLER' } });
  } catch (error) {
    logger.error('Get profile error:', error);
    return res.status(500).json({ success: false, message: 'خطا در دریافت پروفایل: ' + error.message });
  }
};

const updateProfile = async (req, res) => {
  try {
    await ensureProfileColumns();
    const userId = req.user.id;
    const body = req.body || {};
    const currentResult = await db.query('SELECT * FROM users WHERE id = $1', [userId]);
    if (currentResult.rows.length === 0) return res.status(404).json({ success: false, message: 'کاربر یافت نشد' });
    const current = currentResult.rows[0];
    const role = body.role || current.role || req.user.role || 'student';
    if (!['student', 'teacher', 'university'].includes(role)) return res.status(400).json({ success: false, message: 'نقش نامعتبر است' });

    const cleanEmail = body.email ? String(body.email).trim().toLowerCase() : null;
    if (cleanEmail && !/^\\S+@\\S+\\.\\S+$/.test(cleanEmail)) return res.status(400).json({ success: false, message: 'ایمیل وارد شده معتبر نیست' });
    if (body.national_id && !isValidNationalId(body.national_id)) return res.status(400).json({ success: false, message: 'کد ملی باید ۱۰ رقم باشد' });
    if (body.parent_phone && !isValidIranPhone(body.parent_phone)) return res.status(400).json({ success: false, message: 'شماره ولی/همراه باید با 09 شروع شود و 11 رقم باشد' });

    const profile = {
      name: body.name ? String(body.name).trim() : current.name,
      phone: current.phone,
      role,
      email: cleanEmail,
      avatar: body.avatar || current.avatar || null,
      national_id: body.national_id ? String(body.national_id).trim() : null,
      birth_date: body.birth_date || null,
      gender: body.gender || null,
      parent_phone: body.parent_phone ? String(body.parent_phone).trim() : null,
      education_level: body.education_level || null,
      grade: body.grade || null,
      field_of_study: body.field_of_study || null,
      school_name: body.school_name || null,
      university_name: body.university_name || null,
      province: body.province || null,
      city: body.city || null,
      address: body.address || null,
      postal_code: body.postal_code || null,
      bio: body.bio || null
    };
    if (!profile.name || profile.name.length < 2) return res.status(400).json({ success: false, message: 'نام و نام خانوادگی معتبر وارد کنید' });
    const completed = computeProfileCompleted(profile);

    const result = await db.query(
      \`UPDATE users SET
         name = $1, email = $2, avatar = $3, national_id = $4, birth_date = $5,
         gender = $6, parent_phone = $7, education_level = $8, grade = $9,
         field_of_study = $10, school_name = $11, university_name = $12,
         province = $13, city = $14, address = $15, postal_code = $16, bio = $17,
         profile_completed = $18,
         profile_completed_at = CASE WHEN $18 = true THEN COALESCE(profile_completed_at, NOW()) ELSE NULL END,
         updated_at = NOW()
       WHERE id = $19
       RETURNING \${selectUserFields}\`,
      [profile.name, profile.email, profile.avatar, profile.national_id, profile.birth_date, profile.gender,
       profile.parent_phone, profile.education_level, profile.grade, profile.field_of_study, profile.school_name,
       profile.university_name, profile.province, profile.city, profile.address, profile.postal_code,
       profile.bio, completed, userId]
    );

    return res.json({
      success: true,
      message: completed ? 'پروفایل شما کامل و ذخیره شد' : 'اطلاعات ذخیره شد؛ برای تکمیل پروفایل موارد ضروری را کامل کنید',
      data: { user: result.rows[0], profile_saved: true, profile_completed: !!result.rows[0].profile_completed, source: 'PROFILE_CONTROLLER' }
    });
  } catch (error) {
    logger.error('Update profile error:', error);
    return res.status(500).json({ success: false, message: 'خطا در ذخیره پروفایل: ' + error.message });
  }
};

const changePassword = async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (!currentPassword || !newPassword) return res.status(400).json({ success: false, message: 'رمز فعلی و رمز جدید الزامی است' });
    if (String(newPassword).length < 8) return res.status(400).json({ success: false, message: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد' });
    const userResult = await db.query('SELECT password FROM users WHERE id = $1', [req.user.id]);
    if (userResult.rows.length === 0) return res.status(404).json({ success: false, message: 'کاربر یافت نشد' });
    const ok = await bcrypt.compare(currentPassword, userResult.rows[0].password);
    if (!ok) return res.status(400).json({ success: false, message: 'رمز عبور فعلی اشتباه است' });
    const salt = await bcrypt.genSalt(10);
    const hashed = await bcrypt.hash(newPassword, salt);
    await db.query('UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2', [hashed, req.user.id]);
    return res.json({ success: true, message: 'رمز عبور با موفقیت تغییر کرد', data: { source: 'PROFILE_CONTROLLER' } });
  } catch (error) {
    logger.error('Change password error:', error);
    return res.status(500).json({ success: false, message: 'خطا در تغییر رمز عبور: ' + error.message });
  }
};

module.exports = { getProfile, updateProfile, changePassword, ensureProfileColumns };
`;

const routesContent = `// routes/profileRoutes.js
const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const profileController = require('../controllers/profileController');

router.use(authMiddleware);
router.get('/', profileController.getProfile);
router.put('/', profileController.updateProfile);
router.post('/', profileController.updateProfile);
router.patch('/', profileController.updateProfile);
router.put('/password', profileController.changePassword);
router.post('/password', profileController.changePassword);
router.patch('/password', profileController.changePassword);
module.exports = router;
`;

fs.mkdirSync(path.dirname(controllerPath), { recursive: true });
fs.mkdirSync(path.dirname(routesPath), { recursive: true });
fs.writeFileSync(controllerPath, controllerContent);
fs.writeFileSync(routesPath, routesContent);
console.log('WROTE', controllerPath);
console.log('WROTE', routesPath);

let server = fs.readFileSync(serverPath, 'utf8');
if (!server.includes("const profileRoutes = require('./routes/profileRoutes');")) {
  server = server.replace(
    "const subscriptionRoutes = require('./routes/subscriptionRoutes');",
    "const subscriptionRoutes = require('./routes/subscriptionRoutes');\nconst profileRoutes = require('./routes/profileRoutes');"
  );
}
if (!server.includes("app.use('/api/profile', profileRoutes);")) {
  server = server.replace(
    "app.use('/api/subscription', subscriptionRoutes);",
    "app.use('/api/subscription', subscriptionRoutes);\napp.use('/api/profile', profileRoutes);"
  );
}
fs.writeFileSync(serverPath, server);
console.log('PATCHED', serverPath);
console.log('Done. Run syntax checks and restart PM2.');
