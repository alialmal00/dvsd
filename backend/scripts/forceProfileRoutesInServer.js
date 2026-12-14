#!/usr/bin/env node
/**
 * Force-register profile routes directly in server.js just before the 404 handler.
 * Run on production from /home/azmoonik/backend:
 *   node scripts/forceProfileRoutesInServer.js
 *   node -c server.js
 *   pm2 restart azmoonik-backend --update-env
 */
const fs = require('fs');
const path = require('path');

const serverPath = path.resolve(__dirname, '..', 'server.js');
let s = fs.readFileSync(serverPath, 'utf8');

if (!s.includes("const profileController = require('./controllers/profileController');")) {
  const marker = "const profileRoutes = require('./routes/profileRoutes');";
  if (s.includes(marker)) {
    s = s.replace(marker, marker + "\nconst profileController = require('./controllers/profileController');");
  } else {
    const authMarker = "const authRoutes = require('./routes/authRoutes');";
    if (!s.includes(authMarker)) throw new Error('Cannot find authRoutes import');
    s = s.replace(authMarker, authMarker + "\nconst profileController = require('./controllers/profileController');");
  }
}

if (!s.includes("FORCED_PROFILE_ROUTES")) {
  const block = `
// ============================================
// FORCED_PROFILE_ROUTES — direct profile endpoints before 404
// ============================================
app.get('/api/profile/ping', (req, res) => res.json({ success: true, source: 'FORCED_PROFILE_ROUTES' }));
app.get('/api/profile', authMiddleware, profileController.getProfile);
app.post('/api/profile', authMiddleware, profileController.updateProfile);
app.put('/api/profile', authMiddleware, profileController.updateProfile);
app.patch('/api/profile', authMiddleware, profileController.updateProfile);
app.post('/api/profile/password', authMiddleware, profileController.changePassword);
app.put('/api/profile/password', authMiddleware, profileController.changePassword);
app.patch('/api/profile/password', authMiddleware, profileController.changePassword);

app.get('/api/auth/profile/ping', (req, res) => res.json({ success: true, source: 'FORCED_PROFILE_ROUTES_AUTH' }));
app.get('/api/auth/profile', authMiddleware, profileController.getProfile);
app.post('/api/auth/profile', authMiddleware, profileController.updateProfile);
app.put('/api/auth/profile', authMiddleware, profileController.updateProfile);
app.patch('/api/auth/profile', authMiddleware, profileController.updateProfile);
app.post('/api/auth/profile/password', authMiddleware, profileController.changePassword);
app.put('/api/auth/profile/password', authMiddleware, profileController.changePassword);
app.patch('/api/auth/profile/password', authMiddleware, profileController.changePassword);

`;
  const marker = "// ============================================\n// ❌ 404 Handler";
  if (!s.includes(marker)) throw new Error('Cannot find 404 handler marker');
  s = s.replace(marker, block + marker);
}

fs.writeFileSync(serverPath, s);
console.log('server.js forced profile routes installed');
