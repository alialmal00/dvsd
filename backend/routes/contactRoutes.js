// routes/contactRoutes.js
const express = require('express');
const router = express.Router();
const contactController = require('../controllers/contactController') || {};
const { authMiddleware, adminMiddleware } = require('../middleware/auth');

const handler = (name) => {
    const fn = contactController[name];
    if (typeof fn === 'function') return fn;
    return (req, res) => res.status(500).json({
        success: false,
        message: `تابع تماس «${name}» روی سرور موجود نیست`
    });
};

router.post('/submit', handler('submitContact'));
router.post('/', handler('submitContact'));

router.use(authMiddleware);
router.use(adminMiddleware);

router.get('/stats', handler('getMessageStats'));
router.get('/', handler('getMessages'));
router.get('/:id', handler('getMessageById'));
router.put('/:id/read', handler('markAsRead'));
router.delete('/:id', handler('deleteMessage'));

module.exports = router;
