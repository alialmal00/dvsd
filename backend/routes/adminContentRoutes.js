const express = require('express');
const router = express.Router();
const { authMiddleware, adminMiddleware } = require('../middleware/auth');
const security = require('../middleware/adminSecurity');
const content = require('../controllers/contentController');

router.use(authMiddleware);
router.use(adminMiddleware);
router.use(security.adminRateLimit);
router.use(security.adminAccessGuard);
router.use(security.auditAdminAction);
// همه POST/PUT/PATCH/DELETE این router زیر CSRF ادمین هستند؛ GET از middleware عبور می‌کند.
router.use(security.adminCsrfProtection);

router.get('/overview', content.getAdminOverview);
router.get('/posts', content.listAdminPosts);
router.post('/posts', content.createPost);
router.post('/generate', content.generateDraft);
router.post('/seo/analyze', content.analyzePost);
router.get('/posts/:id/revisions', content.getPostRevisions);
router.post('/posts/:id/revisions/:revisionId/restore', content.restoreRevision);
router.get('/posts/:id', content.getAdminPost);
router.put('/posts/:id', content.updatePost);
router.patch('/posts/:id', content.updatePost);
router.delete('/posts/:id', content.archivePost);
router.get('/redirects', content.listRedirects);
router.post('/redirects', content.createRedirect);
router.delete('/redirects/:slug', content.deleteRedirect);

module.exports = router;
