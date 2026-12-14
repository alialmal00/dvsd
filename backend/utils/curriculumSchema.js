// utils/curriculumSchema.js
// ساختار بانک کتاب‌های درسی — محتوا جعل نمی‌شود؛ فقط اسکلت و کاتالوگ عنوان کتاب.

const fs = require('fs');
const path = require('path');
const db = require('../config/db');
const logger = require('./logger');
const { DEFAULT_SUBJECTS } = require('../services/subjectPolicies');

let ready = false;

async function ensureCurriculumTables() {
  if (ready) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS education_levels (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name_fa TEXT NOT NULL,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS grades (
      id SERIAL PRIMARY KEY,
      level_id INTEGER NOT NULL REFERENCES education_levels(id) ON DELETE CASCADE,
      slug TEXT NOT NULL,
      name_fa TEXT NOT NULL,
      grade_number INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true,
      UNIQUE (level_id, slug)
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS subjects (
      id SERIAL PRIMARY KEY,
      slug TEXT UNIQUE NOT NULL,
      name_fa TEXT NOT NULL,
      kind TEXT NOT NULL DEFAULT 'memory',
      policy_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      is_active BOOLEAN NOT NULL DEFAULT true
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS textbooks (
      id SERIAL PRIMARY KEY,
      grade_id INTEGER NOT NULL REFERENCES grades(id) ON DELETE CASCADE,
      subject_id INTEGER NOT NULL REFERENCES subjects(id) ON DELETE RESTRICT,
      title TEXT NOT NULL,
      academic_year TEXT,
      edition TEXT,
      isbn TEXT,
      publisher TEXT,
      track TEXT,
      description TEXT,
      content_status TEXT NOT NULL DEFAULT 'empty',
      source_note TEXT,
      is_active BOOLEAN NOT NULL DEFAULT true,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await db.query(`ALTER TABLE textbooks ADD COLUMN IF NOT EXISTS outline_kind TEXT`);
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS ux_textbooks_grade_subject_title ON textbooks (grade_id, subject_id, title)`);
  await db.query(`
    CREATE TABLE IF NOT EXISTS textbook_chapters (
      id SERIAL PRIMARY KEY,
      textbook_id INTEGER NOT NULL REFERENCES textbooks(id) ON DELETE CASCADE,
      chapter_number INTEGER NOT NULL DEFAULT 1,
      title TEXT NOT NULL,
      objectives TEXT,
      skills TEXT,
      page_start INTEGER,
      page_end INTEGER,
      content_text TEXT,
      policy_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS textbook_topics (
      id SERIAL PRIMARY KEY,
      chapter_id INTEGER NOT NULL REFERENCES textbook_chapters(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT,
      objectives TEXT,
      page_start INTEGER,
      page_end INTEGER,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS textbook_subtopics (
      id SERIAL PRIMARY KEY,
      topic_id INTEGER NOT NULL REFERENCES textbook_topics(id) ON DELETE CASCADE,
      title TEXT NOT NULL,
      description TEXT,
      sort_order INTEGER NOT NULL DEFAULT 0,
      is_active BOOLEAN NOT NULL DEFAULT true
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS booklet_analyses (
      id SERIAL PRIMARY KEY,
      user_id INTEGER REFERENCES users(id) ON DELETE CASCADE,
      content_hash TEXT NOT NULL,
      source_excerpt TEXT,
      analysis_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_booklet_hash ON booklet_analyses(content_hash)`);
  await db.query(`
    CREATE TABLE IF NOT EXISTS exam_generation_jobs (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      panel_role TEXT,
      status TEXT NOT NULL DEFAULT 'pending',
      request_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      blueprint_json JSONB,
      result_json JSONB,
      qc_json JSONB,
      error_message TEXT,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_exam_jobs_user ON exam_generation_jobs(user_id, created_at DESC)`);
  await db.query(`
    CREATE TABLE IF NOT EXISTS exam_question_versions (
      id SERIAL PRIMARY KEY,
      job_id INTEGER NOT NULL REFERENCES exam_generation_jobs(id) ON DELETE CASCADE,
      q_index INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL DEFAULT 'pending_review',
      question_json JSONB NOT NULL DEFAULT '{}'::jsonb,
      qc_json JSONB,
      fix_reason TEXT,
      version INTEGER NOT NULL DEFAULT 1,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await db.query(`
    CREATE TABLE IF NOT EXISTS ai_generation_events (
      id SERIAL PRIMARY KEY,
      user_id INTEGER,
      job_id INTEGER,
      stage TEXT NOT NULL,
      model TEXT,
      input_chars INTEGER NOT NULL DEFAULT 0,
      output_chars INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW()
    )
  `);
  await seedCatalog();
  ready = true;
}

async function seedCatalog() {
  const levels = [
    ['elementary', 'ابتدایی', 1],
    ['lower_secondary', 'متوسطه اول', 2],
    ['upper_secondary', 'متوسطه دوم', 3],
    ['university', 'دانشگاه', 4],
  ];
  for (const [slug, name, sort] of levels) {
    await db.query(
      `INSERT INTO education_levels (slug, name_fa, sort_order) VALUES ($1,$2,$3)
       ON CONFLICT (slug) DO UPDATE SET name_fa = EXCLUDED.name_fa`,
      [slug, name, sort]
    );
  }
  const levelRows = (await db.query('SELECT id, slug FROM education_levels')).rows;
  const levelId = Object.fromEntries(levelRows.map((r) => [r.slug, r.id]));

  const grades = [];
  for (let n = 1; n <= 6; n++) grades.push([levelId.elementary, `grade-${n}`, gradeName(n), n, n]);
  for (let n = 7; n <= 9; n++) grades.push([levelId.lower_secondary, `grade-${n}`, gradeName(n), n, n]);
  for (let n = 10; n <= 12; n++) grades.push([levelId.upper_secondary, `grade-${n}`, gradeName(n), n, n]);
  grades.push([levelId.university, 'university', 'دانشگاه', null, 13]);
  for (const [lid, slug, name, num, sort] of grades) {
    await db.query(
      `INSERT INTO grades (level_id, slug, name_fa, grade_number, sort_order)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (level_id, slug) DO UPDATE SET name_fa = EXCLUDED.name_fa, grade_number = EXCLUDED.grade_number`,
      [lid, slug, name, num, sort]
    );
  }
  await db.query(`UPDATE grades SET is_active = false WHERE slug = 'university'`);
  await db.query(`UPDATE education_levels SET is_active = false WHERE slug = 'university'`);

  for (const s of DEFAULT_SUBJECTS) {
    await db.query(
      `INSERT INTO subjects (slug, name_fa, kind, policy_json)
       VALUES ($1,$2,$3,$4::jsonb)
       ON CONFLICT (slug) DO UPDATE SET name_fa = EXCLUDED.name_fa, kind = EXCLUDED.kind, policy_json = EXCLUDED.policy_json`,
      [s.slug, s.name_fa, s.kind, JSON.stringify(s.policy)]
    );
  }

  const gradeMap = {};
  const gRows = (await db.query('SELECT id, grade_number FROM grades WHERE grade_number IS NOT NULL')).rows;
  gRows.forEach((g) => { gradeMap[g.grade_number] = g.id; });
  const subMap = {};
  const sRows = (await db.query('SELECT id, slug FROM subjects')).rows;
  sRows.forEach((s) => { subMap[s.slug] = s.id; });

  const catalog = textbookCatalog();
  for (const book of catalog) {
    const gid = gradeMap[book.grade];
    const sid = subMap[book.subject];
    if (!gid || !sid) continue;
    await db.query(
      `INSERT INTO textbooks (grade_id, subject_id, title, academic_year, track, content_status, source_note, publisher)
       VALUES ($1,$2,$3,$4,$5,'empty',$6,$7)
       ON CONFLICT (grade_id, subject_id, title) DO NOTHING`,
      [
        gid,
        sid,
        book.title,
        book.year || null,
        book.track || null,
        'عنوان از کاتالوگ عمومی کتاب درسی است. فهرست فصل‌ها در صورت وجود از سرفصل عمومی است، نه متن کتاب.',
        'سازمان پژوهش و برنامه‌ریزی آموزشی',
      ]
    );
  }
  await seedChapterOutlines(gradeMap, subMap);
}

async function seedChapterOutlines(gradeMap, subMap) {
  let toc = { books: [] };
  const tocPath = path.join(__dirname, '..', 'data', 'public-toc.json');
  try {
    toc = JSON.parse(fs.readFileSync(tocPath, 'utf8'));
  } catch (e) {
    logger.warn('public-toc.json missing:', e.message);
    return;
  }
  for (const book of toc.books || []) {
    const gid = gradeMap[book.grade];
    const sid = subMap[book.subject];
    if (!gid || !sid) continue;
    let found;
    if (book.track) {
      found = await db.query(
        `SELECT id FROM textbooks WHERE grade_id = $1 AND subject_id = $2 AND track = $3`,
        [gid, sid, book.track]
      );
    }
    if (!found || !found.rows.length) {
      found = await db.query(
        `SELECT id FROM textbooks WHERE grade_id = $1 AND subject_id = $2`,
        [gid, sid]
      );
    }
    if (book.track && found.rows.length > 1) {
      const tracked = await db.query(
        `SELECT id FROM textbooks WHERE grade_id = $1 AND subject_id = $2 AND (track = $3 OR track IS NULL)`,
        [gid, sid, book.track]
      );
      if (tracked.rows.length) found = tracked;
    }
    for (const row of found.rows) {
      const bookId = row.id;
      const chapters = book.chapters || [];
      const outlineKind = book.kind || 'chapter';
      for (let i = 0; i < chapters.length; i++) {
        const ch = chapters[i];
        const title = typeof ch === 'string' ? ch : ch.title;
        const topics = typeof ch === 'string' ? [] : (ch.topics || []);
        const num = i + 1;
        let chapterId;
        const foundCh = await db.query(
          `SELECT id FROM textbook_chapters WHERE textbook_id = $1 AND chapter_number = $2 LIMIT 1`,
          [bookId, num]
        );
        if (foundCh.rows[0]) {
          chapterId = foundCh.rows[0].id;
          await db.query(
            `UPDATE textbook_chapters SET title = $1, sort_order = $2 WHERE id = $3`,
            [title, i, chapterId]
          );
        } else {
          const ins = await db.query(
            `INSERT INTO textbook_chapters (textbook_id, chapter_number, title, sort_order)
             VALUES ($1,$2,$3,$4) RETURNING id`,
            [bookId, num, title, i]
          );
          chapterId = ins.rows[0].id;
        }
        await db.query(`DELETE FROM textbook_topics WHERE chapter_id = $1`, [chapterId]);
        for (let j = 0; j < topics.length; j++) {
          const tp = topics[j];
          const tpTitle = typeof tp === 'string' ? tp : tp.title;
          if (!tpTitle) continue;
          await db.query(
            `INSERT INTO textbook_topics (chapter_id, title, sort_order) VALUES ($1,$2,$3)`,
            [chapterId, tpTitle, j]
          );
        }
      }
      await db.query(
        `DELETE FROM textbook_chapters WHERE textbook_id = $1 AND chapter_number > $2`,
        [bookId, chapters.length]
      );
      await db.query(
        `UPDATE textbooks SET content_status = 'outline', outline_kind = $2, source_note = $3, updated_at = NOW() WHERE id = $1`,
        [bookId, outlineKind, 'فهرست واحدها از توضیحات محصول پایتخت کتاب است (فصل/بخش/درس همان‌طور که در کتاب آمده)، نه متن کتاب.']
      );
    }
  }
}

function gradeName(n) {
  const names = {
    1: 'پایه اول', 2: 'پایه دوم', 3: 'پایه سوم', 4: 'پایه چهارم', 5: 'پایه پنجم', 6: 'پایه ششم',
    7: 'پایه هفتم', 8: 'پایه هشتم', 9: 'پایه نهم', 10: 'پایه دهم', 11: 'پایه یازدهم', 12: 'پایه دوازدهم',
  };
  return names[n] || `پایه ${n}`;
}

function textbookCatalog() {
  const core = {
    1: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['quran', 'قرآن']],
    2: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['quran', 'قرآن'], ['religious', 'هدیه‌های آسمان']],
    3: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['quran', 'قرآن'], ['religious', 'هدیه‌های آسمان'], ['social', 'مطالعات اجتماعی']],
    4: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['quran', 'قرآن'], ['religious', 'هدیه‌های آسمان'], ['social', 'مطالعات اجتماعی']],
    5: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['quran', 'قرآن'], ['religious', 'هدیه‌های آسمان'], ['social', 'مطالعات اجتماعی']],
    6: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['quran', 'قرآن'], ['religious', 'هدیه‌های آسمان'], ['social', 'مطالعات اجتماعی']],
    7: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['social', 'مطالعات اجتماعی'], ['religious', 'پیام‌های آسمان'], ['arabic', 'عربی'], ['english', 'انگلیسی'], ['quran', 'قرآن']],
    8: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['social', 'مطالعات اجتماعی'], ['religious', 'پیام‌های آسمان'], ['arabic', 'عربی'], ['english', 'انگلیسی'], ['quran', 'قرآن']],
    9: [['persian', 'فارسی'], ['math', 'ریاضی'], ['science', 'علوم تجربی'], ['social', 'مطالعات اجتماعی'], ['religious', 'پیام‌های آسمان'], ['arabic', 'عربی'], ['english', 'انگلیسی'], ['quran', 'قرآن']],
  };
  const out = [];
  Object.entries(core).forEach(([g, list]) => {
    list.forEach(([subject, name]) => {
      out.push({ grade: Number(g), subject, title: `${name} ${gradeName(Number(g))}` });
    });
  });
  const upper = [
    [10, 'riazi', [['math', 'ریاضی'], ['physics', 'فیزیک'], ['chemistry', 'شیمی'], ['geometry', 'هندسه'], ['persian', 'فارسی'], ['english', 'انگلیسی'], ['arabic', 'عربی'], ['religious', 'دین و زندگی']]],
    [10, 'tajrobi', [['math', 'ریاضی'], ['physics', 'فیزیک'], ['chemistry', 'شیمی'], ['biology', 'زیست‌شناسی'], ['persian', 'فارسی'], ['english', 'انگلیسی'], ['arabic', 'عربی'], ['religious', 'دین و زندگی']]],
    [10, 'ensani', [['math', 'ریاضی و آمار'], ['persian', 'فارسی'], ['arabic', 'عربی'], ['english', 'انگلیسی'], ['religious', 'دین و زندگی'], ['history', 'تاریخ'], ['geography', 'جغرافیا'], ['philosophy', 'منطق'], ['social', 'جامعه‌شناسی']]],
    [11, 'riazi', [['math', 'حسابان'], ['physics', 'فیزیک'], ['chemistry', 'شیمی'], ['geometry', 'هندسه'], ['statistics', 'آمار و احتمال'], ['persian', 'فارسی'], ['english', 'انگلیسی'], ['arabic', 'عربی'], ['religious', 'دین و زندگی']]],
    [11, 'tajrobi', [['math', 'ریاضی'], ['physics', 'فیزیک'], ['chemistry', 'شیمی'], ['biology', 'زیست‌شناسی'], ['persian', 'فارسی'], ['english', 'انگلیسی'], ['arabic', 'عربی'], ['religious', 'دین و زندگی']]],
    [11, 'ensani', [['math', 'ریاضی و آمار'], ['persian', 'فارسی'], ['arabic', 'عربی'], ['english', 'انگلیسی'], ['religious', 'دین و زندگی'], ['history', 'تاریخ'], ['geography', 'جغرافیا'], ['philosophy', 'فلسفه'], ['social', 'جامعه‌شناسی']]],
    [12, 'riazi', [['math', 'حسابان'], ['physics', 'فیزیک'], ['chemistry', 'شیمی'], ['geometry', 'هندسه'], ['discrete', 'ریاضیات گسسته'], ['persian', 'فارسی'], ['english', 'انگلیسی'], ['arabic', 'عربی'], ['religious', 'دین و زندگی']]],
    [12, 'tajrobi', [['math', 'ریاضی'], ['physics', 'فیزیک'], ['chemistry', 'شیمی'], ['biology', 'زیست‌شناسی'], ['persian', 'فارسی'], ['english', 'انگلیسی'], ['arabic', 'عربی'], ['religious', 'دین و زندگی']]],
    [12, 'ensani', [['math', 'ریاضی و آمار'], ['persian', 'فارسی'], ['arabic', 'عربی'], ['english', 'انگلیسی'], ['religious', 'دین و زندگی'], ['history', 'تاریخ'], ['geography', 'جغرافیا'], ['philosophy', 'فلسفه'], ['social', 'جامعه‌شناسی']]],
  ];
  const trackFa = { riazi: 'ریاضی', tajrobi: 'تجربی', ensani: 'انسانی' };
  upper.forEach(([g, track, list]) => {
    list.forEach(([subject, name]) => {
      out.push({
        grade: g,
        subject,
        track,
        title: `${name} ${gradeName(g)} (${trackFa[track]})`,
      });
    });
  });
  return out;
}

module.exports = { ensureCurriculumTables };
