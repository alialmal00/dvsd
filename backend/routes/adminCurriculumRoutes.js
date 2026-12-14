const express = require('express');
const router = express.Router();
const { authMiddleware, adminMiddleware } = require('../middleware/auth');
const ctrl = require('../controllers/adminCurriculumController');

let adminAccessGuard = (_req, _res, next) => next();
let adminRateLimit = (_req, _res, next) => next();
let auditAdminAction = (_req, _res, next) => next();
let adminCsrfProtection = (_req, _res, next) => next();
try {
  ({ adminAccessGuard, adminRateLimit, auditAdminAction, adminCsrfProtection } = require('../middleware/adminSecurity'));
} catch (_) {}

router.use(authMiddleware);
router.use(adminMiddleware);
router.use(adminRateLimit);
router.use(adminAccessGuard);
router.use(auditAdminAction);
router.use(adminCsrfProtection);

router.get('/tree', ctrl.getTree);
router.post('/books', ctrl.createBook);
router.put('/books/:id', ctrl.updateBook);
router.delete('/books/:id', ctrl.deleteBook);
router.post('/books/:bookId/chapters', ctrl.saveChapter);
router.delete('/chapters/:id', ctrl.deleteChapter);
router.post('/chapters/:chapterId/topics', ctrl.saveTopic);
router.delete('/topics/:id', ctrl.deleteTopic);
router.post('/topics/:topicId/subtopics', ctrl.saveSubtopic);
router.post('/import', ctrl.importJson);

module.exports = router;
