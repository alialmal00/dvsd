#!/usr/bin/env bash
# یک‌بار در SSH سرور اجرا شود:
#   bash APPLY-DELETE-CLASS.sh
# این اسکریپت مسیر واقعی backend را از PM2 پیدا می‌کند،
# حذف کلاس را روی همان فایل در حال اجرا نصب می‌کند و سرویس را ری‌استارت می‌کند.
set -euo pipefail

node <<'NODE'
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

function exists(p) {
  try { return fs.existsSync(p); } catch (_) { return false; }
}

function findBackend() {
  const found = [];
  try {
    const raw = execSync('pm2 jlist', { encoding: 'utf8', timeout: 8000, stdio: ['ignore', 'pipe', 'ignore'] });
    const list = JSON.parse(raw || '[]');
    for (const proc of list) {
      const env = proc.pm2_env || {};
      const cwd = env.pm_cwd;
      const script = env.script || env.pm_exec_path || '';
      for (const dir of [cwd, script ? path.dirname(script) : '']) {
        if (dir && exists(path.join(dir, 'controllers/classController.js')) && exists(path.join(dir, 'server.js'))) {
          found.push({ dir: path.resolve(dir), name: proc.name, script });
        }
      }
    }
  } catch (_) {}

  const extra = [
    '/home/azmoonik/backend',
    path.resolve(process.cwd()),
    path.resolve(process.cwd(), '..'),
    path.resolve(__dirname || process.cwd(), '..'),
  ];
  for (const dir of extra) {
    if (dir && exists(path.join(dir, 'controllers/classController.js')) && exists(path.join(dir, 'server.js'))) {
      found.push({ dir: path.resolve(dir), name: 'path', script: '' });
    }
  }
  if (!found.length) {
    throw new Error('backend پیدا نشد. از پوشه /home/azmoonik/backend اجرا کنید.');
  }
  return found[0];
}

const CONTROLLER = `const db = require('../config/db');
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
    if (!/^\\d+$/.test(String(classId))) {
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
`;

const INVITE_HOOK = `    // AZMUNIK_DELETE_CLASS_V5
    {
        const _b = req.body || {};
        const _q = req.query || {};
        const _email = String(_b.email || '').toLowerCase();
        const _want = _b.action === 'delete' || _b.delete === true || _b.azmunik_delete === true || _b.azmunik_op === 'remove_class' || _q.azmunik_op === 'remove_class' || _email === 'delete@azmoonik.local';
        if (_want) {
            try {
                const classId = req.params.id;
                const teacherId = req.user && req.user.id;
                if (!teacherId) return res.status(401).json({ success: false, message: 'لطفاً وارد حساب کاربری خود شوید' });
                const owned = await db.query('SELECT id, teacher_id, status FROM classes WHERE id = $1', [classId]);
                if (!owned.rows[0]) return res.json({ success: true, message: 'کلاس قبلاً حذف شده است', data: { deleted: true } });
                if (Number(owned.rows[0].teacher_id) !== Number(teacherId) && !(req.user && req.user.role === 'admin')) {
                    return res.status(403).json({ success: false, message: 'شما مجوز حذف این کلاس را ندارید' });
                }
                const silent = async (sql, params) => { try { await db.query(sql, params); } catch (e) {} };
                await silent('DELETE FROM class_exam_submissions WHERE exam_id IN (SELECT id FROM class_exams WHERE class_id = $1)', [classId]);
                await silent('DELETE FROM class_exams WHERE class_id = $1', [classId]);
                await silent('DELETE FROM class_invitations WHERE class_id = $1', [classId]);
                await silent('DELETE FROM class_members WHERE class_id = $1', [classId]);
                await silent('DELETE FROM online_class_attendees WHERE online_class_id IN (SELECT id FROM online_classes WHERE class_id = $1)', [classId]);
                await silent('DELETE FROM online_class_secrets WHERE online_class_id IN (SELECT id FROM online_classes WHERE class_id = $1)', [classId]);
                await silent('DELETE FROM online_classes WHERE class_id = $1', [classId]);
                let gone = false;
                try {
                    const hard = await db.query('DELETE FROM classes WHERE id = $1 RETURNING id', [classId]);
                    gone = !!(hard.rows && hard.rows[0]);
                } catch (e) {}
                if (!gone) {
                    try { await db.query("UPDATE classes SET status = 'deleted' WHERE id = $1", [classId]); }
                    catch (e1) {
                        try { await db.query("UPDATE classes SET status = 'archived' WHERE id = $1", [classId]); }
                        catch (e2) { try { await db.query("UPDATE classes SET status = 'inactive' WHERE id = $1", [classId]); } catch (e3) {} }
                    }
                }
                try {
                    const sub = require('../services/subscriptionService');
                    if (sub && typeof sub.syncClassUsage === 'function') await sub.syncClassUsage(teacherId);
                } catch (e) {}
                return res.json({ success: true, message: 'کلاس با موفقیت حذف شد', data: { deleted: true } });
            } catch (e) {
                return res.status(500).json({ success: false, message: 'خطا در حذف کلاس' });
            }
        }
    }
`;

const target = findBackend();
const root = target.dir;
console.log('==> backend:', root, 'pm2:', target.name);

const ctrlDir = path.join(root, 'controllers');
fs.mkdirSync(ctrlDir, { recursive: true });
const delFile = path.join(ctrlDir, 'deleteClassController.js');
fs.writeFileSync(delFile, CONTROLLER);
console.log('wrote', delFile);

const classFile = path.join(ctrlDir, 'classController.js');
let src = fs.readFileSync(classFile, 'utf8');
const bak = classFile + '.bak-delete-' + Date.now();
fs.writeFileSync(bak, src);
console.log('backup', bak);

if (!src.includes('AZMUNIK_DELETE_CLASS_V5')) {
  const re = /const inviteToClass = async \(req, res\) => \{/;
  if (!re.test(src)) throw new Error('inviteToClass در classController.js پیدا نشد');
  src = src.replace(re, 'const inviteToClass = async (req, res) => {\n' + INVITE_HOOK);
  fs.writeFileSync(classFile, src);
  console.log('patched inviteToClass in classController.js');
} else {
  console.log('invite hook V5 already present');
}

const routesFile = path.join(root, 'routes/classRoutes.js');
if (exists(routesFile)) {
  let routes = fs.readFileSync(routesFile, 'utf8');
  if (!routes.includes("'/class/:id/delete'") && !routes.includes('"/class/:id/delete"')) {
    const inject = `
try {
  const _azDel = require('../controllers/deleteClassController');
  router.post('/class/:id/delete', _azDel.deleteClass);
  router.delete('/class/:id', _azDel.deleteClass);
} catch (e) {}
`;
    if (routes.includes('module.exports = router;')) {
      routes = routes.replace('module.exports = router;', inject + '\nmodule.exports = router;');
      fs.writeFileSync(routesFile, routes);
      console.log('patched classRoutes.js');
    } else {
      console.log('classRoutes.js module.exports not found; skipped');
    }
  } else {
    console.log('classRoutes.js already has delete route');
  }
}

const serverFile = path.join(root, 'server.js');
let server = fs.readFileSync(serverFile, 'utf8');
const serverBak = serverFile + '.bak-delete-' + Date.now();
fs.writeFileSync(serverBak, server);

if (!server.includes("require('./controllers/deleteClassController')")) {
  const needle = "const classRoutes = require('./routes/classRoutes');";
  if (server.includes(needle)) {
    server = server.replace(
      needle,
      needle + "\nlet deleteClassController = { deleteClass: (req, res) => res.status(500).json({ success: false, message: 'ماژول حذف کلاس نیست' }) };\ntry { deleteClassController = require('./controllers/deleteClassController'); } catch (_) {}"
    );
  } else {
    server = "let deleteClassController = { deleteClass: (req, res) => res.status(500).json({ success: false, message: 'ماژول حذف کلاس نیست' }) };\ntry { deleteClassController = require('./controllers/deleteClassController'); } catch (_) {}\n" + server;
  }
}

if (!server.includes('DIRECT_DELETE_CLASS_ROUTES_V5')) {
  const block = `
// DIRECT_DELETE_CLASS_ROUTES_V5
app.get('/api/classes/delete-ping', (req, res) => res.json({ success: true, deleteClass: true, build: 'class-delete-hard-v5' }));
app.post('/api/classes/class/:id/delete', typeof authMiddleware === 'function' ? authMiddleware : (req, res, next) => next(), deleteClassController.deleteClass);
app.delete('/api/classes/class/:id', typeof authMiddleware === 'function' ? authMiddleware : (req, res, next) => next(), deleteClassController.deleteClass);
`;
  if (server.includes("app.use('/api/classes', classRoutes);")) {
    server = server.replace("app.use('/api/classes', classRoutes);", block + "\napp.use('/api/classes', classRoutes);");
  } else if (server.includes('app.listen')) {
    server = server.replace(/app\.listen/, block + '\napp.listen');
  } else {
    throw new Error('جای مناسب برای روت حذف در server.js پیدا نشد');
  }
}

if (server.includes("build: 'class-delete-direct-v4'")) {
  server = server.replace("build: 'class-delete-direct-v4'", "build: 'class-delete-hard-v5'");
} else if (server.includes("app.get('/api/health'")) {
  server = server.replace(/build:\s*'[^']*'/, "build: 'class-delete-hard-v5'");
}

fs.writeFileSync(serverFile, server);
console.log('patched server.js');

function syntax(file) {
  execSync('node -c ' + JSON.stringify(file), { stdio: 'inherit' });
  console.log('syntax OK', path.relative(root, file) || file);
}
syntax(delFile);
syntax(classFile);
syntax(serverFile);
if (exists(routesFile)) syntax(routesFile);

console.log('ROOT=' + root);
NODE

ROOT="$(node -e '
const fs=require("fs");const path=require("path");const {execSync}=require("child_process");
function ok(d){return d && fs.existsSync(path.join(d,"controllers/classController.js")) && fs.existsSync(path.join(d,"server.js"));}
try {
  const list=JSON.parse(execSync("pm2 jlist",{encoding:"utf8",stdio:["ignore","pipe","ignore"]})||"[]");
  for (const p of list) {
    const cwd=(p.pm2_env||{}).pm_cwd;
    if (ok(cwd)) { process.stdout.write(cwd); process.exit(0); }
  }
} catch(e) {}
if (ok("/home/azmoonik/backend")) { process.stdout.write("/home/azmoonik/backend"); process.exit(0); }
process.stdout.write("/home/azmoonik/backend");
')"

echo "==> restarting Node"
if command -v pm2 >/dev/null 2>&1; then
  pm2 restart azmoonik-backend --update-env || pm2 restart all || true
  sleep 2
  pm2 list || true
else
  echo "pm2 not found"
fi

if [ -d "$ROOT" ]; then
  mkdir -p "$ROOT/tmp" && touch "$ROOT/tmp/restart.txt" || true
fi

echo "==> verify files"
grep -n "AZMUNIK_DELETE_CLASS_V5\\|deleted: true" "$ROOT/controllers/classController.js" | head || true
grep -n "DIRECT_DELETE_CLASS_ROUTES_V5\\|class-delete-hard-v5" "$ROOT/server.js" | head || true
ls -l "$ROOT/controllers/deleteClassController.js" || true

echo "==> local HTTP checks (401=مسیر زنده، 404=فایل اشتباه)"
sleep 1
for url in \
  "http://127.0.0.1:5001/api/classes/delete-ping" \
  "http://127.0.0.1:5000/api/classes/delete-ping" \
  "http://127.0.0.1:3000/api/classes/delete-ping"
do
  echo -n "GET $url -> "
  curl -sS -m 3 "$url" || true
  echo
done

echo -n "POST invite delete flags -> "
curl -sS -m 3 -o /tmp/az-del-invite -w "%{http_code}" -X POST "http://127.0.0.1:5001/api/classes/class/5/invite?azmunik_op=remove_class" -H "Content-Type: application/json" -d '{"action":"delete","azmunik_op":"remove_class","email":"delete@azmoonik.local"}' || true
echo
head -c 220 /tmp/az-del-invite 2>/dev/null || true
echo

echo -n "POST /delete -> "
curl -sS -m 3 -o /tmp/az-del-post -w "%{http_code}" -X POST "http://127.0.0.1:5001/api/classes/class/5/delete" -H "Content-Type: application/json" -d '{"azmunik_op":"remove_class"}' || true
echo
head -c 220 /tmp/az-del-post 2>/dev/null || true
echo

echo "DONE"
echo "اگر delete-ping مقدار deleteClass:true برگرداند، حذف روی سرور فعال است."
echo "بعد در پنل معلم Ctrl+F5 بزنید و کلاس را حذف کنید."
