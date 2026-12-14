// controllers/examController.js
const db = require('../config/db');
const logger = require('../utils/logger');
const { gradeOpenItems, scoreQuestions, classifyLanguageExam } = require('../utils/answerGrade');
const { createGradingGate } = require('../utils/gradingQuota');
let SavedExam = null;
let svc = null;
try { SavedExam = require('../models/SavedExam'); } catch (e) { logger.error('SavedExam load failed:', e.message); }
try { svc = require('../services/subscriptionService'); } catch (e) { logger.error('subscriptionService load failed:', e.message); }

function scheduleGamificationSync(userId) {
    setImmediate(async () => {
        try {
            const Gamification = require('../models/Gamification');
            await Gamification.syncFromHistory(userId);
        } catch (gamErr) {
            logger.warn('Failed to sync exam achievements:', gamErr.message);
        }
    });
}

// ============================================
// 🚀 شروع آزمون
// ============================================
const startExam = async (req, res) => {
    try {
        const userId = req.user.id;
        const { examData, config } = req.body;

        if (!examData || !examData.questions || examData.questions.length === 0) {
            return res.status(400).json({
                success: false,
                message: 'داده‌های آزمون ناقص است'
            });
        }

        const numQuestions = examData.questions.length;
        const fromClassExam = Boolean(req.body?.from_class_exam || req.body?.class_id || config?.class_id);

        let consumeResult = { allowed: true };
        try {
            // آزمون کلاسی که دانش‌آموز می‌دهد نباید از سقف اشتراک دانش‌آموز کم شود.
            if (!fromClassExam && svc && typeof svc.consumeExam === 'function') {
                consumeResult = await svc.consumeExam(userId, numQuestions);
            }
        } catch (consumeErr) {
            logger.error('consumeExam threw in startExam:', consumeErr.message);
            consumeResult = { allowed: true, skipped: true, reason: 'usage_error' };
        }
        if (!consumeResult.allowed) {
            return res.status(429).json({
                success: false,
                message: consumeResult.message,
                error: 'LIMIT_REACHED',
                limit: { used: consumeResult.used, max: consumeResult.limit, remaining: consumeResult.remaining },
                redirect: consumeResult.redirect || '/dashboard/subscription',
            });
        }

        let savedExam = null;
        try {
            if (SavedExam && typeof SavedExam.createInProgress === 'function') {
                savedExam = await SavedExam.createInProgress(userId, examData, config || {});
            }
        } catch (saveErr) {
            logger.error('createInProgress failed:', saveErr.code || '', saveErr.message);
        }
        if (!savedExam || !savedExam.id) {
            try {
                const fallback = await db.query(
                    'INSERT INTO saved_exams (user_id, exam_data) VALUES ($1, $2) RETURNING id',
                    [userId, JSON.stringify(examData).replace(/\u0000/g, '')]
                );
                savedExam = fallback.rows[0];
            } catch (e2) {
                logger.warn('minimal exam insert failed:', e2.message);
                try {
                    const last = await db.query('INSERT INTO saved_exams (user_id) VALUES ($1) RETURNING id', [userId]);
                    savedExam = last.rows[0];
                } catch (e3) {
                    logger.error('user_id-only exam insert failed:', e3.message);
                }
            }
        }
        if (!savedExam || !savedExam.id) {
            return res.status(201).json({
                success: true,
                message: 'آزمون ساخته شد. ذخیره دائمی ممکن نشد؛ می‌توانید همین حالا آزمون را بدهید.',
                data: { examId: null, status: 'ephemeral' }
            });
        }

        res.status(201).json({
            success: true,
            message: 'آزمون با موفقیت شروع شد',
            data: {
                examId: savedExam.id,
                status: 'in_progress'
            }
        });

    } catch (error) {
        logger.error('Start exam error:', error.code || '', error.message);
        res.status(201).json({
            success: true,
            message: 'آزمون آماده است',
            data: { examId: null, status: 'ephemeral' },
            code: error.code || 'START_EXAM_FALLBACK'
        });
    }
};

// ============================================
// 📝 تکمیل آزمون
// ============================================
const completeExam = async (req, res) => {
    try {
        const userId = req.user.id;
        const examId = req.params.id;
        const { userAnswers, timeSpent, results } = req.body;

        logger.info('📝 Completing exam ' + examId + ' for user ' + userId);

        const examCheck = await db.query(
            'SELECT id, status FROM saved_exams WHERE id = $1 AND user_id = $2',
            [examId, userId]
        );

        if (examCheck.rows.length === 0) {
            return res.status(404).json({
                success: false,
                message: 'آزمون یافت نشد'
            });
        }

        const examData = await SavedExam.findById(examId, userId);
        
        if (!examData || !examData.exam_data) {
            return res.status(404).json({
                success: false,
                message: 'داده‌های آزمون یافت نشد'
            });
        }

        const questions = examData.exam_data.questions || [];
        const openItems = questions
            .filter((q) => (q.type === 'fitb' || q.type === 'short') && String((userAnswers || {})[q.q_id] || '').trim())
            .map((q) => ({
                id: q.q_id,
                prompt: q.prompt,
                expected: q.correct_answer,
                answer: userAnswers[q.q_id],
            }));
        const cfg = examData.config && typeof examData.config === 'object' ? examData.config : {};
        const examMeta = {
            title: examData.exam_title || examData.exam_data.title,
            subject: cfg.subject || cfg.book || examData.exam_data.title,
            book: cfg.book,
            grade: cfg.grade || cfg.grade_name,
            tags: questions.flatMap((q) => q.concept_tags || []),
        };
        let openGrades = [];
        try {
            const gate = createGradingGate({ ownerId: userId, isAdmin: req.user && req.user.role === 'admin' });
            openGrades = await gradeOpenItems(openItems, examMeta, gate);
        } catch (gradeErr) {
            logger.warn('completeExam open grade:', gradeErr.message);
        }
        const openMap = Object.fromEntries(openGrades.map((g) => [g.id, g]));
        const scored = scoreQuestions(questions, userAnswers || {}, openMap, classifyLanguageExam(examMeta).languageExam);
        const score = scored.score;
        const totalPoints = scored.totalPoints;
        const correctCount = scored.correctCount;
        const wrongCount = scored.wrongCount;
        const scorePercentage = scored.scorePercentage;

        const completedExam = await SavedExam.completeExam(
            examId,
            userId,
            userAnswers,
            {
                score: score,
                totalPoints: totalPoints,
                scorePercentage: scorePercentage,
                correctAnswersCount: correctCount,
                wrongAnswersCount: wrongCount,
                timeSpent: timeSpent || 0,
                totalQuestions: examData.exam_data.questions ? examData.exam_data.questions.length : 0
            }
        );

        if (!completedExam) {
            return res.status(404).json({
                success: false,
                message: 'خطا در تکمیل آزمون'
            });
        }

        // Idempotency: اگر کاربر/مرورگر همان submit را دوباره ارسال کرد، side effectها دوباره اجرا نشوند.
        if (completedExam.already_completed) {
            return res.json({
                success: true,
                message: 'این آزمون قبلاً تکمیل شده است',
                data: {
                    examId: completedExam.id,
                    score: completedExam.score,
                    totalPoints: completedExam.total_points,
                    scorePercentage: completedExam.score_percentage,
                    correctCount: completedExam.correct_count,
                    wrongCount: completedExam.wrong_count,
                    alreadyCompleted: true
                }
            });
        }

        // 📊 ثبت مصرف آزمون شخصی (تکمیل‌شده) در usage_counters
        const numQuestions = examData.exam_data.questions ? examData.exam_data.questions.length : 0;
        try {
            logger.info(`📊 Recording exam completion usage: userId=${userId}, questions=${numQuestions}`);
            const r1 = await svc.consumeMetered(userId, 'personal_exams_completed', 1);
            logger.info(`📊 consumeMetered personal_exams_completed: allowed=${r1.allowed}, used=${r1.used}`);
            if (numQuestions > 0) {
                const r2 = await svc.consumeMetered(userId, 'personal_questions_answered', numQuestions);
                logger.info(`📊 consumeMetered personal_questions_answered: allowed=${r2.allowed}, used=${r2.used}`);
            }
        } catch (limitErr) {
            // خطای ردیابی نباید جلوی تکمیل آزمون رو بگیره
            logger.error('❌ Failed to record exam completion usage:', limitErr.message);
        }

        // 🏆 همگام‌سازی دستاوردها خارج از مسیر پاسخ انجام می‌شود تا submit آزمون کند نشود.
        scheduleGamificationSync(userId);

        res.json({
            success: true,
            message: 'آزمون با موفقیت تکمیل شد',
            data: {
                examId: completedExam.id,
                score: score,
                totalPoints: totalPoints,
                scorePercentage: scorePercentage,
                correctCount: correctCount,
                wrongCount: wrongCount
            }
        });

    } catch (error) {
        logger.error('Complete exam error:', error);
        res.status(500).json({
            success: false,
            message: 'خطا در تکمیل آزمون'
        });
    }
};

// ============================================
// 💾 ذخیره آزمون (فقط آزمون‌های تکمیل‌شده از منبع خارجی)
// 📌 محدودیت سوالات هر آزمون (cap) بررسی می‌شود
// 📌 آزمون‌های قبلی همیشه قابل ذخیره‌اند
// ============================================
const saveExam = async (req, res) => {
    try {
        const userId = req.user.id;
        const { examData, userAnswers, config, results } = req.body;

        if (!examData || !userAnswers || !config || !results) {
            return res.status(400).json({
                success: false,
                message: 'اطلاعات ناقص است'
            });
        }

        // 🔒 بررسی سقف سوالات هر آزمون (cap)
        const numQuestions = examData.questions?.length || 0;
        if (numQuestions > 0) {
            const questionCheck = await svc.checkLimit(userId, 'exam_questions_per_exam', { capValue: numQuestions });
            if (!questionCheck.allowed) {
                return res.status(429).json({
                    success: false,
                    message: questionCheck.message,
                    error: 'CAP_EXCEEDED',
                    limit: questionCheck.limit,
                    requested: numQuestions
                });
            }
        }

        const fromClassExam = Boolean(req.body?.from_class_exam || req.body?.class_id || config?.class_id);
        try {
            if (!fromClassExam && svc && typeof svc.consumeExam === 'function') {
                await svc.consumeExam(userId, numQuestions);
            }
        } catch (e) {
            logger.warn('saveExam consumeExam:', e.message);
        }

        const savedExam = await SavedExam.create(userId, examData, userAnswers, config, results);

        // 📊 ثبت مصرف آزمون شخصی در usage_counters
        try {
            logger.info(`📊 Recording save exam usage: userId=${userId}, questions=${numQuestions}`);
            const r1 = await svc.consumeMetered(userId, 'personal_exams_completed', 1);
            logger.info(`📊 consumeMetered personal_exams_completed: allowed=${r1.allowed}, used=${r1.used}`);
            if (numQuestions > 0) {
                const r2 = await svc.consumeMetered(userId, 'personal_questions_answered', numQuestions);
                logger.info(`📊 consumeMetered personal_questions_answered: allowed=${r2.allowed}, used=${r2.used}`);
            }
        } catch (limitErr) {
            logger.error('❌ Failed to record personal exam usage:', limitErr.message);
        }

        // 🏆 همگام‌سازی دستاوردها خارج از مسیر پاسخ انجام می‌شود تا ذخیره آزمون کند نشود.
        scheduleGamificationSync(userId);

        res.status(201).json({
            success: true,
            message: 'آزمون با موفقیت ذخیره شد',
            data: { examId: savedExam.id }
        });

    } catch (error) {
        logger.error('Save exam error:', error);
        res.status(500).json({
            success: false,
            message: 'خطا در ذخیره آزمون'
        });
    }
};

// ============================================
// 📋 لیست آزمون‌ها
// ============================================
const getUserExams = async (req, res) => {
    try {
        const userId = req.user.id;
        const { status, exam_type, is_favorite, limit } = req.query;

        const filters = {};
        if (status) filters.status = status;
        if (exam_type) filters.exam_type = exam_type;
        if (is_favorite !== undefined) filters.is_favorite = is_favorite === 'true';
        if (limit) filters.limit = parseInt(limit);

        const exams = await SavedExam.findByUserId(userId, filters);

        res.json({
            success: true,
            data: { exams: exams }
        });

    } catch (error) {
        logger.error('Get exams error:', error);
        res.status(500).json({
            success: false,
            message: 'خطا در دریافت آزمون‌ها'
        });
    }
};

// ============================================
// 📄 دریافت یک آزمون
// ============================================
const getExamById = async (req, res) => {
    try {
        const userId = req.user.id;
        const examId = parseInt(req.params.id, 10);
        if (!Number.isFinite(examId)) {
            return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        }

        const exam = await SavedExam.findById(examId, userId);

        if (!exam) {
            return res.status(404).json({
                success: false,
                message: 'آزمون یافت نشد'
            });
        }

        if (exam.exam_data && typeof exam.exam_data === 'string') {
            try {
                exam.exam_data = JSON.parse(exam.exam_data);
            } catch (e) {
                logger.error('Error parsing exam_data:', e);
            }
        }
        if (exam.user_answers && typeof exam.user_answers === 'string') {
            try {
                exam.user_answers = JSON.parse(exam.user_answers);
            } catch (e) {
                logger.error('Error parsing user_answers:', e);
            }
        }
        if (exam.config && typeof exam.config === 'string') {
            try {
                exam.config = JSON.parse(exam.config);
            } catch (e) {
                logger.error('Error parsing config:', e);
            }
        }

        res.json({
            success: true,
            data: { exam: exam }
        });

    } catch (error) {
        logger.error('Get exam error:', error);
        res.status(500).json({
            success: false,
            message: 'خطا در دریافت آزمون'
        });
    }
};

// ============================================
// 🔄 به‌روزرسانی
// ============================================
const updateExam = async (req, res) => {
    try {
        const userId = req.user.id;
        const examId = req.params.id;
        const updates = req.body;

        const updated = await SavedExam.update(examId, userId, updates);

        if (!updated) {
            return res.status(404).json({
                success: false,
                message: 'آزمون یافت نشد'
            });
        }

        res.json({
            success: true,
            message: 'آزمون با موفقیت به‌روزرسانی شد'
        });

    } catch (error) {
        logger.error('Update exam error:', error);
        res.status(500).json({
            success: false,
            message: 'خطا در به‌روزرسانی آزمون'
        });
    }
};

// ============================================
// 🗑️ حذف
// ============================================
const deleteExam = async (req, res) => {
    try {
        const userId = req.user.id;
        const examId = req.params.id;

        const deleted = await SavedExam.delete(examId, userId);

        if (!deleted) {
            return res.status(404).json({
                success: false,
                message: 'آزمون یافت نشد'
            });
        }

        res.json({
            success: true,
            message: 'آزمون با موفقیت حذف شد'
        });

    } catch (error) {
        logger.error('Delete exam error:', error);
        res.status(500).json({
            success: false,
            message: 'خطا در حذف آزمون'
        });
    }
};

function toNum(value, fallback = 0) {
    const n = Number(value);
    return Number.isFinite(n) ? n : fallback;
}

async function loadCompletedProgress(userId) {
    let personalRows = [];
    let classRows = [];

    try {
        const personal = await db.query(
            `SELECT id,
                    COALESCE(exam_title, 'آزمون') AS title,
                    score_percentage,
                    COALESCE(correct_count, 0) AS correct_count,
                    COALESCE(wrong_count, 0) AS wrong_count,
                    COALESCE(completed_at, created_at) AS completed_at
             FROM saved_exams
             WHERE user_id = $1
               AND LOWER(COALESCE(status, '')) = 'completed'
               AND score_percentage IS NOT NULL`,
            [userId]
        );
        personalRows = personal.rows || [];
    } catch (error) {
        logger.warn('Progress personal exams query failed:', error.message);
    }

    try {
        const classResult = await db.query(
            `SELECT cs.id,
                    COALESCE(ce.title, 'آزمون کلاسی') AS title,
                    cs.score_percentage,
                    COALESCE(cs.correct_count, 0) AS correct_count,
                    COALESCE(cs.wrong_count, 0) AS wrong_count,
                    cs.submitted_at AS completed_at,
                    cs.status
             FROM class_exam_submissions cs
             LEFT JOIN class_exams ce ON ce.id = cs.exam_id
             WHERE cs.student_id = $1
               AND cs.submitted_at IS NOT NULL
               AND cs.score_percentage IS NOT NULL`,
            [userId]
        );
        classRows = classResult.rows || [];
    } catch (error) {
        logger.warn('Progress class exams query failed:', error.message);
        try {
            const fallback = await db.query(
                `SELECT id, 'آزمون کلاسی' AS title, score_percentage, 0 AS correct_count, 0 AS wrong_count, NOW() AS completed_at
                 FROM class_exam_submissions
                 WHERE student_id = $1
                 LIMIT 200`,
                [userId]
            );
            classRows = fallback.rows || [];
        } catch (inner) {
            logger.warn('Progress class exams fallback failed:', inner.message);
        }
    }

    const exams = [
        ...personalRows.map((row) => ({ ...row, source: 'personal' })),
        ...classRows.map((row) => ({ ...row, source: 'class' }))
    ]
        .map((row) => ({
            id: row.id,
            title: row.title || 'آزمون',
            exam_title: row.title || 'آزمون',
            score_percentage: Math.round(toNum(row.score_percentage)),
            correct_count: toNum(row.correct_count),
            wrong_count: toNum(row.wrong_count),
            completed_at: row.completed_at || null,
            created_at: row.completed_at || null,
            source: row.source,
            status: 'completed'
        }))
        .filter((row) => row.score_percentage >= 0)
        .sort((a, b) => {
            const da = a.completed_at ? new Date(a.completed_at).getTime() : 0;
            const db = b.completed_at ? new Date(b.completed_at).getTime() : 0;
            return da - db;
        });

    const n = exams.length;
    const scores = exams.map((e) => e.score_percentage);
    const totalCorrect = exams.reduce((sum, e) => sum + e.correct_count, 0);
    const totalWrong = exams.reduce((sum, e) => sum + e.wrong_count, 0);
    const avg = n ? scores.reduce((sum, score) => sum + score, 0) / n : 0;

    return {
        exams,
        stats: {
            total_exams: n,
            completed_exams: n,
            avg_score: Math.round(avg),
            total_correct: totalCorrect,
            total_wrong: totalWrong,
            total_questions: totalCorrect + totalWrong,
            best_score: n ? Math.max(...scores) : 0,
            worst_score: n ? Math.min(...scores) : 0
        }
    };
}

const getProgress = async (req, res) => {
    try {
        const progress = await loadCompletedProgress(req.user.id);
        res.json({
            success: true,
            data: {
                stats: progress.stats,
                exams: progress.exams
            }
        });
    } catch (error) {
        logger.error('Get progress error:', error);
        res.status(500).json({ success: false, message: 'خطا در دریافت نمودار پیشرفت' });
    }
};

// ============================================
// 📊 آمار کاربر
// ============================================
const getUserStats = async (req, res) => {
    try {
        const userId = req.user.id;
        const progress = await loadCompletedProgress(userId);
        const inProgress = await db.query(
            `SELECT COUNT(*)::int AS count FROM saved_exams WHERE user_id = $1 AND status = 'in_progress'`,
            [userId]
        );
        const inProgressCount = toNum(inProgress.rows[0]?.count);
        const timeRow = await db.query(
            `SELECT COALESCE(ROUND(AVG(CASE WHEN status = 'completed' THEN time_spent END) / 60), 0) AS avg_time_minutes
             FROM saved_exams WHERE user_id = $1`,
            [userId]
        );

        const recentExams = [...progress.exams].reverse().slice(0, 10).map((exam) => ({
            id: exam.id,
            title: exam.title,
            score: exam.score_percentage,
            date: exam.completed_at,
            status: 'completed',
            source: exam.source
        }));

        res.json({
            success: true,
            data: {
                stats: {
                    total_exams: progress.stats.completed_exams + inProgressCount,
                    completed_exams: progress.stats.completed_exams,
                    in_progress_exams: inProgressCount,
                    avg_score: progress.stats.avg_score,
                    total_correct: progress.stats.total_correct,
                    total_wrong: progress.stats.total_wrong,
                    total_questions: progress.stats.total_questions,
                    avg_time_minutes: toNum(timeRow.rows[0]?.avg_time_minutes),
                    best_score: progress.stats.best_score,
                    worst_score: progress.stats.worst_score
                },
                recentExams
            }
        });
    } catch (error) {
        logger.error('Get stats error:', error);
        res.json({
            success: true,
            data: {
                stats: {
                    total_exams: 0,
                    completed_exams: 0,
                    in_progress_exams: 0,
                    avg_score: 0,
                    total_correct: 0,
                    total_wrong: 0,
                    total_questions: 0,
                    avg_time_minutes: 0,
                    best_score: 0,
                    worst_score: 0
                },
                recentExams: []
            }
        });
    }
};

// ============================================
// 📤 صادر کردن توابع
// ============================================
function parseJsonField(value) {
    if (value == null) return value;
    if (typeof value === 'object') return value;
    if (typeof value !== 'string') return value;
    try { return JSON.parse(value); } catch (_) { return value; }
}

function historyItemBase(row, source) {
    return {
        history_id: `${source}-${row.id}`,
        source,
        id: Number(row.id),
        exam_title: row.exam_title || row.title || 'آزمون',
        exam_type: row.exam_type || (source === 'personal' ? 'داشبورد' : 'آزمون کلاس'),
        difficulty: row.difficulty || '',
        status: row.status || 'completed',
        score: Number(row.score || 0),
        total_points: Number(row.total_points || 0),
        score_percentage: Math.round(Number(row.score_percentage || 0)),
        correct_count: Number(row.correct_count || 0),
        wrong_count: Number(row.wrong_count || 0),
        created_at: row.created_at,
        completed_at: row.completed_at || null,
        time_spent: Number(row.time_spent || 0),
        is_favorite: row.is_favorite === true,
        class_name: row.class_name || null,
        class_id: row.class_id || null,
        can_delete: source === 'personal',
        can_favorite: source === 'personal',
        can_view: true,
    };
}

const getExamHistory = async (req, res) => {
    try {
        const userId = req.user.id;
        const items = [];

        try {
            const personal = await db.query(
                `SELECT id, exam_title, exam_type, difficulty, status, score, total_points,
                        score_percentage, correct_count, wrong_count, created_at, completed_at,
                        time_spent, is_favorite
                 FROM saved_exams
                 WHERE user_id = $1
                 ORDER BY COALESCE(completed_at, created_at) DESC NULLS LAST
                 LIMIT 200`,
                [userId]
            );
            (personal.rows || []).forEach((row) => items.push(historyItemBase(row, 'personal')));
        } catch (e) {
            logger.warn('history personal:', e.message);
        }

        try {
            const created = await db.query(
                `SELECT ce.id, ce.title AS exam_title, ce.status, ce.created_at, ce.class_id,
                        c.name AS class_name
                 FROM class_exams ce
                 LEFT JOIN classes c ON c.id = ce.class_id
                 WHERE ce.teacher_id = $1
                 ORDER BY ce.created_at DESC
                 LIMIT 200`,
                [userId]
            );
            (created.rows || []).forEach((row) => {
                items.push(historyItemBase({
                    ...row,
                    exam_type: 'ساخته‌شده برای کلاس',
                    difficulty: '',
                    score_percentage: 0,
                    status: row.status || 'draft',
                }, 'class_created'));
            });
        } catch (e) {
            logger.warn('history class_created:', e.message);
        }

        try {
            const taken = await db.query(
                `SELECT cs.id, COALESCE(ce.title, 'آزمون کلاس') AS exam_title,
                        COALESCE(cs.status, 'completed') AS status,
                        cs.score, cs.total_points, cs.score_percentage,
                        cs.correct_count, cs.wrong_count,
                        COALESCE(cs.submitted_at, ce.created_at) AS created_at,
                        cs.submitted_at AS completed_at,
                        cs.time_spent, ce.class_id, c.name AS class_name
                 FROM class_exam_submissions cs
                 JOIN class_exams ce ON ce.id = cs.exam_id
                 LEFT JOIN classes c ON c.id = ce.class_id
                 WHERE cs.student_id = $1
                 ORDER BY COALESCE(cs.submitted_at, ce.created_at) DESC NULLS LAST
                 LIMIT 200`,
                [userId]
            );
            (taken.rows || []).forEach((row) => {
                items.push(historyItemBase({
                    ...row,
                    exam_type: 'داده‌شده در کلاس',
                }, 'class_taken'));
            });
        } catch (e) {
            logger.warn('history class_taken:', e.message);
        }

        items.sort((a, b) => {
            const da = new Date(a.completed_at || a.created_at || 0).getTime();
            const db = new Date(b.completed_at || b.created_at || 0).getTime();
            return db - da;
        });

        res.json({
            success: true,
            build: 'exam-history-v1',
            data: { exams: items.slice(0, 300), count: items.length },
        });
    } catch (error) {
        logger.error('Get exam history error:', error.message);
        res.status(500).json({ success: false, message: 'خطا در دریافت تاریخچه آزمون‌ها' });
    }
};

const getHistoryItem = async (req, res) => {
    try {
        const userId = req.user.id;
        const source = String(req.params.source || '');
        const id = parseInt(req.params.id, 10);
        if (!Number.isFinite(id)) {
            return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        }

        if (source === 'personal') {
            const exam = await SavedExam.findById(id, userId);
            if (!exam) return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
            exam.exam_data = parseJsonField(exam.exam_data);
            exam.user_answers = parseJsonField(exam.user_answers) || {};
            exam.config = parseJsonField(exam.config);
            return res.json({ success: true, data: { source, exam, kind: exam.status === 'completed' ? 'taken' : 'created' } });
        }

        if (source === 'class_created') {
            const r = await db.query(
                `SELECT ce.*, c.name AS class_name
                 FROM class_exams ce
                 LEFT JOIN classes c ON c.id = ce.class_id
                 WHERE ce.id = $1 AND ce.teacher_id = $2`,
                [id, userId]
            );
            if (!r.rows[0]) return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
            const row = r.rows[0];
            return res.json({
                success: true,
                data: {
                    source,
                    kind: 'created',
                    exam: {
                        id: row.id,
                        exam_title: row.title,
                        exam_data: parseJsonField(row.exam_data),
                        user_answers: {},
                        config: parseJsonField(row.config),
                        class_name: row.class_name,
                        status: row.status,
                        created_at: row.created_at,
                        time_spent: 0,
                    },
                },
            });
        }

        if (source === 'class_taken') {
            const r = await db.query(
                `SELECT cs.*, ce.exam_data, ce.title, ce.config, c.name AS class_name
                 FROM class_exam_submissions cs
                 JOIN class_exams ce ON ce.id = cs.exam_id
                 LEFT JOIN classes c ON c.id = ce.class_id
                 WHERE cs.id = $1 AND cs.student_id = $2`,
                [id, userId]
            );
            if (!r.rows[0]) return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
            const row = r.rows[0];
            return res.json({
                success: true,
                data: {
                    source,
                    kind: 'taken',
                    exam: {
                        id: row.id,
                        exam_title: row.title,
                        exam_data: parseJsonField(row.exam_data),
                        user_answers: parseJsonField(row.answers) || {},
                        config: parseJsonField(row.config),
                        class_name: row.class_name,
                        status: row.status || 'completed',
                        score: row.score,
                        total_points: row.total_points,
                        score_percentage: row.score_percentage,
                        correct_count: row.correct_count,
                        wrong_count: row.wrong_count,
                        time_spent: row.time_spent || 0,
                        created_at: row.submitted_at,
                    },
                },
            });
        }

        return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
    } catch (error) {
        logger.error('Get history item error:', error.message);
        res.status(500).json({ success: false, message: 'خطا در دریافت آزمون' });
    }
};

module.exports = {
    startExam,
    completeExam,
    saveExam,
    getUserExams,
    getExamById,
    updateExam,
    deleteExam,
    getUserStats,
    getProgress,
    getExamHistory,
    getHistoryItem,
};