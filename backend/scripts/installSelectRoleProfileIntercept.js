#!/usr/bin/env node
/**
 * Installs a direct /api/auth/select-role interceptor in server.js before authRoutes.
 * This is used when hosting/proxy only forwards existing /api/auth/select-role correctly.
 */
const fs = require('fs');
const path = require('path');
const serverPath = path.resolve(__dirname, '..', 'server.js');
let s = fs.readFileSync(serverPath, 'utf8');

if (!s.includes("const profileController = require('./controllers/profileController');")) {
  const marker = "const authRoutes = require('./routes/authRoutes');";
  if (!s.includes(marker)) throw new Error('authRoutes import not found');
  s = s.replace(marker, marker + "\nconst profileController = require('./controllers/profileController');");
}

if (!s.includes('DIRECT_SELECT_ROLE_PROFILE_PATCH')) {
  const marker = "app.use('/api/auth', authRoutes);";
  if (!s.includes(marker)) throw new Error('authRoutes mount not found');
  const block = `// DIRECT_SELECT_ROLE_PROFILE_PATCH\n// Save profile/change password through the already-working /api/auth/select-role path.\napp.post('/api/auth/select-role', authMiddleware, (req, res, next) => {\n  const body = req.body || {};\n  if (body.action === 'update_profile' || body.national_id || body.birth_date || body.education_level || body.school_name || body.university_name) {\n    return profileController.updateProfile(req, res, next);\n  }\n  if (body.action === 'change_password' || (body.currentPassword && body.newPassword)) {\n    return profileController.changePassword(req, res, next);\n  }\n  return next();\n});\n\n`;
  s = s.replace(marker, block + marker);
}

fs.writeFileSync(serverPath, s);
console.log('DIRECT_SELECT_ROLE_PROFILE_PATCH installed in server.js');
