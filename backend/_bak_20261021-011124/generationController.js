// controllers/generationController.js
const OpenAI = require('openai');
const db = require('../config/db');
const svc = require('../services/subscriptionService');
const logger = require('../utils/logger');
const { prepareSource, buildGenerationPrompt } = require('../utils/examGeneration');

const client = new OpenAI({
  baseURL: process.env.GAPGPT_BASE_URL || 'https://api.gapgpt.app/v1',
  apiKey: process.env.GAPGPT_API_KEY,
  timeout: Number(process.env.GENERATION_TIMEOUT_MS || 120000),
  maxRetries: 1,
});

const EXAM_TYPES = ['ترکیبی', 'چهارگزینه‌ای', 'جای‌خالی', 'درست/نادرست', 'پاسخ‌کوتاه'];
const DIFFICULTIES = ['آسان', 'متوسط', 'سخت'];

let aiUsageTableEnsured = false;
async function ensureAiUsageTable() {
  if (aiUsageTableEnsured) return;
  await db.query(`
    CREATE TABLE IF NOT EXISTS ai_generation_usage (
      id SERIAL PRIMARY KEY,
      user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      period_start DATE NOT NULL,
      requests_used INTEGER NOT NULL DEFAULT 0,
      input_chars_used INTEGER NOT NULL DEFAULT 0,
      questions_requested INTEGER NOT NULL DEFAULT 0,
      created_at TIMESTAMP DEFAULT NOW(),
      updated_at TIMESTAMP DEFAULT NOW(),
      UNIQUE(user_id, period_start)
    )
  `);
  await db.query(`CREATE INDEX IF NOT EXISTS idx_ai_generation_usage_user_period ON ai_generation_usage(user_id, period_start DESC)`);
  aiUsageTableEnsured = true;
}

function aiDailyLimitForRole(role) {
  if (role === 'admin') return Number(process.env.AI_DAILY_GENERATION_LIMIT_ADMIN || 500);
  if (role === 'teacher' || role === 'university') return Number(process.env.AI_DAILY_GENERATION_LIMIT_TEACHER || 80);
  return Number(process.env.AI_DAILY_GENERATION_LIMIT || 40);
}

async function reserveAiGenerationQuota(userId, role, { inputChars, questions }) {
  await ensureAiUsageTable();
  const clientDb = await db.pool.connect();
  const periodStart = new Date();
  periodStart.setHours(0, 0, 0, 0);
  const limit = aiDailyLimitForRole(role);
  try {
    await clientDb.query('BEGIN');
    await clientDb.query(
      `INSERT INTO ai_generation_usage (user_id, period_start, requests_used, input_chars_used, questions_requested)
       VALUES ($1, $2, 0, 0, 0)
       ON CONFLICT (user_id, period_start) DO NOTHING`,
      [userId, periodStart]
    );
    const locked = await clientDb.query(
      `SELECT * FROM ai_generation_usage WHERE user_id = $1 AND period_start = $2 FOR UPDATE`,
      [userId, periodStart]
    );
    const row = locked.rows[0];
    const used = Number(row?.requests_used || 0);
    if (limit >= 0 && used + 1 > limit) {
      await clientDb.query('ROLLBACK');
      return { allowed: false, used, limit, remaining: Math.max(0, limit - used) };
    }
    const updated = await clientDb.query(
      `UPDATE ai_generation_usage
       SET requests_used = requests_used + 1,
           input_chars_used = input_chars_used + $1,
           questions_requested = questions_requested + $2,
           updated_at = NOW()
       WHERE id = $3
       RETURNING *`,
      [inputChars, questions, row.id]
    );
    await clientDb.query('COMMIT');
    return { allowed: true, usage: updated.rows[0], limit, remaining: Math.max(0, limit - used - 1) };
  } catch (error) {
    try { await clientDb.query('ROLLBACK'); } catch (_) {}
    throw error;
  } finally {
    clientDb.release();
  }
}

async function refundAiGenerationQuota(userId) {
  try {
    const periodStart = new Date();
    periodStart.setHours(0, 0, 0, 0);
    await db.query(
      `UPDATE ai_generation_usage
       SET requests_used = GREATEST(0, requests_used - 1), updated_at = NOW()
       WHERE user_id = $1 AND period_start = $2`,
      [userId, periodStart]
    );
  } catch (error) {
    logger.warn('AI quota refund failed:', error.message);
  }
}

function examTypeToInternal(examType) {
  return {
    'چهارگزینه‌ای': 'mcq',
    'درست/نادرست': 'tf',
    'جای‌خالی': 'fitb',
    'پاسخ‌کوتاه': 'short',
    'ترکیبی': 'mixed',
  }[examType] || 'mixed';
}

function safeText(value, max) {
  return String(value || '').replace(/[\u0000-\u001F\u007F]/g, ' ').trim().slice(0, max);
}

function buildPrompt(config, sourceText) {
  return buildGenerationPrompt(config, sourceText);
}

function parseJsonContent(content) {
  let text = String(content || '').trim().replace(/```json\s*/gi, '').replace(/```\s*/g, '').trim();
  const first = text.indexOf('{');
  const last = text.lastIndexOf('}');
  if (first === -1 || last === -1 || last <= first) throw new Error('پاسخ تولیدشده قابل خواندن نبود');
  text = text.slice(first, last + 1);
  return JSON.parse(text);
}

function normalizeExam(data, config) {
  if (!data || typeof data !== 'object') data = {};
  if (!data.exam || typeof data.exam !== 'object') data.exam = {};
  const questions = Array.isArray(data.exam.questions) ? data.exam.questions : [];
  if (!questions.length) throw new Error('هیچ سوالی تولید نشد. لطفاً متن دیگری را امتحان کنید.');

  const requestedType = examTypeToInternal(config.exam_type);
  const difficultyLevel = config.difficulty === 'آسان' ? 1 : config.difficulty === 'سخت' ? 5 : 3;

  data.exam.id = safeText(data.exam.id, 80) || `exam_${Date.now()}`;
  data.exam.title = safeText(data.exam.title, 160) || `آزمون ${config.exam_type}`;
  data.exam.type = requestedType;
  data.exam.difficulty = config.difficulty;
  data.exam.questions = questions.slice(0, config.num_questions).map((q, i) => {
    const type = requestedType === 'mixed' ? (['mcq', 'tf', 'fitb', 'short'].includes(q.type) ? q.type : 'mcq') : requestedType;
    const fixed = {
      q_id: safeText(q.q_id, 40) || `q_${i + 1}`,
      type,
      prompt: safeText(q.prompt, 1200) || `سوال ${i + 1}`,
      options: [],
      correct_answer: safeText(q.correct_answer, 1000),
      concept_tags: Array.isArray(q.concept_tags) ? q.concept_tags.slice(0, 5).map(t => safeText(t, 40)).filter(Boolean) : [],
      difficulty: difficultyLevel,
      points: Math.max(1, Math.min(10, Number(q.points) || 2)),
      explanation: safeText(q.explanation, 800),
      solution_steps: safeText(q.solution_steps, 1200),
      common_mistake: safeText(q.common_mistake, 400),
    };

    if (type === 'mcq') {
      const opts = Array.isArray(q.options) ? q.options.slice(0, 4) : [];
      while (opts.length < 4) opts.push({ id: String.fromCharCode(97 + opts.length), text: `گزینه ${opts.length + 1}`, is_correct: opts.length === 0 });
      let hasCorrect = false;
      fixed.options = opts.map((opt, idx) => {
        const isCorrect = opt.is_correct === true && !hasCorrect;
        if (isCorrect) hasCorrect = true;
        return { id: safeText(opt.id, 10) || String.fromCharCode(97 + idx), text: safeText(opt.text, 700) || `گزینه ${idx + 1}`, is_correct: isCorrect };
      });
      if (!hasCorrect) fixed.options[0].is_correct = true;
      fixed.correct_answer = '';
    } else if (type === 'tf') {
      fixed.options = [
        { id: 'true', text: 'درست', is_correct: true },
        { id: 'false', text: 'نادرست', is_correct: false },
      ];
      fixed.correct_answer = '';
    } else {
      fixed.options = [];
      if (type === 'fitb' && !fixed.prompt.includes('______')) fixed.prompt += ' ______';
      fixed.correct_answer = fixed.correct_answer || 'پاسخ صحیح';
    }
    return fixed;
  });

  data.grading_instructions = data.grading_instructions || { weights: { mcq: 1, tf: 1, fitb: 2, short: 2 } };
  data.feedback_template = data.feedback_template || { fa: `${safeText(config.user_name, 60) || 'کاربر'} عزیز، نمره شما {{score}} از {{total}} است.` };
  data.ui_theme = data.ui_theme || { primary: '#1E40AF', accent: '#3B82F6', background: '#F9FAFB', text_on_primary: '#FFFFFF' };
  return data;
}

const generateExam = async (req, res) => {
  try {
    if (!process.env.GAPGPT_API_KEY) {
      return res.status(503).json({ success: false, message: 'سرویس ساخت آزمون در حال حاضر پیکربندی نشده است' });
    }

    const userId = req.user.id;
    const config = req.body || {};
    config.source_text = safeText(config.source_text, Number(process.env.GENERATION_SOURCE_MAX_CHARS || 12000));
    config.exam_type = EXAM_TYPES.includes(config.exam_type) ? config.exam_type : 'ترکیبی';
    config.difficulty = DIFFICULTIES.includes(config.difficulty) ? config.difficulty : 'متوسط';
    config.num_questions = Math.max(1, Math.min(100, Number(config.num_questions) || 5));
    config.user_name = safeText(config.user_name, 80);
    config.chapter_filter = safeText(config.chapter_filter, 120);
    config.chapter_filter_end = safeText(config.chapter_filter_end, 120);
    const prepared = prepareSource(config);
    if (prepared.text && prepared.text.length >= 10) config.source_text = prepared.text;

    if (config.source_text.length < 10) {
      return res.status(400).json({ success: false, message: 'متن منبع باید حداقل ۱۰ کاراکتر باشد' });
    }

    const examCheck = await svc.checkLimit(userId, 'exam_generation', { amount: 1 });
    if (!examCheck.allowed) {
      return res.status(429).json({ success: false, message: examCheck.message, error: 'LIMIT_REACHED', redirect: examCheck.redirect || '/dashboard/subscription' });
    }
    const qCheck = await svc.checkLimit(userId, 'exam_questions_per_exam', { capValue: config.num_questions });
    if (!qCheck.allowed) {
      return res.status(429).json({ success: false, message: qCheck.message, error: 'QUESTION_LIMIT_EXCEEDED', redirect: qCheck.redirect || '/dashboard/subscription' });
    }
    const sizeMB = Buffer.byteLength(config.source_text, 'utf8') / (1024 * 1024);
    const fileCheck = await svc.checkLimit(userId, 'file_upload_size', { capValue: sizeMB });
    if (!fileCheck.allowed) {
      return res.status(429).json({ success: false, message: `حجم متن منبع بیش از حد مجاز پلن شما است`, error: 'FILE_SIZE_LIMIT', redirect: fileCheck.redirect || '/dashboard/subscription' });
    }

    // Cost control مستقل از quota اشتراک: هر call واقعی به Gemini قبل از ارسال reserve می‌شود.
    // این مانع abuse مالی می‌شود حتی اگر کاربر آزمون ساخته‌شده را ذخیره نکند.
    const aiReserve = await reserveAiGenerationQuota(userId, req.user.role, {
      inputChars: config.source_text.length,
      questions: config.num_questions
    });
    if (!aiReserve.allowed) {
      return res.status(429).json({
        success: false,
        message: `سقف روزانه ساخت آزمون با سرویس تولید سوال تکمیل شده است. لطفاً بعداً دوباره تلاش کنید.`,
        error: 'AI_DAILY_LIMIT_REACHED',
        limit: { used: aiReserve.used, max: aiReserve.limit, remaining: aiReserve.remaining }
      });
    }

    try {
      const prompt = buildPrompt(config, config.source_text);
      const response = await client.chat.completions.create({
        model: process.env.GENERATION_MODEL || 'gemini-2.5-flash',
        messages: [
          { role: 'system', content: 'تو طراح آزمون آموزشی هستی. فقط JSON معتبر برمی‌گردانی. سوالات باید اصیل، از محتوای درسی، و بدون کپی تمرین کتاب باشند.' },
          { role: 'user', content: prompt },
        ],
        temperature: prepared.isStem ? 0.55 : 0.4,
        max_tokens: Number(process.env.GENERATION_MAX_TOKENS || 8192),
      });

      const raw = response.choices?.[0]?.message?.content || '';
      const parsed = parseJsonContent(raw);
      const data = normalizeExam(parsed, config);
      res.json({ success: true, data, meta: { aiUsage: { remainingToday: aiReserve.remaining, dailyLimit: aiReserve.limit } } });
    } catch (genError) {
      await refundAiGenerationQuota(userId);
      throw genError;
    }
  } catch (error) {
    logger.error('Generate exam error:', error.message);
    res.status(500).json({ success: false, message: 'خطا در ساخت آزمون. لطفاً دوباره تلاش کنید.' });
  }
};

module.exports = { generateExam };
