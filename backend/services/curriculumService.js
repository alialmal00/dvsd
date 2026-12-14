// services/curriculumService.js
const db = require('../config/db');
const crypto = require('crypto');
const { ensureCurriculumTables } = require('../utils/curriculumSchema');

async function ready() {
  await ensureCurriculumTables();
}

async function listLevels() {
  await ready();
  const { rows } = await db.query(
    `SELECT id, slug, name_fa, sort_order FROM education_levels WHERE is_active = true AND slug <> 'university' ORDER BY sort_order, id`
  );
  return rows;
}

async function listGrades(levelId) {
  await ready();
  const params = [];
  let sql = `SELECT g.id, g.slug, g.name_fa, g.grade_number, g.level_id, l.name_fa AS level_name, l.slug AS level_slug
             FROM grades g JOIN education_levels l ON l.id = g.level_id
             WHERE g.is_active = true AND g.slug <> 'university' AND l.slug <> 'university'
               AND g.grade_number BETWEEN 1 AND 12`;
  if (levelId) { params.push(Number(levelId)); sql += ` AND g.level_id = $1`; }
  sql += ' ORDER BY g.sort_order, g.id';
  const { rows } = await db.query(sql, params);
  return rows;
}

async function listSubjects() {
  await ready();
  const { rows } = await db.query(
    `SELECT id, slug, name_fa, kind FROM subjects WHERE is_active = true ORDER BY name_fa`
  );
  return rows;
}

async function listBooks({ grade_id, subject_id }) {
  await ready();
  const params = [];
  let sql = `SELECT t.id, t.title, t.academic_year, t.edition, t.track, t.content_status, t.source_note,
                    t.publisher, t.isbn, t.grade_id, t.subject_id, t.outline_kind,
                    s.name_fa AS subject_name, s.slug AS subject_slug, s.kind AS subject_kind,
                    g.name_fa AS grade_name, g.grade_number,
                    (SELECT COUNT(*)::int FROM textbook_chapters c WHERE c.textbook_id = t.id AND c.is_active = true) AS chapter_count
             FROM textbooks t
             JOIN subjects s ON s.id = t.subject_id
             JOIN grades g ON g.id = t.grade_id
             WHERE t.is_active = true`;
  if (grade_id) { params.push(Number(grade_id)); sql += ` AND t.grade_id = $${params.length}`; }
  if (subject_id) { params.push(Number(subject_id)); sql += ` AND t.subject_id = $${params.length}`; }
  sql += ' ORDER BY s.name_fa, t.title';
  const { rows } = await db.query(sql, params);
  return rows;
}

async function getBook(id) {
  await ready();
  const { rows } = await db.query(
    `SELECT t.*, s.name_fa AS subject_name, s.slug AS subject_slug, s.kind AS subject_kind, s.policy_json,
            g.name_fa AS grade_name, g.grade_number, l.name_fa AS level_name
     FROM textbooks t
     JOIN subjects s ON s.id = t.subject_id
     JOIN grades g ON g.id = t.grade_id
     JOIN education_levels l ON l.id = g.level_id
     WHERE t.id = $1`,
    [id]
  );
  const book = rows[0];
  if (!book) return null;
  const chapters = (await db.query(
    `SELECT * FROM textbook_chapters WHERE textbook_id = $1 AND is_active = true ORDER BY sort_order, chapter_number, id`,
    [id]
  )).rows;
  for (const ch of chapters) {
    ch.topics = (await db.query(
      `SELECT * FROM textbook_topics WHERE chapter_id = $1 AND is_active = true ORDER BY sort_order, id`,
      [ch.id]
    )).rows;
    for (const tp of ch.topics) {
      tp.subtopics = (await db.query(
        `SELECT * FROM textbook_subtopics WHERE topic_id = $1 AND is_active = true ORDER BY sort_order, id`,
        [tp.id]
      )).rows;
    }
  }
  book.chapters = chapters;
  return book;
}

async function loadPack(config) {
  await ready();
  const textbookId = Number(config.textbook_id || 0);
  const gradeId = Number(config.grade_id || 0);
  const subjectId = Number(config.subject_id || 0);
  let book = null;
  if (textbookId) book = await getBook(textbookId);
  if (!book && gradeId && subjectId) {
    const books = await listBooks({ grade_id: gradeId, subject_id: subjectId });
    if (books[0]) book = await getBook(books[0].id);
  }
  let grade = null;
  if (gradeId) {
    const g = await db.query(
      `SELECT g.*, l.name_fa AS level_name FROM grades g JOIN education_levels l ON l.id = g.level_id WHERE g.id = $1`,
      [gradeId]
    );
    grade = g.rows[0] || null;
  } else if (book) {
    grade = { id: book.grade_id, name_fa: book.grade_name, grade_number: book.grade_number, level_name: book.level_name };
  }
  let subject = null;
  if (book) {
    subject = {
      id: book.subject_id,
      slug: book.subject_slug,
      name_fa: book.subject_name,
      kind: book.subject_kind,
      policy: typeof book.policy_json === 'string' ? JSON.parse(book.policy_json || '{}') : (book.policy_json || {}),
    };
  } else if (subjectId) {
    const s = await db.query(`SELECT * FROM subjects WHERE id = $1`, [subjectId]);
    if (s.rows[0]) {
      subject = {
        id: s.rows[0].id,
        slug: s.rows[0].slug,
        name_fa: s.rows[0].name_fa,
        kind: s.rows[0].kind,
        policy: s.rows[0].policy_json || {},
      };
    }
  }

  let chapters = book ? book.chapters.slice() : [];
  const chapterIds = Array.isArray(config.chapter_ids) ? config.chapter_ids.map(Number).filter(Boolean) : [];
  const topicIds = Array.isArray(config.topic_ids) ? config.topic_ids.map(Number).filter(Boolean) : [];
  const subIds = Array.isArray(config.subtopic_ids) ? config.subtopic_ids.map(Number).filter(Boolean) : [];
  const topicSet = new Set(topicIds);
  const chapterSet = new Set(chapterIds);
  const nothingPicked = !chapterIds.length && !topicIds.length;
  chapters = chapters.map((c) => {
    const pickedTopics = (c.topics || []).filter((t) => topicSet.has(Number(t.id)));
    const chapterPicked = chapterSet.has(Number(c.id));
    if (pickedTopics.length) {
      let topics = pickedTopics;
      if (subIds.length) {
        topics = topics.map((t) => ({
          ...t,
          subtopics: (t.subtopics || []).filter((s) => subIds.includes(Number(s.id))),
        }));
      }
      return { ...c, topics, scope: 'topics' };
    }
    if (chapterPicked || nothingPicked) {
      return { ...c, scope: 'chapter' };
    }
    return null;
  }).filter(Boolean);

  return {
    grade,
    subject,
    book,
    bookTitle: book ? book.title : '',
    contentStatus: book ? book.content_status : 'empty',
    chapters,
    selected: { chapterIds, topicIds, subIds },
  };
}

function packToSource(pack) {
  if (!pack) return '';
  const lines = [];
  if (pack.grade) lines.push(`پایه تحصیلی: ${pack.grade.name_fa}${pack.grade.level_name ? ` (${pack.grade.level_name})` : ''}`);
  if (pack.subject) lines.push(`درس: ${pack.subject.name_fa}`);
  if (pack.book) {
    lines.push(`کتاب: ${pack.book.title}`);
    if (pack.book.academic_year) lines.push(`سال/نسخه: ${pack.book.academic_year}${pack.book.edition ? ` — ${pack.book.edition}` : ''}`);
    if (pack.book.content_status === 'empty') {
      lines.push('وضعیت محتوا: متن کتاب در بانک نیست. از دانش برنامه درسی رسمی ایران برای همین پایه و همین درس سؤال جدید بساز. متن کتاب را نقل یا جعل نکن. از ساختن سؤال خودداری نکن.');
    } else if (pack.book.content_status === 'outline') {
      lines.push('وضعیت محتوا: فقط فهرست فصل و درس موجود است، نه متن کتاب. از دانش برنامه درسی رسمی ایران برای همین پایه و همین فصل‌ها سؤال جدید بساز. متن درس را نقل یا جعل نکن. از ساختن سؤال خودداری نکن.');
    }
  }
  if (!pack.chapters.length) {
    lines.push('فصل ثبت‌شده‌ای نیست. سؤال را در محدوده همان پایه و درس نگه دار و از مقدمه/تالیف کتاب سؤال نساز.');
  }
  pack.chapters.forEach((ch) => {
    lines.push('');
    if (ch.scope === 'topics' && (ch.topics || []).length) {
      lines.push(`فصل ${ch.chapter_number || ''}: ${ch.title} — فقط این مباحث (نه کل فصل): ${(ch.topics || []).map((t) => t.title).join('، ')}`);
    } else {
      lines.push(`فصل ${ch.chapter_number || ''}: ${ch.title} — کل فصل`);
    }
    if (ch.objectives && ch.scope !== 'topics') lines.push(`اهداف آموزشی: ${ch.objectives}`);
    if (ch.skills) lines.push(`مهارت مورد انتظار: ${ch.skills}`);
    if (ch.page_start) lines.push(`صفحات: ${ch.page_start}${ch.page_end ? ` تا ${ch.page_end}` : ''}`);
    if (ch.content_text) lines.push('متن درس:\n' + String(ch.content_text).slice(0, 8000));
    (ch.topics || []).forEach((tp) => {
      lines.push(`  مبحث: ${tp.title}${tp.description ? ` — ${tp.description}` : ''}`);
      (tp.subtopics || []).forEach((st) => lines.push(`    زیرمبحث: ${st.title}`));
    });
  });
  return lines.join('\n');
}

function hashText(text) {
  return crypto.createHash('sha256').update(String(text || '')).digest('hex');
}

function analyzeBookletCode(bookletText, pack) {
  const text = String(bookletText || '').trim();
  if (text.length < 10) return { used: false, aligned: '', out_of_scope: [], warnings: [] };
  const chapters = (pack && pack.chapters) || [];
  const titles = chapters.map((c) => c.title).filter(Boolean);
  const paragraphs = text.split(/\n{2,}|\.(?=\s)/).map((p) => p.trim()).filter((p) => p.length > 40);
  const aligned = [];
  const out = [];
  if (!titles.length) {
    return {
      used: true,
      aligned: text.slice(0, 8000),
      out_of_scope: [],
      warnings: ['فصلی برای تطبیق جزوه انتخاب نشده؛ جزوه فقط به‌عنوان منبع تکمیلی همان درس استفاده می‌شود.'],
    };
  }
  paragraphs.forEach((p) => {
    const hit = titles.some((t) => p.includes(t) || t.split(/\s+/).filter((w) => w.length > 3).some((w) => p.includes(w)));
    if (hit) aligned.push(p);
    else if (paragraphs.length <= 12) out.push(p.slice(0, 180));
  });
  const warnings = [];
  if (out.length) warnings.push(`${out.length} بند از جزوه با فصل‌های انتخاب‌شده تطبیق داده نشد و نباید وارد آزمون شود.`);
  return {
    used: true,
    aligned: (aligned.join('\n\n') || '').slice(0, 8000),
    out_of_scope: out.slice(0, 8),
    warnings,
  };
}

async function saveBookletAnalysis(userId, text, analysis) {
  try {
    const h = hashText(text);
    await db.query(
      `INSERT INTO booklet_analyses (user_id, content_hash, source_excerpt, analysis_json)
       VALUES ($1,$2,$3,$4::jsonb)`,
      [userId || null, h, String(text).slice(0, 500), JSON.stringify(analysis)]
    );
  } catch (_) {}
}

async function createJob(userId, panelRole, request) {
  await ready();
  const { rows } = await db.query(
    `INSERT INTO exam_generation_jobs (user_id, panel_role, status, request_json)
     VALUES ($1,$2,'generating',$3::jsonb) RETURNING id`,
    [userId, panelRole || null, JSON.stringify(request || {})]
  );
  return rows[0].id;
}

async function finishJob(id, fields) {
  await db.query(
    `UPDATE exam_generation_jobs
     SET status = $2, blueprint_json = $3::jsonb, result_json = $4::jsonb, qc_json = $5::jsonb,
         error_message = $6, updated_at = NOW()
     WHERE id = $1`,
    [
      id,
      fields.status || 'ready',
      JSON.stringify(fields.blueprint || null),
      JSON.stringify(fields.result || null),
      JSON.stringify(fields.qc || null),
      fields.error || null,
    ]
  );
}

async function saveQuestionVersions(jobId, questions, reports) {
  for (let i = 0; i < (questions || []).length; i++) {
    const r = (reports || []).find((x) => x.index === i) || {};
    await db.query(
      `INSERT INTO exam_question_versions (job_id, q_index, status, question_json, qc_json, version)
       VALUES ($1,$2,$3,$4::jsonb,$5::jsonb,1)`,
      [jobId, i, r.status || questions[i].qc_status || 'approved', JSON.stringify(questions[i]), JSON.stringify(r)]
    );
  }
}

async function logEvent({ userId, jobId, stage, model, inputChars, outputChars }) {
  try {
    await db.query(
      `INSERT INTO ai_generation_events (user_id, job_id, stage, model, input_chars, output_chars)
       VALUES ($1,$2,$3,$4,$5,$6)`,
      [userId || null, jobId || null, stage, model || null, inputChars || 0, outputChars || 0]
    );
  } catch (_) {}
}

module.exports = {
  listLevels,
  listGrades,
  listSubjects,
  listBooks,
  getBook,
  loadPack,
  packToSource,
  analyzeBookletCode,
  saveBookletAnalysis,
  createJob,
  finishJob,
  saveQuestionVersions,
  logEvent,
  hashText,
};
