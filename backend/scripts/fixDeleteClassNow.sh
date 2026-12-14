#!/usr/bin/env bash
set -euo pipefail

cd /home/azmoonik/backend

echo "==> Writing controllers/deleteClassController.js"
mkdir -p controllers
cat > controllers/deleteClassController.js <<'EOF'
const db = require('../config/db');
const logger = require('../utils/logger');

async function syncUsage(teacherId) {
  try {
    const sub = require('../services/subscriptionService');
    if (typeof sub.syncClassUsage === 'function') {
      return await sub.syncClassUsage(teacherId);
    }
  } catch (_) {}
  return 0;
}

const deleteClass = async (req, res) => {
  try {
    const classId = req.params.id;
    const teacherId = req.user && req.user.id;
    if (!teacherId) {
      return res.status(401).json({ success: false, message: 'لطفاً وارد حساب کاربری خود شوید' });
    }
    if (!/^\d+$/.test(String(classId))) {
      return res.status(404).json({ success: false, message: 'کلاس یافت نشد' });
    }

    const owned = await db.query(
      'SELECT id, teacher_id, status FROM classes WHERE id = $1',
      [classId]
    );
    if (owned.rows.length === 0) {
      return res.status(404).json({ success: false, message: 'کلاس یافت نشد' });
    }
    const row = owned.rows[0];
    const isOwner = Number(row.teacher_id) === Number(teacherId);
    const isAdmin = req.user && req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'شما مجوز حذف این کلاس را ندارید' });
    }

    const currentStatus = String(row.status || '').toLowerCase();
    if (['deleted', 'archived', 'removed'].includes(currentStatus)) {
      const classesUsed = await syncUsage(teacherId);
      return res.json({ success: true, message: 'کلاس قبلاً حذف شده است', data: { deleted: true, classes_used: classesUsed } });
    }

    try {
      await db.query("UPDATE classes SET status = 'deleted' WHERE id = $1", [classId]);
    } catch (err) {
      logger.warn('delete class status=deleted failed, fallback archived:', err.message);
      await db.query("UPDATE classes SET status = 'archived' WHERE id = $1", [classId]);
    }

    try {
      await db.query("UPDATE class_members SET status = 'removed' WHERE class_id = $1 AND status = 'active'", [classId]);
    } catch (_) {
      try {
        await db.query("UPDATE class_members SET status = 'left' WHERE class_id = $1 AND status = 'active'", [classId]);
      } catch (memberErr) {
        logger.warn('delete class members warning:', memberErr.message);
      }
    }

    const classesUsed = await syncUsage(teacherId);
    return res.json({
      success: true,
      message: 'کلاس با موفقیت حذف شد',
      data: { deleted: true, classes_used: classesUsed }
    });
  } catch (error) {
    logger.error('Delete class error:', error);
    return res.status(500).json({ success: false, message: 'خطا در حذف کلاس' });
  }
};

module.exports = { deleteClass };
EOF

echo "==> Hooking delete into existing /invite route inside classController.js"
node <<'NODE'
const fs = require('fs');
const p = 'controllers/classController.js';
let s = fs.readFileSync(p, 'utf8');
if (!s.includes('DELETE_VIA_INVITE_HOOK')) {
  const needle = 'const inviteToClass = async (req, res) => {';
  if (!s.includes(needle)) throw new Error('inviteToClass not found in classController.js');
  s = s.replace(
    needle,
    `const inviteToClass = async (req, res) => {
    // DELETE_VIA_INVITE_HOOK
    if (req.body && (req.body.action === 'delete' || req.body.delete === true)) {
        return require('./deleteClassController').deleteClass(req, res);
    }`
  );
  fs.writeFileSync(p, s);
  console.log('classController.js invite hook installed');
} else {
  console.log('classController.js invite hook already present');
}
NODE

echo "==> Patching server.js with DIRECT delete-class routes"
node <<'NODE'
const fs = require('fs');
const p = 'server.js';
let s = fs.readFileSync(p, 'utf8');

if (!s.includes("const deleteClassController = require('./controllers/deleteClassController');")) {
  if (s.includes("const classRoutes = require('./routes/classRoutes');")) {
    s = s.replace(
      "const classRoutes = require('./routes/classRoutes');",
      "const classRoutes = require('./routes/classRoutes');\nconst deleteClassController = require('./controllers/deleteClassController');"
    );
  } else {
    throw new Error('Cannot find classRoutes import in server.js');
  }
}

if (!s.includes('DIRECT_DELETE_CLASS_ROUTES_V1')) {
  const block = `
// DIRECT_DELETE_CLASS_ROUTES_V1
app.post('/api/classes/class/:id/delete', authMiddleware, deleteClassController.deleteClass);
app.delete('/api/classes/class/:id', authMiddleware, deleteClassController.deleteClass);

`;
  if (s.includes("app.use('/api/classes', classRoutes);")) {
    s = s.replace("app.use('/api/classes', classRoutes);", block + "app.use('/api/classes', classRoutes);");
  } else {
    const marker = "// ============================================\n// ❌ 404 Handler";
    if (!s.includes(marker)) throw new Error('Cannot find 404 handler marker');
    s = s.replace(marker, block + marker);
  }
}

fs.writeFileSync(p, s);
console.log('server.js patched');
NODE

echo "==> Syntax checks"
node -c controllers/deleteClassController.js
node -c controllers/classController.js
node -c server.js

echo "==> Restarting PM2"
pm2 restart azmoonik-backend --update-env

echo "==> Testing local routes"
sleep 1
echo -n "POST /invite action=delete -> "
curl -sS -o /tmp/del1 -w "%{http_code}" -X POST http://127.0.0.1:5001/api/classes/class/5/invite -H "Content-Type: application/json" -d '{"action":"delete"}'
echo
head -c 200 /tmp/del1; echo
echo -n "POST /delete -> "
curl -sS -o /tmp/del2 -w "%{http_code}" -X POST http://127.0.0.1:5001/api/classes/class/5/delete -H "Content-Type: application/json" -d '{}'
echo
head -c 200 /tmp/del2; echo

echo "==> Done. 401 = مسیر زنده است. 404 = PM2 فایل جدید را نخوانده."
