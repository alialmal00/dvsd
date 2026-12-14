#!/usr/bin/env bash
set -euo pipefail
cd /home/azmoonik/backend

python3 - <<'PY'
from pathlib import Path
p = Path('controllers/classController.js')
s = p.read_text()
if 'AZMUNIK_INLINE_DELETE_CLASS' in s:
    print('already patched')
    raise SystemExit(0)
hook = '''    // AZMUNIK_INLINE_DELETE_CLASS
    if (req.body && (req.body.action === 'delete' || req.body.delete === true || req.body.azmunik_delete === true)) {
        try {
            const classId = req.params.id;
            const teacherId = req.user.id;
            const owned = await db.query('SELECT id, teacher_id FROM classes WHERE id = $1 AND teacher_id = $2', [classId, teacherId]);
            if (!owned.rows[0]) return res.status(404).json({ success: false, message: 'کلاس یافت نشد' });
            try { await db.query("UPDATE classes SET status = 'deleted' WHERE id = $1", [classId]); }
            catch (e1) { await db.query("UPDATE classes SET status = 'archived' WHERE id = $1", [classId]); }
            try { await db.query("UPDATE class_members SET status = 'removed' WHERE class_id = $1 AND status = 'active'", [classId]); } catch (e2) {}
            return res.json({ success: true, message: 'کلاس با موفقیت حذف شد', data: { deleted: true } });
        } catch (e) {
            return res.status(500).json({ success: false, message: 'خطا در حذف کلاس' });
        }
    }
'''
import re
m = re.search(r'const inviteToClass = async \(req, res\) => \{', s)
if not m:
    raise SystemExit('inviteToClass not found in controllers/classController.js')
insert_at = m.end()
s = s[:insert_at] + '\n' + hook + s[insert_at:]
p.write_text(s)
print('patched', p)
PY

node -c controllers/classController.js
echo syntax OK

if command -v pm2 >/dev/null 2>&1; then
  pm2 restart azmoonik-backend --update-env || pm2 restart all
else
  echo 'pm2 not found; restart Node.js app from cPanel'
fi
echo DONE
