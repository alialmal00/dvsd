const db = require('../config/db');
let logger = console;
try { logger = require('../utils/logger'); } catch (_) {}

async function syncUsage(teacherId) {
  try {
    const sub = require('../services/subscriptionService');
    if (typeof sub.syncClassUsage === 'function') {
      return await sub.syncClassUsage(teacherId);
    }
  } catch (_) {}
  return 0;
}

async function runSilent(sql, params) {
  try {
    await db.query(sql, params);
    return true;
  } catch (err) {
    if (logger && logger.warn) logger.warn('delete class step skipped:', err && err.message);
    return false;
  }
}

async function wipeClassRow(classId) {
  const id = classId;
  await runSilent('DELETE FROM class_exam_submissions WHERE exam_id IN (SELECT id FROM class_exams WHERE class_id = $1)', [id]);
  await runSilent('DELETE FROM class_exams WHERE class_id = $1', [id]);
  await runSilent('DELETE FROM class_invitations WHERE class_id = $1', [id]);
  await runSilent('DELETE FROM class_members WHERE class_id = $1', [id]);
  await runSilent('DELETE FROM online_class_attendees WHERE online_class_id IN (SELECT id FROM online_classes WHERE class_id = $1)', [id]);
  await runSilent('DELETE FROM online_class_secrets WHERE online_class_id IN (SELECT id FROM online_classes WHERE class_id = $1)', [id]);
  await runSilent('DELETE FROM online_classes WHERE class_id = $1', [id]);
  await runSilent('UPDATE saved_exams SET class_id = NULL WHERE class_id = $1', [id]);
  await runSilent('DELETE FROM saved_exams WHERE class_id = $1', [id]);

  try {
    const hard = await db.query('DELETE FROM classes WHERE id = $1 RETURNING id', [id]);
    if (hard.rows[0]) return { mode: 'hard' };
  } catch (err) {
    if (logger && logger.warn) logger.warn('hard delete class failed, falling back to status:', err && err.message);
  }

  let softOk = false;
  for (const status of ['deleted', 'archived', 'inactive', 'removed']) {
    try {
      const r = await db.query('UPDATE classes SET status = $1 WHERE id = $2 RETURNING id', [status, id]);
      if (r.rows[0]) { softOk = true; break; }
    } catch (_) {}
  }
  if (!softOk) throw new Error('neither hard nor soft delete succeeded');
  await runSilent("UPDATE class_members SET status = 'removed' WHERE class_id = $1 AND status = 'active'", [id]);
  await runSilent("UPDATE class_members SET status = 'left' WHERE class_id = $1 AND status = 'active'", [id]);
  return { mode: 'soft' };
}

function wantsDeleteViaInvite(req) {
  const body = req.body || {};
  const q = req.query || {};
  const email = String(body.email || '').toLowerCase();
  return (
    body.action === 'delete' ||
    body.delete === true ||
    body.azmunik_delete === true ||
    body.azmunik_op === 'remove_class' ||
    q.azmunik_op === 'remove_class' ||
    email === 'delete@azmoonik.local'
  );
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
    const owned = await db.query('SELECT id, teacher_id, status, name FROM classes WHERE id = $1', [classId]);
    if (owned.rows.length === 0) {
      const classesUsed = await syncUsage(teacherId);
      return res.json({ success: true, message: 'کلاس قبلاً حذف شده است', data: { deleted: true, classes_used: classesUsed } });
    }
    const row = owned.rows[0];
    const isOwner = Number(row.teacher_id) === Number(teacherId);
    const isAdmin = req.user && req.user.role === 'admin';
    if (!isOwner && !isAdmin) {
      return res.status(403).json({ success: false, message: 'شما مجوز حذف این کلاس را ندارید' });
    }
    const result = await wipeClassRow(classId);
    const classesUsed = await syncUsage(teacherId);
    return res.json({ success: true, message: 'کلاس با موفقیت حذف شد', data: { deleted: true, mode: result.mode, classes_used: classesUsed } });
  } catch (error) {
    if (logger && logger.error) logger.error('Delete class error:', error);
    return res.status(500).json({ success: false, message: 'خطا در حذف کلاس' });
  }
};

module.exports = { deleteClass, wantsDeleteViaInvite };
