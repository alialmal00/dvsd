const curriculum = require('../services/curriculumService');
const logger = require('../utils/logger');

const listLevels = async (_req, res) => {
  try {
    const data = await curriculum.listLevels();
    res.json({ success: true, data });
  } catch (e) {
    logger.error('curriculum levels:', e.message);
    res.status(500).json({ success: false, message: 'خطا در دریافت مقاطع' });
  }
};

const listGrades = async (req, res) => {
  try {
    const data = await curriculum.listGrades(req.query.level_id);
    res.json({ success: true, data });
  } catch (e) {
    logger.error('curriculum grades:', e.message);
    res.status(500).json({ success: false, message: 'خطا در دریافت پایه‌ها' });
  }
};

const listSubjects = async (_req, res) => {
  try {
    const data = await curriculum.listSubjects();
    res.json({ success: true, data });
  } catch (e) {
    logger.error('curriculum subjects:', e.message);
    res.status(500).json({ success: false, message: 'خطا در دریافت درس‌ها' });
  }
};

const listBooks = async (req, res) => {
  try {
    const data = await curriculum.listBooks({
      grade_id: req.query.grade_id,
      subject_id: req.query.subject_id,
    });
    res.json({ success: true, data });
  } catch (e) {
    logger.error('curriculum books:', e.message);
    res.status(500).json({ success: false, message: 'خطا در دریافت کتاب‌ها' });
  }
};

const getBook = async (req, res) => {
  try {
    const data = await curriculum.getBook(Number(req.params.id));
    if (!data) return res.status(404).json({ success: false, message: 'کتاب پیدا نشد' });
    res.json({ success: true, data });
  } catch (e) {
    logger.error('curriculum book:', e.message);
    res.status(500).json({ success: false, message: 'خطا در دریافت کتاب' });
  }
};

module.exports = { listLevels, listGrades, listSubjects, listBooks, getBook };
