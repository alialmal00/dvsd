// CMS اختصاصی آزمونیک: مقاله، SEO، revisions و sitemap عمومی
const db = require('../config/db');
const logger = require('../utils/logger');
const seo = require('../services/contentSeoService');
const { generateContentDraft } = require('../services/contentAiService');

const ADMIN_POST_COLUMNS = `id, title, slug, excerpt, category, tags, status, seo_title, meta_description,
  focus_keyword, canonical_url, og_title, og_description, og_image_url, og_image_alt,
  robots_index, robots_follow, schema_type, seo_score, word_count, read_time, ai_generated,
  author_id, published_at, created_at, updated_at`;
const PUBLIC_POST_COLUMNS = `p.id, p.title, p.slug, p.excerpt, p.content_markdown, p.category, p.tags, p.seo_title, p.meta_description,
  p.focus_keyword, p.canonical_url, p.og_title, p.og_description, p.og_image_url, p.og_image_alt,
  p.robots_index, p.robots_follow, p.schema_type, p.word_count, p.read_time, p.published_at, p.updated_at`;
const ALL_POST_COLUMNS = `id, title, slug, excerpt, content_markdown, content_html, category, tags, status,
  seo_title, meta_description, focus_keyword, canonical_url, og_title, og_description,
  og_image_url, og_image_alt, robots_index, robots_follow, schema_type, seo_score,
  suggested_internal_links, ai_fact_check_notes, word_count, read_time, ai_generated, author_id, published_at, created_at, updated_at`;

class HttpError extends Error {
  constructor(status, message, code) {
    super(message);
    this.status = status;
    this.code = code;
    this.expose = true;
  }
}

function fail(res, error, fallback = 'عملیات انجام نشد') {
  const status = Number(error?.status || 500);
  if (status >= 500) logger.error('content controller:', error?.message || error);
  const message = status < 500 || error?.expose === true ? (error?.message || fallback) : fallback;
  return res.status(status).json({
    success: false,
    message,
    ...(error?.code ? { code: error.code } : {}),
  });
}

function asBoolean(value, fallback = true) {
  if (value === undefined || value === null || value === '') return fallback;
  if (value === true || value === 1 || value === '1' || value === 'true') return true;
  if (value === false || value === 0 || value === '0' || value === 'false') return false;
  return fallback;
}

function normalizeTags(value) {
  const raw = Array.isArray(value) ? value : String(value || '').split(/[،,\n]/);
  const tags = [];
  for (const item of raw.slice(0, 12)) {
    const tag = seo.plainText(item, 40).replace(/\s+/g, ' ');
    if (tag && !tags.some((old) => old.toLocaleLowerCase('fa') === tag.toLocaleLowerCase('fa'))) tags.push(tag);
  }
  return tags;
}

function normalizeTextList(value, limit = 8, maxLength = 240) {
  const raw = Array.isArray(value) ? value : String(value || '').split(/[،,\n]/);
  const items = [];
  for (const item of raw.slice(0, limit)) {
    const text = seo.plainText(item, maxLength).trim();
    if (text && !items.includes(text)) items.push(text);
  }
  return items;
}

function validateImageUrl(value) {
  const raw = String(value || '').trim();
  if (!raw) return '';
  const url = seo.safeUrl(raw, { image: true });
  if (!url) throw new HttpError(400, 'تصویر شبکه اجتماعی باید نشانی HTTPS معتبر داشته باشد.');
  return url;
}

function normalizePostInput(body = {}, existing = null) {
  const merged = { ...(existing || {}), ...(body || {}) };
  const title = seo.plainText(merged.title, 240);
  if (title.length < 3) throw new HttpError(400, 'عنوان مقاله را کامل کنید.');

  const slug = seo.slugify(merged.slug || title);
  if (slug.length < 2) throw new HttpError(400, 'نشانی مقاله معتبر نیست. عنوان یا اسلاگ را اصلاح کنید.');

  const contentMarkdown = String(merged.content_markdown || '').replace(/\u0000/g, '').replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ').slice(0, 180000);
  const html = seo.markdownToHtml(contentMarkdown);
  const contentText = seo.markdownText(contentMarkdown);
  const status = ['draft', 'published', 'archived'].includes(String(merged.status)) ? String(merged.status) : 'draft';
  if (status === 'published') {
    if (Array.from(contentText).length < 300) throw new HttpError(400, 'برای انتشار، متن مقاله باید حداقل ۳۰۰ نویسه محتوای خوانا داشته باشد.');
    if (!seo.plainText(merged.meta_description, 200)) throw new HttpError(400, 'برای انتشار، توضیحات متا را تکمیل کنید.');
  }

  let canonicalInput = String(merged.canonical_url || '').trim();
  if (existing && slug !== existing.slug) {
    const oldDefault = seo.canonicalize('', existing.slug);
    if (!canonicalInput || canonicalInput === existing.canonical_url || canonicalInput === oldDefault) canonicalInput = '';
  }
  const canonicalUrl = seo.canonicalize(canonicalInput, slug);
  if (!canonicalUrl) throw new HttpError(400, 'Canonical باید یک نشانی HTTPS از دامنه azmoonik.ir باشد.');

  const seoTitle = seo.plainText(merged.seo_title || title, 70);
  const metaDescription = seo.plainText(merged.meta_description, 200);
  const excerpt = seo.plainText(merged.excerpt, 800);
  const ogTitle = seo.plainText(merged.og_title || seoTitle || title, 90);
  const ogDescription = seo.plainText(merged.og_description || metaDescription, 200);
  const suggestedInternalLinks = normalizeTextList(merged.suggested_internal_links, 8, 200)
    .filter((item) => item.startsWith('/') && !item.startsWith('//'));
  const factCheckNotes = normalizeTextList(merged.ai_fact_check_notes, 12, 240);
  const analysis = seo.analyzeSeo({
    ...merged,
    title,
    slug,
    excerpt,
    content_markdown: contentMarkdown,
    seo_title: seoTitle,
    meta_description: metaDescription,
    canonical_url: canonicalUrl,
    og_title: ogTitle,
    og_description: ogDescription,
  });
  if (status === 'published' && !metaDescription) throw new HttpError(400, 'برای انتشار، توضیحات متا را تکمیل کنید.');

  const schemaType = ['Article', 'BlogPosting'].includes(String(merged.schema_type)) ? String(merged.schema_type) : 'BlogPosting';
  const words = analysis.word_count;
  const publishedAt = status === 'published'
    ? (existing?.published_at || new Date())
    : (status === 'archived' && existing?.published_at ? existing.published_at : null);

  return {
    title,
    slug,
    excerpt,
    content_markdown: contentMarkdown,
    content_html: html,
    category: seo.plainText(merged.category || 'آموزش', 80) || 'آموزش',
    tags: normalizeTags(merged.tags),
    status,
    seo_title: seoTitle,
    meta_description: metaDescription,
    focus_keyword: seo.plainText(merged.focus_keyword, 120),
    canonical_url: canonicalUrl,
    og_title: ogTitle,
    og_description: ogDescription,
    og_image_url: validateImageUrl(merged.og_image_url),
    og_image_alt: seo.plainText(merged.og_image_alt, 240),
    robots_index: asBoolean(merged.robots_index, true),
    robots_follow: asBoolean(merged.robots_follow, true),
    schema_type: schemaType,
    seo_score: analysis.score,
    suggested_internal_links: suggestedInternalLinks,
    ai_fact_check_notes: factCheckNotes,
    word_count: words,
    read_time: analysis.read_time,
    ai_generated: asBoolean(merged.ai_generated, Boolean(existing?.ai_generated)),
    author_id: existing?.author_id || null,
    published_at: publishedAt,
    _analysis: analysis,
  };
}

function postSnapshot(row) {
  if (!row) return null;
  const snapshot = {};
  for (const key of [
    'title', 'slug', 'excerpt', 'content_markdown', 'content_html', 'category', 'tags', 'status',
    'seo_title', 'meta_description', 'focus_keyword', 'canonical_url', 'og_title', 'og_description',
    'og_image_url', 'og_image_alt', 'robots_index', 'robots_follow', 'schema_type', 'seo_score',
    'suggested_internal_links', 'ai_fact_check_notes', 'word_count', 'read_time', 'ai_generated', 'published_at'
  ]) snapshot[key] = row[key];
  return snapshot;
}

const UPDATE_FIELDS = [
  'title', 'slug', 'excerpt', 'content_markdown', 'content_html', 'category', 'tags', 'status',
  'seo_title', 'meta_description', 'focus_keyword', 'canonical_url', 'og_title', 'og_description',
  'og_image_url', 'og_image_alt', 'robots_index', 'robots_follow', 'schema_type', 'seo_score',
  'suggested_internal_links', 'ai_fact_check_notes', 'word_count', 'read_time', 'ai_generated', 'author_id', 'published_at'
];
const dbValue = (field, value) => field === 'ai_fact_check_notes' ? JSON.stringify(value || []) : value;

async function addRevision(client, row, editorId, changeNote = '') {
  if (!row) return;
  await client.query(
    `INSERT INTO content_post_revisions (post_id, editor_id, snapshot, change_note)
     VALUES ($1,$2,$3::jsonb,$4)`,
    [row.id, editorId || null, JSON.stringify(postSnapshot(row)), seo.plainText(changeNote, 240)]
  );
  await client.query(
    `DELETE FROM content_post_revisions
     WHERE post_id=$1 AND id NOT IN (
       SELECT id FROM content_post_revisions WHERE post_id=$1 ORDER BY created_at DESC, id DESC LIMIT 30
     )`,
    [row.id]
  );
}

async function applySlugRedirects(client, oldSlug, newSlug, adminId) {
  if (!oldSlug || !newSlug || oldSlug === newSlug) return;
  await client.query('DELETE FROM content_redirects WHERE from_slug=$1', [newSlug]);
  await client.query('UPDATE content_redirects SET to_slug=$1 WHERE to_slug=$2', [newSlug, oldSlug]);
  await client.query(
    `INSERT INTO content_redirects (from_slug, to_slug, status_code, is_active, created_by)
     VALUES ($1,$2,301,TRUE,$3)
     ON CONFLICT (from_slug) DO UPDATE SET to_slug=EXCLUDED.to_slug, status_code=301, is_active=TRUE, created_by=EXCLUDED.created_by, created_at=NOW()`,
    [oldSlug, newSlug, adminId || null]
  );
}

async function updatePostTx(client, id, normalized, oldRow, adminId, note = '') {
  await addRevision(client, oldRow, adminId, note);
  if (oldRow.slug !== normalized.slug) await applySlugRedirects(client, oldRow.slug, normalized.slug, adminId);
  const values = UPDATE_FIELDS.map((field) => dbValue(field, normalized[field]));
  const setSql = UPDATE_FIELDS.map((field, index) => `${field}=$${index + 2}`).join(', ');
  const result = await client.query(
    `UPDATE content_posts SET ${setSql}, updated_at=NOW() WHERE id=$1 RETURNING ${ALL_POST_COLUMNS}`,
    [id, ...values]
  );
  await client.query('UPDATE content_redirects SET is_active=$2 WHERE to_slug=$1', [normalized.slug, normalized.status === 'published']);
  return result.rows[0];
}

async function reserveAiUsage(adminId, inputChars) {
  const limit = Math.max(1, Math.min(100, Number(process.env.CONTENT_AI_DAILY_LIMIT || 20)));
  const date = new Date().toISOString().slice(0, 10);
  const client = await db.pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO content_ai_usage (admin_id, usage_date, requests_used, input_chars_used)
       VALUES ($1,$2,0,0) ON CONFLICT (admin_id, usage_date) DO NOTHING`,
      [adminId, date]
    );
    const locked = await client.query(
      `SELECT requests_used, input_chars_used FROM content_ai_usage WHERE admin_id=$1 AND usage_date=$2 FOR UPDATE`,
      [adminId, date]
    );
    const row = locked.rows[0] || { requests_used: 0, input_chars_used: 0 };
    if (Number(row.requests_used) >= limit) {
      await client.query('ROLLBACK');
      return { allowed: false, used: Number(row.requests_used), limit, remaining: 0, date };
    }
    await client.query(
      `UPDATE content_ai_usage SET requests_used=requests_used+1, input_chars_used=input_chars_used+$3, updated_at=NOW()
       WHERE admin_id=$1 AND usage_date=$2`,
      [adminId, date, inputChars]
    );
    await client.query('COMMIT');
    return { allowed: true, used: Number(row.requests_used) + 1, limit, remaining: Math.max(0, limit - Number(row.requests_used) - 1), date };
  } catch (error) {
    try { await client.query('ROLLBACK'); } catch (_) {}
    throw error;
  } finally {
    client.release();
  }
}

async function refundAiUsage(adminId, date, inputChars) {
  try {
    await db.query(
      `UPDATE content_ai_usage SET requests_used=GREATEST(0, requests_used-1), input_chars_used=GREATEST(0, input_chars_used-$3), updated_at=NOW()
       WHERE admin_id=$1 AND usage_date=$2`,
      [adminId, date, inputChars]
    );
  } catch (error) {
    logger.warn('content AI quota refund failed:', error.message);
  }
}

function publicCache(res, seconds = 60) {
  res.setHeader('Cache-Control', `public, max-age=${seconds}, s-maxage=${seconds}, stale-while-revalidate=120`);
}

function escapeXml(value) {
  return String(value || '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&apos;');
}

const getAdminOverview = async (_req, res) => {
  try {
    const result = await db.query(`
      SELECT
        COUNT(*) FILTER (WHERE status='published')::int AS published,
        COUNT(*) FILTER (WHERE status='draft')::int AS drafts,
        COUNT(*) FILTER (WHERE status='archived')::int AS archived,
        COUNT(*) FILTER (WHERE status='published' AND seo_score < 65)::int AS needs_seo,
        COALESCE(AVG(seo_score) FILTER (WHERE status='published'), 0)::int AS average_seo,
        COUNT(*) FILTER (WHERE ai_generated=TRUE)::int AS ai_assisted
      FROM content_posts
    `);
    const recent = await db.query(
      `SELECT id,title,slug,status,seo_score,updated_at FROM content_posts ORDER BY updated_at DESC LIMIT 8`
    );
    const date = new Date().toISOString().slice(0, 10);
    const usageResult = await db.query(
      `SELECT requests_used,input_chars_used FROM content_ai_usage WHERE admin_id=$1 AND usage_date=$2`,
      [req.user?.id, date]
    );
    const usageLimit = Math.max(1, Math.min(100, Number(process.env.CONTENT_AI_DAILY_LIMIT || 20)));
    const usage = usageResult.rows[0] || { requests_used: 0, input_chars_used: 0 };
    res.json({ success: true, data: { ...(result.rows[0] || {}), ai_usage: { used: Number(usage.requests_used || 0), input_chars_used: Number(usage.input_chars_used || 0), limit: usageLimit, remaining: Math.max(0, usageLimit - Number(usage.requests_used || 0)) }, recent: recent.rows } });
  } catch (error) { return fail(res, error, 'خطا در دریافت نمای کلی محتوا'); }
};

const listAdminPosts = async (req, res) => {
  try {
    const q = seo.plainText(req.query.q, 120);
    const status = ['draft', 'published', 'archived'].includes(String(req.query.status || '')) ? String(req.query.status) : '';
    const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(50, Number.parseInt(req.query.limit, 10) || 20));
    const offset = (page - 1) * limit;
    const params = [status, q];
    const where = `($1='' OR status=$1) AND ($2='' OR
      to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(excerpt,'') || ' ' || coalesce(focus_keyword,'') || ' ' || coalesce(content_markdown,'')) @@ plainto_tsquery('simple',$2)
      OR position(lower($2) in lower(title)) > 0 OR position(lower($2) in lower(slug)) > 0)`;
    const count = await db.query(`SELECT COUNT(*)::int AS total FROM content_posts WHERE ${where}`, params);
    const items = await db.query(
      `SELECT ${ADMIN_POST_COLUMNS} FROM content_posts WHERE ${where}
       ORDER BY CASE status WHEN 'draft' THEN 0 WHEN 'published' THEN 1 ELSE 2 END, updated_at DESC
       LIMIT $3 OFFSET $4`,
      [...params, limit, offset]
    );
    res.json({ success: true, data: { posts: items.rows, page, limit, total: Number(count.rows[0]?.total || 0) } });
  } catch (error) { return fail(res, error, 'خطا در دریافت مقاله‌ها'); }
};

const getAdminPost = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'شناسه مقاله معتبر نیست.');
    const result = await db.query(`SELECT ${ALL_POST_COLUMNS} FROM content_posts WHERE id=$1`, [id]);
    if (!result.rows[0]) throw new HttpError(404, 'مقاله پیدا نشد.');
    res.json({ success: true, data: { post: result.rows[0], analysis: seo.analyzeSeo(result.rows[0]) } });
  } catch (error) { return fail(res, error, 'خطا در دریافت مقاله'); }
};

const createPost = async (req, res) => {
  try {
    const normalized = normalizePostInput(req.body || {});
    normalized.author_id = Number(req.user?.id) || null;
    const columns = UPDATE_FIELDS;
    const values = columns.map((field) => dbValue(field, normalized[field]));
    const placeholders = columns.map((_, index) => `$${index + 1}`).join(', ');
    const result = await db.query(
      `INSERT INTO content_posts (${columns.join(', ')}) VALUES (${placeholders}) RETURNING ${ALL_POST_COLUMNS}`,
      values
    );
    res.status(201).json({ success: true, data: { post: result.rows[0], analysis: normalized._analysis } });
  } catch (error) {
    if (error?.code === '23505') return fail(res, new HttpError(409, 'این اسلاگ قبلاً استفاده شده است؛ نشانی دیگری انتخاب کنید.'), 'ذخیره انجام نشد');
    return fail(res, error, 'ساخت پیش‌نویس انجام نشد');
  }
};

const updatePost = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, new HttpError(400, 'شناسه مقاله معتبر نیست.'));
  let client;
  try {
    client = await db.pool.connect();
    await client.query('BEGIN');
    const oldResult = await client.query(`SELECT ${ALL_POST_COLUMNS} FROM content_posts WHERE id=$1 FOR UPDATE`, [id]);
    const oldRow = oldResult.rows[0];
    if (!oldRow) throw new HttpError(404, 'مقاله پیدا نشد.');
    const normalized = normalizePostInput(req.body || {}, oldRow);
    const updated = await updatePostTx(client, id, normalized, oldRow, req.user?.id, req.body?.change_note || 'ویرایش مقاله');
    await client.query('COMMIT');
    res.json({ success: true, data: { post: updated, analysis: normalized._analysis } });
  } catch (error) {
    if (client) { try { await client.query('ROLLBACK'); } catch (_) {} }
    if (error?.code === '23505') return fail(res, new HttpError(409, 'این اسلاگ قبلاً استفاده شده است؛ نشانی دیگری انتخاب کنید.'));
    return fail(res, error, 'ذخیره مقاله انجام نشد');
  } finally { client?.release(); }
};

const archivePost = async (req, res) => {
  const id = Number(req.params.id);
  if (!Number.isSafeInteger(id) || id < 1) return fail(res, new HttpError(400, 'شناسه مقاله معتبر نیست.'));
  let client;
  try {
    client = await db.pool.connect();
    await client.query('BEGIN');
    const current = await client.query(`SELECT ${ALL_POST_COLUMNS} FROM content_posts WHERE id=$1 FOR UPDATE`, [id]);
    if (!current.rows[0]) throw new HttpError(404, 'مقاله پیدا نشد.');
    const normalized = normalizePostInput({ status: 'archived' }, current.rows[0]);
    const post = await updatePostTx(client, id, normalized, current.rows[0], req.user?.id, 'بایگانی مقاله');
    await client.query('COMMIT');
    res.json({ success: true, data: { post } });
  } catch (error) {
    if (client) { try { await client.query('ROLLBACK'); } catch (_) {} }
    return fail(res, error, 'بایگانی مقاله انجام نشد');
  } finally { client?.release(); }
};

const analyzePost = async (req, res) => {
  try {
    const input = req.body || {};
    const result = seo.analyzeSeo(input);
    res.json({ success: true, data: result });
  } catch (error) { return fail(res, error, 'تحلیل SEO انجام نشد'); }
};

const getPostRevisions = async (req, res) => {
  try {
    const id = Number(req.params.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new HttpError(400, 'شناسه مقاله معتبر نیست.');
    const result = await db.query(
      `SELECT r.id,r.editor_id,r.change_note,r.created_at,
              r.snapshot->>'title' AS title,r.snapshot->>'slug' AS slug,
              (r.snapshot->>'seo_score')::int AS seo_score,u.name AS editor_name
       FROM content_post_revisions r LEFT JOIN users u ON u.id=r.editor_id
       WHERE r.post_id=$1 ORDER BY r.created_at DESC,r.id DESC LIMIT 30`,
      [id]
    );
    res.json({ success: true, data: { revisions: result.rows } });
  } catch (error) { return fail(res, error, 'خطا در دریافت تاریخچه'); }
};

const restoreRevision = async (req, res) => {
  const id = Number(req.params.id);
  const revisionId = Number(req.params.revisionId);
  if (!Number.isSafeInteger(id) || id < 1 || !Number.isSafeInteger(revisionId) || revisionId < 1) return fail(res, new HttpError(400, 'شناسه نسخه معتبر نیست.'));
  let client;
  try {
    client = await db.pool.connect();
    await client.query('BEGIN');
    const currentResult = await client.query(`SELECT ${ALL_POST_COLUMNS} FROM content_posts WHERE id=$1 FOR UPDATE`, [id]);
    const current = currentResult.rows[0];
    if (!current) throw new HttpError(404, 'مقاله پیدا نشد.');
    const revisionResult = await client.query(
      `SELECT snapshot FROM content_post_revisions WHERE id=$1 AND post_id=$2`,
      [revisionId, id]
    );
    if (!revisionResult.rows[0]) throw new HttpError(404, 'نسخه درخواستی پیدا نشد.');
    const snapshot = revisionResult.rows[0].snapshot || {};
    const normalized = normalizePostInput({ ...snapshot, status: current.status }, current);
    normalized.published_at = current.published_at;
    const restored = await updatePostTx(client, id, normalized, current, req.user?.id, `بازیابی نسخه ${revisionId}`);
    await client.query('COMMIT');
    res.json({ success: true, data: { post: restored, analysis: normalized._analysis } });
  } catch (error) {
    if (client) { try { await client.query('ROLLBACK'); } catch (_) {} }
    if (error?.code === '23505') return fail(res, new HttpError(409, 'اسلاگ این نسخه اکنون برای مقاله دیگری استفاده می‌شود.'));
    return fail(res, error, 'بازیابی نسخه انجام نشد');
  } finally { client?.release(); }
};

const listRedirects = async (_req, res) => {
  try {
    const result = await db.query(
      `SELECT from_slug,to_slug,status_code,is_active,hit_count,created_at
       FROM content_redirects ORDER BY created_at DESC LIMIT 500`
    );
    res.json({ success: true, data: { redirects: result.rows } });
  } catch (error) { return fail(res, error, 'خطا در دریافت ریدایرکت‌ها'); }
};

const createRedirect = async (req, res) => {
  try {
    const fromSlug = seo.slugify(req.body?.from_slug);
    const toSlug = seo.slugify(req.body?.to_slug);
    if (fromSlug.length < 2 || toSlug.length < 2 || fromSlug === toSlug) throw new HttpError(400, 'مبدأ و مقصد ریدایرکت معتبر و متفاوت باشند.');
    const source = await db.query(
      `SELECT 1 FROM content_posts WHERE slug=$1 AND status='published' AND published_at IS NOT NULL AND published_at<=NOW()`,
      [fromSlug]
    );
    if (source.rows[0]) throw new HttpError(409, 'این اسلاگ همین حالا به یک مقاله منتشرشده تعلق دارد.');
    const target = await db.query(
      `SELECT 1 FROM content_posts WHERE slug=$1 AND status='published' AND published_at IS NOT NULL AND published_at<=NOW()`,
      [toSlug]
    );
    if (!target.rows[0]) throw new HttpError(400, 'مقصد باید اسلاگ یک مقاله منتشرشده باشد.');
    const result = await db.query(
      `INSERT INTO content_redirects (from_slug,to_slug,status_code,is_active,created_by)
       VALUES ($1,$2,301,TRUE,$3)
       ON CONFLICT (from_slug) DO UPDATE SET to_slug=EXCLUDED.to_slug,status_code=301,is_active=TRUE,created_by=EXCLUDED.created_by,created_at=NOW()
       RETURNING from_slug,to_slug,status_code,is_active,created_at`,
      [fromSlug, toSlug, req.user?.id || null]
    );
    res.status(201).json({ success: true, data: { redirect: result.rows[0] } });
  } catch (error) { return fail(res, error, 'ساخت ریدایرکت انجام نشد'); }
};

const deleteRedirect = async (req, res) => {
  try {
    const fromSlug = seo.slugify(req.params.slug);
    const result = await db.query('DELETE FROM content_redirects WHERE from_slug=$1 RETURNING from_slug', [fromSlug]);
    if (!result.rows[0]) throw new HttpError(404, 'ریدایرکت پیدا نشد.');
    res.json({ success: true, data: { deleted: true, from_slug: result.rows[0].from_slug } });
  } catch (error) { return fail(res, error, 'حذف ریدایرکت انجام نشد'); }
};

const generateDraft = async (req, res) => {
  const input = req.body || {};
  if (JSON.stringify(input).length > 12000) return fail(res, new HttpError(413, 'brief تولید محتوا بیش از حد بزرگ است.'));
  let reservation = null;
  const inputChars = JSON.stringify(input).length;
  try {
    reservation = await reserveAiUsage(Number(req.user?.id), inputChars);
    if (!reservation.allowed) {
      return res.status(429).json({ success: false, message: `سقف تولید محتوای روزانه شما تکمیل شده است (${reservation.limit} درخواست).`, data: { usage: reservation } });
    }
    const generated = await generateContentDraft(input);
    res.json({ success: true, data: { ...generated, usage: reservation } });
  } catch (error) {
    if (reservation?.allowed) await refundAiUsage(Number(req.user?.id), reservation.date, inputChars);
    return fail(res, error, 'تولید پیش‌نویس انجام نشد');
  }
};

const listPublicPosts = async (req, res) => {
  try {
    const q = seo.plainText(req.query.q, 120);
    const category = seo.plainText(req.query.category, 80);
    const page = Math.max(1, Math.min(10000, Number.parseInt(req.query.page, 10) || 1));
    const limit = Math.max(1, Math.min(24, Number.parseInt(req.query.limit, 10) || 9));
    const offset = (page - 1) * limit;
    const params = [category, q];
    const where = `status='published' AND published_at IS NOT NULL AND published_at<=NOW()
      AND ($1='' OR category=$1)
      AND ($2='' OR to_tsvector('simple', coalesce(title,'') || ' ' || coalesce(excerpt,'') || ' ' || coalesce(focus_keyword,'') || ' ' || coalesce(content_markdown,'')) @@ plainto_tsquery('simple',$2)
      OR position(lower($2) in lower(title)) > 0 OR position(lower($2) in lower(excerpt)) > 0)`;
    const count = await db.query(`SELECT COUNT(*)::int AS total FROM content_posts WHERE ${where}`, params);
    const posts = await db.query(
      `SELECT id,title,slug,excerpt,category,tags,seo_title,meta_description,og_image_url,og_image_alt,read_time,published_at
       FROM content_posts WHERE ${where} ORDER BY published_at DESC,id DESC LIMIT $3 OFFSET $4`,
      [...params, limit, offset]
    );
    publicCache(res, 60);
    res.json({ success: true, data: { posts: posts.rows, page, limit, total: Number(count.rows[0]?.total || 0), has_more: offset + posts.rows.length < Number(count.rows[0]?.total || 0) } });
  } catch (error) { return fail(res, error, 'دریافت مطالب وبلاگ انجام نشد'); }
};

const getPublicCategories = async (_req, res) => {
  try {
    const result = await db.query(
      `SELECT category, COUNT(*)::int AS posts_count FROM content_posts
       WHERE status='published' AND published_at IS NOT NULL AND published_at<=NOW()
       GROUP BY category ORDER BY category`
    );
    publicCache(res, 300);
    res.json({ success: true, data: { categories: result.rows } });
  } catch (error) { return fail(res, error, 'دریافت دسته‌بندی‌ها انجام نشد'); }
};

const getPublicPost = async (req, res) => {
  try {
    const slug = seo.slugify(req.params.slug);
    if (!slug) throw new HttpError(404, 'مطلب پیدا نشد.');
    const result = await db.query(
      `SELECT ${PUBLIC_POST_COLUMNS}, u.name AS author_name
       FROM content_posts p LEFT JOIN users u ON u.id=p.author_id
       WHERE p.slug=$1 AND p.status='published' AND p.published_at IS NOT NULL AND p.published_at<=NOW()`,
      [slug]
    );
    const row = result.rows[0];
    if (!row) {
      const redirectResult = await db.query(
        `SELECT to_slug,status_code FROM content_redirects WHERE from_slug=$1 AND is_active=TRUE`,
        [slug]
      );
      if (redirectResult.rows[0]) {
        const redirect = redirectResult.rows[0];
        await db.query('UPDATE content_redirects SET hit_count=hit_count+1 WHERE from_slug=$1', [slug]);
        const target = `${seo.SITE_ORIGIN}/blog/${encodeURIComponent(redirect.to_slug)}`;
        res.vary('X-Azmoonik-Client');
        publicCache(res, 300);
        if (req.headers['x-azmoonik-client'] !== 'spa') return res.redirect(Number(redirect.status_code) === 302 ? 302 : 301, target);
        return res.json({ success: true, data: { redirectTo: `/blog/${encodeURIComponent(redirect.to_slug)}`, statusCode: redirect.status_code } });
      }
      throw new HttpError(404, 'این مقاله منتشر نشده یا وجود ندارد.');
    }
    // canonical and noindex are returned so the public page can keep canonical/robots in sync.
    publicCache(res, 60);
    res.json({ success: true, data: { post: row } });
  } catch (error) { return fail(res, error, 'دریافت مقاله انجام نشد'); }
};

const getSitemap = async (_req, res) => {
  try {
    const fixed = [
      ['/', 1.0], ['/about', 0.5], ['/blog', 0.8], ['/contact', 0.4], ['/faq', 0.4], ['/terms', 0.2], ['/privacy', 0.2],
    ];
    const posts = await db.query(
      `SELECT slug,canonical_url,published_at,updated_at FROM content_posts
       WHERE status='published' AND robots_index=TRUE AND published_at IS NOT NULL AND published_at<=NOW()
       ORDER BY published_at DESC`
    );
    const urls = fixed.map(([loc, priority]) => `<url><loc>${escapeXml(`${seo.SITE_ORIGIN}${loc}`)}</loc><changefreq>weekly</changefreq><priority>${priority}</priority></url>`);
    for (const post of posts.rows) {
      const loc = post.canonical_url || `${seo.SITE_ORIGIN}/blog/${encodeURIComponent(post.slug)}`;
      const lastmod = new Date(post.updated_at || post.published_at).toISOString();
      urls.push(`<url><loc>${escapeXml(loc)}</loc><lastmod>${escapeXml(lastmod)}</lastmod><changefreq>monthly</changefreq><priority>0.7</priority></url>`);
    }
    res.setHeader('Content-Type', 'application/xml; charset=utf-8');
    publicCache(res, 300);
    res.send(`<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${urls.join('')}</urlset>`);
  } catch (error) { return fail(res, error, 'ساخت نقشه سایت انجام نشد'); }
};

module.exports = {
  getAdminOverview,
  listAdminPosts,
  getAdminPost,
  createPost,
  updatePost,
  archivePost,
  analyzePost,
  getPostRevisions,
  restoreRevision,
  listRedirects,
  createRedirect,
  deleteRedirect,
  generateDraft,
  listPublicPosts,
  getPublicCategories,
  getPublicPost,
  getSitemap,
};
