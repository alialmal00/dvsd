#!/usr/bin/env node
/**
 * روی سرور اجرا شود:
 *   cd /home/azmoonik/backend
 *   node scripts/injectClassDelete.js
 *   pm2 restart azmoonik-backend
 *
 * این اسکریپت فایل فعلی classController.js را خراب نمی‌کند؛
 * فقط به ابتدای inviteToClass منطق حذف کلاس را اضافه می‌کند.
 */
const fs = require('fs');
const path = require('path');

const file = path.resolve(process.cwd(), 'controllers/classController.js');
if (!fs.existsSync(file)) {
  console.error('Not found:', file);
  process.exit(1);
}

let source = fs.readFileSync(file, 'utf8');
if (source.includes('AZMUNIK_INLINE_DELETE_CLASS')) {
  console.log('Delete hook already installed');
  process.exit(0);
}

const hook = `    // AZMUNIK_INLINE_DELETE_CLASS
    if (req.body && (req.body.action === 'delete' || req.body.delete === true)) {
        try {
            const classId = req.params.id;
            const teacherId = req.user && req.user.id;
            if (!teacherId) {
                return res.status(401).json({ success: false, message: 'لطفاً وارد حساب کاربری خود شوید' });
            }
            const owned = await db.query('SELECT id, teacher_id, status FROM classes WHERE id = $1', [classId]);
            if (!owned.rows[0]) {
                return res.status(404).json({ success: false, message: 'کلاس یافت نشد' });
            }
            if (Number(owned.rows[0].teacher_id) !== Number(teacherId) && req.user.role !== 'admin') {
                return res.status(403).json({ success: false, message: 'شما مجوز حذف این کلاس را ندارید' });
            }
            try {
                await db.query("UPDATE classes SET status = 'deleted' WHERE id = $1", [classId]);
            } catch (e1) {
                await db.query("UPDATE classes SET status = 'archived' WHERE id = $1", [classId]);
            }
            try {
                await db.query("UPDATE class_members SET status = 'removed' WHERE class_id = $1 AND status = 'active'", [classId]);
            } catch (e2) {}
            return res.json({ success: true, message: 'کلاس با موفقیت حذف شد', data: { deleted: true } });
        } catch (e) {
            return res.status(500).json({ success: false, message: 'خطا در حذف کلاس' });
        }
    }
`;

const patterns = [
  'const inviteToClass = async (req, res) => {\n    try {',
  'const inviteToClass = async (req, res) => {\r\n    try {',
  'const inviteToClass = async (req, res) => {',
];

let patched = false;
for (const needle of patterns) {
  if (source.includes(needle)) {
    if (needle.endsWith('try {')) {
      source = source.replace(needle, `const inviteToClass = async (req, res) => {\n${hook}\n    try {`);
    } else {
      source = source.replace(needle, `const inviteToClass = async (req, res) => {\n${hook}`);
    }
    patched = true;
    break;
  }
}

if (!patched) {
  console.error('inviteToClass function not found in classController.js');
  process.exit(1);
}

fs.writeFileSync(file, source);
console.log('Patched', file);
console.log('Next: pm2 restart azmoonik-backend');
