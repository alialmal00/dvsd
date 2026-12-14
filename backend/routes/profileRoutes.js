// routes/profileRoutes.js
const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const profileController = require('../controllers/profileController');

router.use(authMiddleware);

router.get('/', profileController.getProfile);
router.put('/', profileController.updateProfile);
router.post('/', profileController.updateProfile);
router.patch('/', profileController.updateProfile);

router.put('/password', profileController.changePassword);
router.post('/password', profileController.changePassword);
router.patch('/password', profileController.changePassword);

module.exports = router;
