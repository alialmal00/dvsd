const db = require('../config/db');
const curriculum = require('../services/curriculumService');
const { ensureCurriculumTables } = require('../utils/curriculumSchema');
const logger = require('../utils/logger');

function ok(res, data) { return res.json({ success: true, data }); }
function bad(res, msg, code = 400) { return res.status(code).json({ success: false, message: msg }); }

const getTree = async (_req, res) => {
  try {
    await ensureCurriculumTables();
    const grades = await curriculum.listGrades();
    const books = await curriculum.listBooks({});
    const subjects = await curriculum.listSubjects();
    const counts = await db.query(
      `SELECT
         (SELECT COUNT(*)::int FROM textbooks) AS books,
         (SELECT COUNT(*)::int FROM textbook_chapters) AS chapters,
         (SELECT COUNT(*)::int FROM textbook_topics) AS topics,
         (SELECT COUNT(*)::int FROM textbooks WHERE content_status = 'ready') AS ready_books`
    );
    ok(res, {
      grades,
      books,
      subjects,
      stats: counts.rows[0],
      notice: 'متن رسمی کتاب‌ها جعل نشده است. فصل و محتوا را از منبع معتبر وارد کنید.',
    });
  } catch (e) {
    logger.error('admin curriculum tree:', e.message);
    bad(res, 'خطا در دریافت بانک درسی', 500);
  }
};

const createBook = async (req, res) => {
  try {
    await ensureCurriculumTables();
    const b = req.body || {};
    if (!b.grade_id || !b.subject_id || !b.title) return bad(res, 'پایه، درس و عنوان کتاب لازم است');
    const { rows } = await db.query(
      `INSERT INTO textbooks (grade_id, subject_id, title, academic_year, edition, isbn, publisher, track, description, content_status, source_note)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)
       RETURNING *`,
      [b.grade_id, b.subject_id, b.title, b.academic_year || null, b.edition || null, b.isbn || null,
        b.publisher || null, b.track || null, b.description || null, b.content_status || 'empty',
        b.source_note || 'واردشده توسط مدیر']
    );
    ok(res, rows[0]);
  } catch (e) {
    logger.error('create book:', e.message);
    bad(res, 'ثبت کتاب انجام نشد', 500);
  }
};

const updateBook = async (req, res) => {
  try {
    const id = Number(req.params.id);
    const b = req.body || {};
    const { rows } = await db.query(
      `UPDATE textbooks SET
         title = COALESCE($2, title),
         academic_year = COALESCE($3, academic_year),
         edition = COALESCE($4, edition),
         isbn = COALESCE($5, isbn),
         publisher = COALESCE($6, publisher),
         track = COALESCE($7, track),
         description = COALESCE($8, description),
         content_status = COALESCE($9, content_status),
         source_note = COALESCE($10, source_note),
         is_active = COALESCE($11, is_active),
         updated_at = NOW()
       WHERE id = $1 RETURNING *`,
      [id, b.title, b.academic_year, b.edition, b.isbn, b.publisher, b.track, b.description,
        b.content_status, b.source_note, b.is_active]
    );
    if (!rows[0]) return bad(res, 'کتاب پیدا نشد', 404);
    ok(res, rows[0]);
  } catch (e) {
    logger.error('update book:', e.message);
    bad(res, 'ویرایش کتاب انجام نشد', 500);
  }
};

const deleteBook = async (req, res) => {
  try {
    await db.query('DELETE FROM textbooks WHERE id = $1', [Number(req.params.id)]);
    ok(res, { deleted: true });
  } catch (e) {
    bad(res, 'حذف کتاب انجام نشد', 500);
  }
};

const saveChapter = async (req, res) => {
  try {
    const b = req.body || {};
    const textbookId = Number(req.params.bookId);
    if (!b.title) return bad(res, 'عنوان فصل لازم است');
    if (b.id) {
      const { rows } = await db.query(
        `UPDATE textbook_chapters SET title=$2, chapter_number=$3, objectives=$4, skills=$5,
                page_start=$6, page_end=$7, content_text=$8, policy_json=COALESCE($9::jsonb, policy_json),
                sort_order=$10, is_active=COALESCE($11, is_active)
         WHERE id=$1 RETURNING *`,
        [b.id, b.title, b.chapter_number || 1, b.objectives || null, b.skills || null,
          b.page_start || null, b.page_end || null, b.content_text || null,
          b.policy_json ? JSON.stringify(b.policy_json) : null, b.sort_order || 0, b.is_active]
      );
      return ok(res, rows[0]);
    }
    const { rows } = await db.query(
      `INSERT INTO textbook_chapters (textbook_id, chapter_number, title, objectives, skills, page_start, page_end, content_text, policy_json, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) RETURNING *`,
      [textbookId, b.chapter_number || 1, b.title, b.objectives || null, b.skills || null,
        b.page_start || null, b.page_end || null, b.content_text || null,
        JSON.stringify(b.policy_json || {}), b.sort_order || 0]
    );
    await db.query(`UPDATE textbooks SET content_status = CASE WHEN content_status = 'empty' THEN 'partial' ELSE content_status END, updated_at = NOW() WHERE id = $1`, [textbookId]);
    ok(res, rows[0]);
  } catch (e) {
    logger.error('save chapter:', e.message);
    bad(res, 'ذخیره فصل انجام نشد', 500);
  }
};

const deleteChapter = async (req, res) => {
  try {
    await db.query('DELETE FROM textbook_chapters WHERE id = $1', [Number(req.params.id)]);
    ok(res, { deleted: true });
  } catch (e) {
    bad(res, 'حذف فصل انجام نشد', 500);
  }
};

const saveTopic = async (req, res) => {
  try {
    const b = req.body || {};
    const chapterId = Number(req.params.chapterId);
    if (!b.title) return bad(res, 'عنوان موضوع لازم است');
    if (b.id) {
      const { rows } = await db.query(
        `UPDATE textbook_topics SET title=$2, description=$3, objectives=$4, page_start=$5, page_end=$6, sort_order=$7
         WHERE id=$1 RETURNING *`,
        [b.id, b.title, b.description || null, b.objectives || null, b.page_start || null, b.page_end || null, b.sort_order || 0]
      );
      return ok(res, rows[0]);
    }
    const { rows } = await db.query(
      `INSERT INTO textbook_topics (chapter_id, title, description, objectives, page_start, page_end, sort_order)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [chapterId, b.title, b.description || null, b.objectives || null, b.page_start || null, b.page_end || null, b.sort_order || 0]
    );
    ok(res, rows[0]);
  } catch (e) {
    bad(res, 'ذخیره موضوع انجام نشد', 500);
  }
};

const deleteTopic = async (req, res) => {
  try {
    await db.query('DELETE FROM textbook_topics WHERE id = $1', [Number(req.params.id)]);
    ok(res, { deleted: true });
  } catch (e) {
    bad(res, 'حذف موضوع انجام نشد', 500);
  }
};

const saveSubtopic = async (req, res) => {
  try {
    const b = req.body || {};
    const topicId = Number(req.params.topicId);
    if (!b.title) return bad(res, 'عنوان زیرموضوع لازم است');
    if (b.id) {
      const { rows } = await db.query(
        `UPDATE textbook_subtopics SET title=$2, description=$3, sort_order=$4 WHERE id=$1 RETURNING *`,
        [b.id, b.title, b.description || null, b.sort_order || 0]
      );
      return ok(res, rows[0]);
    }
    const { rows } = await db.query(
      `INSERT INTO textbook_subtopics (topic_id, title, description, sort_order) VALUES ($1,$2,$3,$4) RETURNING *`,
      [topicId, b.title, b.description || null, b.sort_order || 0]
    );
    ok(res, rows[0]);
  } catch (e) {
    bad(res, 'ذخیره زیرموضوع انجام نشد', 500);
  }
};

const importJson = async (req, res) => {
  try {
    await ensureCurriculumTables();
    const payload = req.body || {};
    const books = Array.isArray(payload.books) ? payload.books : [];
    if (!books.length) return bad(res, 'آرایه books خالی است');
    let imported = 0;
    for (const book of books) {
      const grade = (await db.query(`SELECT id FROM grades WHERE grade_number = $1 LIMIT 1`, [book.grade_number])).rows[0];
      const subject = (await db.query(`SELECT id FROM subjects WHERE slug = $1 OR name_fa = $2 LIMIT 1`, [book.subject_slug || '', book.subject_name || ''])).rows[0];
      if (!grade || !subject || !book.title) continue;
      const ins = await db.query(
        `INSERT INTO textbooks (grade_id, subject_id, title, academic_year, edition, isbn, publisher, track, content_status, source_note)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)
         ON CONFLICT (grade_id, subject_id, title) DO UPDATE SET academic_year = COALESCE(EXCLUDED.academic_year, textbooks.academic_year)
         RETURNING id`,
        [grade.id, subject.id, book.title, book.academic_year || null, book.edition || null, book.isbn || null,
          book.publisher || null, book.track || null, book.chapters && book.chapters.length ? 'partial' : 'empty',
          book.source_note || 'ورود گروهی مدیر']
      );
      const bookId = ins.rows[0].id;
      for (const ch of book.chapters || []) {
        const c = await db.query(
          `INSERT INTO textbook_chapters (textbook_id, chapter_number, title, objectives, skills, page_start, page_end, content_text, policy_json, sort_order)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,$10) RETURNING id`,
          [bookId, ch.chapter_number || 1, ch.title, ch.objectives || null, ch.skills || null,
            ch.page_start || null, ch.page_end || null, ch.content_text || null,
            JSON.stringify(ch.policy_json || {}), ch.sort_order || 0]
        );
        for (const tp of ch.topics || []) {
          const t = await db.query(
            `INSERT INTO textbook_topics (chapter_id, title, description, objectives, sort_order)
             VALUES ($1,$2,$3,$4,$5) RETURNING id`,
            [c.rows[0].id, tp.title, tp.description || null, tp.objectives || null, tp.sort_order || 0]
          );
          for (const st of tp.subtopics || []) {
            await db.query(
              `INSERT INTO textbook_subtopics (topic_id, title, description, sort_order) VALUES ($1,$2,$3,$4)`,
              [t.rows[0].id, st.title, st.description || null, st.sort_order || 0]
            );
          }
        }
      }
      imported += 1;
    }
    ok(res, { imported });
  } catch (e) {
    logger.error('import curriculum:', e.message);
    bad(res, 'ورود گروهی انجام نشد', 500);
  }
};

module.exports = {
  getTree, createBook, updateBook, deleteBook,
  saveChapter, deleteChapter, saveTopic, deleteTopic, saveSubtopic, importJson,
};
