const express = require('express');
const router = express.Router();
const content = require('../controllers/contentController');

// عمومی: فقط داده‌های قابل انتشار را برمی‌گرداند؛ تولید AI در این router وجود ندارد.
router.get('/sitemap.xml', content.getSitemap);
router.get('/categories', content.getPublicCategories);
router.get('/posts', content.listPublicPosts);
router.get('/posts/:slug', content.getPublicPost);

module.exports = router;
