const express = require('express');
const router = express.Router();
const { authMiddleware } = require('../middleware/auth');
const ctrl = require('../controllers/curriculumController');

router.use(authMiddleware);
router.get('/levels', ctrl.listLevels);
router.get('/grades', ctrl.listGrades);
router.get('/subjects', ctrl.listSubjects);
router.get('/books', ctrl.listBooks);
router.get('/books/:id', ctrl.getBook);

module.exports = router;
