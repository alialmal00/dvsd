const express = require('express');
const router = express.Router();
const examController = require('../controllers/examController');
const { authMiddleware } = require('../middleware/auth');

router.use(authMiddleware);

router.get('/stats', examController.getUserStats);
router.get('/progress', examController.getProgress);
router.get('/history/:source/:id', examController.getHistoryItem);
router.get('/history', examController.getExamHistory);
router.get('/', examController.getUserExams);

router.post('/start', examController.startExam);
router.post('/save', examController.saveExam);
router.post('/:id/complete', examController.completeExam);
router.get('/:id', examController.getExamById);
router.put('/:id', examController.updateExam);
router.delete('/:id', examController.deleteExam);

module.exports = router;