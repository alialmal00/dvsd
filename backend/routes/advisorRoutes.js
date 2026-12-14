const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { requirePaidSubscription } = require('../middleware/entitlement');
const advisorController = require('../controllers/advisorController');

router.use(authMiddleware);

router.post('/chat', requirePaidSubscription, advisorController.chat);

module.exports = router;