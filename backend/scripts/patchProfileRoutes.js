#!/usr/bin/env node
/**
 * One-shot patch for production server profile routes.
 * Run from /home/azmoonik/backend:
 *   node scripts/patchProfileRoutes.js
 */
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const serverPath = path.join(root, 'server.js');
const routesPath = path.join(root, 'routes', 'authRoutes.js');
const controllerPath = path.join(root, 'controllers', 'authController.js');

function patchFile(filePath, patcher) {
  const before = fs.readFileSync(filePath, 'utf8');
  const after = patcher(before);
  if (after !== before) {
    fs.writeFileSync(filePath, after);
    console.log('UPDATED', filePath);
  } else {
    console.log('OK', filePath);
  }
}

patchFile(serverPath, (s) => {
  if (!s.includes("const authController = require('./controllers/authController');")) {
    s = s.replace(
      "const authRoutes = require('./routes/authRoutes');",
      "const authRoutes = require('./routes/authRoutes');\nconst authController = require('./controllers/authController');\nconst { authMiddleware } = require('./middleware/auth');"
    );
  }

  const block = `// مسیرهای مستقیم پروفایل قبل از authRoutes تعریف می‌شوند تا هیچ catch-all یا نسخه ناقصی باعث 404 نشود
// تمام متدهای رایج را پوشش می‌دهیم تا اگر proxy/فرانت متد را عوض کرد، Route not found نگیریم.
app.get('/api/auth/profile', authMiddleware, authController.getMe);
app.put('/api/auth/profile', authMiddleware, authController.updateProfile);
app.post('/api/auth/profile', authMiddleware, authController.updateProfile);
app.patch('/api/auth/profile', authMiddleware, authController.updateProfile);
app.put('/api/auth/change-password', authMiddleware, authController.changePassword);
app.post('/api/auth/change-password', authMiddleware, authController.changePassword);
app.patch('/api/auth/change-password', authMiddleware, authController.changePassword);

`;

  // Remove older direct profile route snippets to avoid duplicates.
  s = s.replace(/\/\/ مسیرهای مستقیم پروفایل[\s\S]*?app\.use\('\/api\/auth', authRoutes\);/, "app.use('/api/auth', authRoutes);");

  if (!s.includes("app.post('/api/auth/profile'")) {
    s = s.replace("app.use('/api/auth', authRoutes);", block + "app.use('/api/auth', authRoutes);");
  } else if (!s.includes("app.patch('/api/auth/profile'")) {
    s = s.replace("app.use('/api/auth', authRoutes);", block + "app.use('/api/auth', authRoutes);");
  }
  return s;
});

patchFile(routesPath, (s) => {
  const target = "router.get('/me', authMiddleware, authController.getMe);";
  const insert = `router.get('/me', authMiddleware, authController.getMe);

// به‌روزرسانی پروفایل و تغییر رمز
router.get('/profile', authMiddleware, authController.getMe);
router.put('/profile', authMiddleware, authController.updateProfile);
router.post('/profile', authMiddleware, authController.updateProfile);
router.patch('/profile', authMiddleware, authController.updateProfile);
router.put('/change-password', authMiddleware, authController.changePassword);
router.post('/change-password', authMiddleware, authController.changePassword);
router.patch('/change-password', authMiddleware, authController.changePassword);`;

  if (!s.includes("router.post('/profile'")) {
    if (!s.includes(target)) throw new Error('Could not find auth/me route in authRoutes.js');
    s = s.replace(target, insert);
  }
  return s;
});

const controller = require(controllerPath);
console.log('updateProfile:', typeof controller.updateProfile);
console.log('changePassword:', typeof controller.changePassword);
if (typeof controller.updateProfile !== 'function' || typeof controller.changePassword !== 'function') {
  console.error('ERROR: authController exports are incomplete. Deploy the updated authController.js first.');
  process.exit(1);
}

console.log('Profile route patch completed. Now run: pm2 restart azmoonik-backend --update-env');
