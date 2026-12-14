// routes/generationRoutes.js
const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const { requirePaidSubscription } = require('../middleware/entitlement');
const generationController = require('../controllers/generationController');

router.use(authMiddleware);
router.post('/exam', requirePaidSubscription, generationController.generateExam);
router.post('/analyze', requirePaidSubscription, generationController.analyzeExam);
router.post('/paper-import', requirePaidSubscription, generationController.importPaper);
router.post('/grade-open', generationController.gradeOpenAnswers);

module.exports = router;
