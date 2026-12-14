#!/usr/bin/env node
/**
 * Patch authController.selectRole to also handle profile update and password change.
 * This is for production servers where /api/auth/profile is not available but /api/auth/select-role exists.
 *
 * Run from /home/azmoonik/backend:
 *   node scripts/patchSelectRoleProfile.js
 *   node -c controllers/authController.js
 *   pm2 restart azmoonik-backend --update-env
 */

const fs = require('fs');
const path = require('path');

const controllerPath = path.resolve(__dirname, '..', 'controllers', 'authController.js');
let s = fs.readFileSync(controllerPath, 'utf8');

const helpers = `

// =============================================
// 👤 ستون‌ها و اعتبارسنجی پروفایل - patch
// =============================================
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
  const commonRequired = ['name', 'phone', 'national_id', 'birth_date', 'gender', 'province', 'city'];
  for (const key of commonRequired) if (!hasValue(data[key])) return false;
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
`;

// Insert helpers only if missing. If older helper exists, leave it; but missing national helper needs insert.
if (!s.includes('isValidNationalId') || !s.includes('ensureProfileColumns')) {
  const marker = 'const CODE_EXPIRY_MINUTES = 15;';
  if (!s.includes(marker)) throw new Error('Cannot find CODE_EXPIRY_MINUTES marker');
  s = s.replace(marker, marker + helpers);
}

const newSelectRole = `const selectRole = async (req, res) => {
  try {
    await ensureProfileColumns();

    const userId = req.user.id;
    const body = req.body || {};
    const requestedRole = body.role;

    const currentUserR = await db.query(
      \`SELECT id, name, phone, email, role, role_selected, avatar,
              national_id, birth_date, gender, parent_phone,
              education_level, grade, field_of_study, school_name, university_name,
              province, city, address, postal_code, bio
       FROM users WHERE id = $1\`,
      [userId]
    );

    if (currentUserR.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'کاربر یافت نشد' });
    }

    const currentUser = currentUserR.rows[0];

    // تغییر رمز از مسیر موجود /auth/select-role
    if (body.action === 'change_password' || (body.currentPassword && body.newPassword)) {
      const { currentPassword, newPassword } = body;
      if (!currentPassword || !newPassword) {
        return res.status(400).json({ success: false, message: 'رمز فعلی و رمز جدید الزامی است' });
      }
      if (String(newPassword).length < 8) {
        return res.status(400).json({ success: false, message: 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد' });
      }
      const passR = await db.query('SELECT password FROM users WHERE id = $1', [userId]);
      if (passR.rows.length === 0) {
        return res.status(404).json({ success: false, message: 'کاربر یافت نشد' });
      }
      const isValid = await bcrypt.compare(currentPassword, passR.rows[0].password);
      if (!isValid) {
        return res.status(400).json({ success: false, message: 'رمز عبور فعلی اشتباه است' });
      }
      const salt = await bcrypt.genSalt(10);
      const hashedPassword = await bcrypt.hash(newPassword, salt);
      await db.query('UPDATE users SET password = $1, updated_at = NOW() WHERE id = $2', [hashedPassword, userId]);
      return res.json({ success: true, message: 'رمز عبور با موفقیت تغییر کرد' });
    }

    const role = requestedRole || currentUser.role || req.user.role || 'student';
    const validRoles = ['student', 'teacher', 'university'];
    if (!validRoles.includes(role)) {
      return res.status(400).json({ success: false, message: 'نقش نامعتبر است' });
    }

    const hasProfilePayload = body.action === 'update_profile' || [
      'name', 'email', 'avatar', 'national_id', 'birth_date', 'gender', 'parent_phone',
      'education_level', 'grade', 'field_of_study', 'school_name', 'university_name',
      'province', 'city', 'address', 'postal_code', 'bio'
    ].some(k => Object.prototype.hasOwnProperty.call(body, k));

    const cleanEmail = body.email ? String(body.email).trim().toLowerCase() : (currentUser.email || null);
    if (cleanEmail && !/^\\S+@\\S+\\.\\S+$/.test(cleanEmail)) {
      return res.status(400).json({ success: false, message: 'ایمیل وارد شده معتبر نیست' });
    }
    if (body.national_id && !isValidNationalId(body.national_id)) {
      return res.status(400).json({ success: false, message: 'کد ملی باید ۱۰ رقم باشد' });
    }
    if (body.parent_phone && !isValidIranPhone(body.parent_phone)) {
      return res.status(400).json({ success: false, message: 'شماره ولی/همراه باید با 09 شروع شود و 11 رقم باشد' });
    }

    const profileData = {
      name: body.name ? String(body.name).trim() : currentUser.name,
      phone: currentUser.phone,
      role,
      email: cleanEmail,
      avatar: body.avatar || currentUser.avatar || null,
      national_id: body.national_id ? String(body.national_id).trim() : (currentUser.national_id || null),
      birth_date: body.birth_date || currentUser.birth_date || null,
      gender: body.gender || currentUser.gender || null,
      parent_phone: body.parent_phone ? String(body.parent_phone).trim() : (currentUser.parent_phone || null),
      education_level: body.education_level || currentUser.education_level || null,
      grade: body.grade || currentUser.grade || null,
      field_of_study: body.field_of_study || currentUser.field_of_study || null,
      school_name: body.school_name || currentUser.school_name || null,
      university_name: body.university_name || currentUser.university_name || null,
      province: body.province || currentUser.province || null,
      city: body.city || currentUser.city || null,
      address: body.address || currentUser.address || null,
      postal_code: body.postal_code || currentUser.postal_code || null,
      bio: body.bio || currentUser.bio || null,
    };

    if (!profileData.name || String(profileData.name).trim().length < 2) {
      return res.status(400).json({ success: false, message: 'نام و نام خانوادگی معتبر وارد کنید' });
    }

    const completed = computeProfileCompleted(profileData);

    const updatedUser = await db.query(
      \`UPDATE users SET
         role = $1,
         role_selected = true,
         name = $2,
         email = $3,
         avatar = $4,
         national_id = $5,
         birth_date = $6,
         gender = $7,
         parent_phone = $8,
         education_level = $9,
         grade = $10,
         field_of_study = $11,
         school_name = $12,
         university_name = $13,
         province = $14,
         city = $15,
         address = $16,
         postal_code = $17,
         bio = $18,
         profile_completed = $19,
         profile_completed_at = CASE WHEN $19 = true THEN COALESCE(profile_completed_at, NOW()) ELSE NULL END,
         updated_at = NOW()
       WHERE id = $20
       RETURNING id, name, phone, email, role, role_selected, avatar, is_active, is_verified, created_at,
                 national_id, birth_date, gender, parent_phone, education_level, grade,
                 field_of_study, school_name, university_name, province, city, address,
                 postal_code, bio, profile_completed, profile_completed_at\`,
      [
        role,
        profileData.name,
        profileData.email,
        profileData.avatar,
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

    const user = updatedUser.rows[0];

    if (!hasProfilePayload && requestedRole) {
      try { await activateFreePlan(userId, role); } catch (_) {}
    }

    const newToken = generateToken(user);
    setTokenCookie(res, newToken);

    res.json({
      success: true,
      message: hasProfilePayload
        ? (completed ? 'پروفایل شما کامل و ذخیره شد' : 'اطلاعات ذخیره شد؛ برای تکمیل پروفایل موارد ضروری را کامل کنید')
        : 'نقش کاربری با موفقیت انتخاب شد',
      data: {
        user,
        profile_saved: !!hasProfilePayload,
        profile_completed: !!user.profile_completed,
        received_action: body.action || null
      }
    });
  } catch (error) {
    logger.error('Select role/profile update error:', error);
    res.status(500).json({
      success: false,
      message: 'خطا در ذخیره اطلاعات: ' + error.message
    });
  }
};`;

const start = s.indexOf('const selectRole = async');
if (start === -1) throw new Error('Cannot find selectRole function');
const exportMarker = s.indexOf('\n// =============================================\n// 📤', start);
if (exportMarker === -1) throw new Error('Cannot find export marker after selectRole');
s = s.slice(0, start) + newSelectRole + '\n\n' + s.slice(exportMarker);

fs.writeFileSync(controllerPath, s);
console.log('UPDATED', controllerPath);
console.log('Now run: node -c controllers/authController.js && pm2 restart azmoonik-backend --update-env');
