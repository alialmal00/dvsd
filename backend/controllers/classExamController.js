const logger = require('../utils/logger');
// controllers/classExamController.js
const db = require('../config/db');
const { gradeOpenItems, scoreQuestions, classifyLanguageExam } = require('../utils/answerGrade');
const Notification = require('../models/Notification');
const subscriptionService = require('../services/subscriptionService');
const { stripExamForTaker } = require('../utils/examPrivacy');
const runtime = require('../utils/classExamRuntime');

let gradingColsReady = false;
async function ensureGradingCols() {
    if (gradingColsReady) return;
    try {
        await db.query(`ALTER TABLE class_exam_submissions ADD COLUMN IF NOT EXISTS grading_status TEXT DEFAULT 'final'`);
        await db.query(`ALTER TABLE class_exam_submissions ADD COLUMN IF NOT EXISTS open_review JSONB DEFAULT '[]'::jsonb`);
        gradingColsReady = true;
    } catch (e) {
        logger.warn('ensure grading cols:', e.message);
    }
}

function scheduleGamificationSync(userId) {
    setImmediate(async () => {
        try {
            const Gamification = require('../models/Gamification');
            await Gamification.syncFromHistory(userId);
        } catch (gamErr) {
            logger.warn('Failed to sync class exam achievements:', gamErr.message);
        }
    });
}

// ============================================
// 📝 ایجاد آزمون جدید با بررسی محدودیت‌ها
// ============================================
const createExam = async (req, res) => {
    try {
        const { class_id, title, description, exam_data, config } = req.body;
        const teacherId = req.user.id;

        logger.info('📝 Creating exam for class:', class_id);
        logger.info('👤 Teacher:', teacherId);
        logger.info('📊 Exam data:', { title, questionCount: exam_data?.questions?.length });

        // ============================================
        // 🔥 ۱. بررسی محدودیت‌ها از طریق سرویس مرکزی
        // ============================================

        const ent = await subscriptionService.getEntitlements(teacherId, req.user.role);
        if (!ent.plan || ent.requires_subscription) {
            return res.status(403).json({
                success: false,
                message: 'برای گذاشتن آزمون در کلاس باید اشتراک فعال داشته باشید.',
                error: 'NO_PLAN',
                redirect: '/dashboard/subscription'
            });
        }

        const examFeat = ent.features.exam_generation;
        const qCapFeat = ent.features.exam_questions_per_exam;
        logger.info(`📊 Plan: ${ent.plan.name}, exams: ${examFeat?.used}/${examFeat?.limit}, q/exam cap: ${qCapFeat?.limit}`);

        // سقف سوال در هر آزمون
        const numQuestions = exam_data?.questions?.length || 0;
        if (qCapFeat && qCapFeat.is_enabled && qCapFeat.limit !== null && numQuestions > qCapFeat.limit) {
            return res.status(429).json({
                success: false,
                message: `حداکثر ${qCapFeat.limit} سوال در هر آزمون مجاز است.`,
                error: 'QUESTION_LIMIT_EXCEEDED',
                limit: { max: qCapFeat.limit, requested: numQuestions }
            });
        }

        // سقف حجم متن/فایل منبع (اگر در config ارسال شده باشد)
        const sourceText = config?.source_text || '';
        if (sourceText) {
            const charCount = String(sourceText).length;
            const fileCheck = await subscriptionService.checkLimit(teacherId, 'file_upload_size', { capValue: charCount });
            if (!fileCheck.allowed) {
                return res.status(429).json({
                    success: false,
                    message: `حجم فایل منبع بیش از حد مجاز پلن شما است (حداکثر ${fileCheck.limit} کاراکتر).`,
                    error: 'FILE_SIZE_EXCEEDED',
                    limit: { max: fileCheck.limit, requested: charCount }
                });
            }
        }

        // سقف آزمون ماهانه
        if (examFeat && examFeat.is_enabled && examFeat.limit !== null && examFeat.used >= examFeat.limit) {
            return res.status(429).json({
                success: false,
                message: `سقف ${examFeat.limit} آزمون ماهانه شما کامل شده است.`,
                redirect: '/dashboard/subscription',
                error: 'EXAM_LIMIT_REACHED',
                limit: { used: examFeat.used, max: examFeat.limit }
            });
        }

        // ============================================
        // ✅ ۴. ایجاد آزمون (اگر همه محدودیت‌ها پاس شده باشن)
        // ============================================
        
        // بررسی دسترسی به کلاس
        const classCheck = await db.query(
            'SELECT * FROM classes WHERE id = $1 AND teacher_id = $2 AND status = $3',
            [class_id, teacherId, 'active']
        );

        if (classCheck.rows.length === 0) {
            return res.status(403).json({
                success: false,
                message: 'شما اجازه ایجاد آزمون در این کلاس را ندارید'
            });
        }

        // ذخیره آزمون در دیتابیس
        // ⚠️ source_text فقط برای enforce سقف حجم (بالا) ارسال می‌شود؛
        // قبل از ذخیره حذفش می‌کنیم تا رکورد کلاس با متن منبع سنگین نشود
        const configToStore = runtime.sanitizeConfig(config || {});
        configToStore.max_attempts = Math.min(configToStore.max_attempts, await subscriptionService.getAttemptCapForOwner(teacherId));
        if (configToStore.source_text !== undefined) {
            delete configToStore.source_text;
        }
        const examDataString = JSON.stringify(exam_data);
        const configString = configToStore ? JSON.stringify(configToStore) : null;

        const query = `
            INSERT INTO class_exams (class_id, teacher_id, title, description, exam_data, config, status, created_at)
            VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, 'draft', NOW())
            RETURNING *
        `;
        const values = [class_id, teacherId, title, description || '', examDataString, configString];

        const result = await db.query(query, values);
        const exam = result.rows[0];

        logger.info(`✅ Exam created successfully: ${exam.id}`);

        // ============================================
        // 🔹 ۵. مصرف سهمیه — اتمیک از طریق سرویس مرکزی
        // ============================================
        let consumed = null;
        try {
            consumed = await subscriptionService.consumeExam(teacherId, numQuestions);
        } catch (consumeError) {
            // اگر مصرف سهمیه شکست خورد، آزمون ساخته‌شده را پاک کن تا سیستم Sync بماند
            await db.query('DELETE FROM class_exams WHERE id = $1', [exam.id]);
            throw consumeError;
        }

        if (consumed && !consumed.allowed) {
            // Race نادر: سهمیه بین بررسی و مصرف پر شده
            await db.query('DELETE FROM class_exams WHERE id = $1', [exam.id]);
            return res.status(429).json({
                success: false,
                message: consumed.message,
                redirect: '/dashboard/subscription',
                error: 'EXAM_LIMIT_REACHED',
                limit: { used: consumed.used, max: consumed.limit }
            });
        }

        const updatedUsage = await subscriptionService.getUsage(teacherId);
        const maxExamsPerMonth = examFeat?.limit ?? null;

        res.status(201).json({
            success: true,
            message: 'آزمون با موفقیت ایجاد شد',
            data: { 
                exam: {
                    id: exam.id,
                    title: exam.title,
                    status: exam.status,
                    created_at: exam.created_at
                },
                usage: {
                    exams_used: updatedUsage.exams_used,
                    max_exams: maxExamsPerMonth,
                    questions_used: updatedUsage.questions_used,
                    exams_remaining: maxExamsPerMonth !== null
                        ? Math.max(0, maxExamsPerMonth - updatedUsage.exams_used)
                        : null
                }
            }
        });

    } catch (error) {
        logger.error('❌ Create exam error:', error);
        logger.error('❌ Error stack:', error.stack);
        res.status(500).json({
            success: false,
            message: 'خطا در ایجاد آزمون'
        });
    }
};

// ============================================
// 📊 دریافت محدودیت‌های آزمون معلم (از سرویس مرکزی)
// ============================================
const getTeacherExamLimits = async (req, res) => {
    try {
        const teacherId = req.user.id;

        const ent = await subscriptionService.getEntitlements(teacherId, req.user.role);
        if (!ent.plan || ent.requires_subscription) {
            return res.json({
                success: true,
                data: {
                    requires_subscription: true,
                    plan: { name: 'بدون اشتراک', max_exams_month: 0, max_questions_exam: 0, max_total_questions: 0 },
                    usage: {
                        exams_used: 0,
                        questions_used: 0,
                        max_exams: 0,
                        max_questions: 0,
                        exams_remaining: 0,
                        questions_remaining: 0
                    }
                }
            });
        }

        const examFeat = ent.features.exam_generation;
        const qCapFeat = ent.features.exam_questions_per_exam;

        const maxExams = examFeat?.limit ?? null;
        const maxQPerExam = qCapFeat?.limit ?? null;
        const examsUsed = examFeat?.used ?? 0;
        const questionsUsed = ent.usage.questions_used;
        // 🔄 سقف اشتراک: بین آزمون‌ساز داشبورد و آزمون‌ساز کلاسی «مشترک» است
        // (هر دو از یک شمارنده exams_used / questions_used تغذیه می‌شوند)

        res.json({
            success: true,
            data: {
                plan: {
                    name: ent.plan.name,
                    max_exams_month: maxExams,
                    max_questions_exam: maxQPerExam,
                    max_total_questions: (maxExams || 0) * (maxQPerExam || 0)
                },
                usage: {
                    exams_used: examsUsed,
                    questions_used: questionsUsed,
                    max_exams: maxExams,
                    max_questions: maxQPerExam,
                    max_file_chars: ent.features.file_upload_size?.limit ?? null,
                    max_attempts_per_exam: ent.plan.max_attempts_per_exam ?? 1,
                    exams_remaining: maxExams !== null ? Math.max(0, maxExams - examsUsed) : null,
                    questions_remaining: (maxExams || 0) * (maxQPerExam || 0) > 0
                        ? Math.max(0, (maxExams * maxQPerExam) - questionsUsed)
                        : null
                }
            }
        });

    } catch (error) {
        logger.error('Error getting teacher limits:', error);
        res.status(500).json({
            success: false,
            message: 'خطا در دریافت محدودیت‌ها'
        });
    }
};

// ============================================
// 📋 دریافت آزمون‌های کلاس (معلم)
// ============================================
const getClassExams = async (req, res) => {
    try {
        const classId = req.params.classId;
        const teacherId = req.user.id;
        
        const query = `
            SELECT ce.*, 
                   (SELECT COUNT(*) FROM class_exam_submissions WHERE exam_id = ce.id) as submission_count,
                   (SELECT COALESCE(AVG(score_percentage), 0) FROM class_exam_submissions WHERE exam_id = ce.id) as avg_score
            FROM class_exams ce
            WHERE ce.class_id = $1 AND ce.teacher_id = $2
            ORDER BY ce.created_at DESC
        `;
        
        const result = await db.query(query, [classId, teacherId]);
        
        result.rows.forEach(row => {
            if (row.exam_data && typeof row.exam_data === 'string') {
                try { row.exam_data = JSON.parse(row.exam_data); } catch(e) {}
            }
            if (row.config && typeof row.config === 'string') {
                try { row.config = JSON.parse(row.config); } catch(e) {}
            }
        });
        
        res.json({ success: true, data: { exams: result.rows } });
        
    } catch (error) {
        logger.error('Get class exams error:', error);
        res.status(500).json({ success: false, message: 'خطا در دریافت آزمون‌ها' });
    }
};

// ============================================
// 📄 دریافت یک آزمون
// ============================================
const getExamById = async (req, res) => {
    try {
        const examId = req.params.examId;
        const userId = req.user.id;
        const userRole = req.user.role;
        
        let query = `
            SELECT ce.*, c.name as class_name, c.class_code, u.name as teacher_name
            FROM class_exams ce
            JOIN classes c ON ce.class_id = c.id
            JOIN users u ON ce.teacher_id = u.id
            WHERE ce.id = $1
        `;
        const params = [examId];
        
        if (userRole !== 'admin') {
            query += ` AND (ce.teacher_id = $2 OR c.id IN (SELECT class_id FROM class_members WHERE user_id = $2 AND status = 'active'))`;
            params.push(userId);
        }
        
        const result = await db.query(query, params);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        }
        
        const exam = result.rows[0];
        if (exam.exam_data && typeof exam.exam_data === 'string') {
            exam.exam_data = JSON.parse(exam.exam_data);
        }
        if (exam.config && typeof exam.config === 'string') {
            exam.config = JSON.parse(exam.config);
        }
        const isTeacher = Number(exam.teacher_id) === Number(userId) || userRole === 'admin';
        if (!isTeacher) {
            await runtime.ensureAttemptSchema(db);
            await runtime.decorateStudentExam(db, exam, userId);
        }
        
        res.json({ success: true, data: { exam } });
        
    } catch (error) {
        logger.error('Get exam error:', error);
        res.status(500).json({ success: false, message: 'خطا در دریافت آزمون' });
    }
};

// ============================================
// 🔄 به‌روزرسانی آزمون
// ============================================
const updateExam = async (req, res) => {
    try {
        const examId = req.params.examId;
        const teacherId = req.user.id;
        const { exam_data, config, status, title, description } = req.body;
        
        let examDataJson = null;
        let configJson = null;
        
        if (exam_data) {
            examDataJson = typeof exam_data === 'string' ? exam_data : JSON.stringify(exam_data);
        }
        if (config) {
            const raw = typeof config === 'string' ? JSON.parse(config) : config;
            const current = await db.query(
                `SELECT config FROM class_exams WHERE id = $1 AND teacher_id = $2`,
                [examId, teacherId]
            );
            const prev = runtime.parseJson(current.rows[0] && current.rows[0].config, current.rows[0] && current.rows[0].config) || {};
            if (!raw.results_released_at && prev.results_released_at) {
                raw.results_released_at = prev.results_released_at;
            }
            const cfgNext = runtime.sanitizeConfig({ ...prev, ...raw });
            cfgNext.max_attempts = Math.min(cfgNext.max_attempts, await subscriptionService.getAttemptCapForOwner(teacherId));
            configJson = JSON.stringify(cfgNext);
        }
        
        const query = `
            UPDATE class_exams 
            SET exam_data = COALESCE($1, exam_data),
                config = COALESCE($2, config),
                status = COALESCE($3, status),
                title = COALESCE($4, title),
                description = COALESCE($5, description),
                updated_at = NOW()
            WHERE id = $6 AND teacher_id = $7
            RETURNING *
        `;
        const values = [examDataJson, configJson, status, title, description, examId, teacherId];
        const result = await db.query(query, values);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        }
        
        const exam = result.rows[0];
        if (exam.exam_data && typeof exam.exam_data === 'string') {
            exam.exam_data = JSON.parse(exam.exam_data);
        }
        if (exam.config && typeof exam.config === 'string') {
            exam.config = JSON.parse(exam.config);
        }
        
        res.json({ success: true, message: 'آزمون با موفقیت به‌روزرسانی شد', data: { exam } });
        
    } catch (error) {
        logger.error('Update exam error:', error);
        res.status(500).json({ success: false, message: 'خطا در به‌روزرسانی آزمون' });
    }
};

// ============================================
// 📢 انتشار آزمون
// ============================================
const publishExam = async (req, res) => {
    try {
        const examId = req.params.examId;
        const teacherId = req.user.id;
        
        const query = `
            UPDATE class_exams 
            SET status = 'published', published_at = NOW(), updated_at = NOW()
            WHERE id = $1 AND teacher_id = $2
            RETURNING *
        `;
        const result = await db.query(query, [examId, teacherId]);
        
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        }
        
        const exam = result.rows[0];
        
        // ارسال اعلان به دانش‌آموزان
        const classId = exam.class_id;
        const students = await db.query(
            'SELECT user_id FROM class_members WHERE class_id = $1 AND role = $2 AND status = $3',
            [classId, 'student', 'active']
        );
        try {
            await Notification.sendBulk(
                students.rows.map((s) => s.user_id),
                'exam_reminder',
                `آزمون جدید: ${exam.title}`,
                `آزمون "${exam.title}" در کلاس شما منتشر شد. برای شرکت در آزمون وارد شوید.`,
                `/app/take-class-exam`,
                { exam_id: examId, class_id: classId }
            );
        } catch (notifError) {
            logger.error('Failed to send notification:', notifError.message);
        }
        
        res.json({ success: true, message: 'آزمون با موفقیت منتشر شد', data: { exam } });
        
    } catch (error) {
        logger.error('Publish exam error:', error);
        res.status(500).json({ success: false, message: 'خطا در انتشار آزمون' });
    }
};

// ============================================
// 🗑️ حذف آزمون
// ============================================
const deleteExam = async (req, res) => {
    try {
        const examId = req.params.examId;
        const teacherId = req.user.id;
        
        const result = await db.query(
            'DELETE FROM class_exams WHERE id = $1 AND teacher_id = $2 RETURNING id',
            [examId, teacherId]
        );
        
        if (result.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        }
        
        res.json({ success: true, message: 'آزمون با موفقیت حذف شد' });
        
    } catch (error) {
        logger.error('Delete exam error:', error);
        res.status(500).json({ success: false, message: 'خطا در حذف آزمون' });
    }
};

// ============================================
// 📋 دریافت آزمون‌های دانش‌آموز
// ============================================
const getMyExams = async (req, res) => {
    try {
        const studentId = req.user.id;
        const { classId } = req.query;
        
        await runtime.ensureAttemptSchema(db);
        let query = `
            SELECT ce.*, c.name as class_name, c.class_code, u.name as teacher_name
            FROM class_exams ce
            JOIN classes c ON ce.class_id = c.id
            JOIN class_members cm ON c.id = cm.class_id
            JOIN users u ON ce.teacher_id = u.id
            WHERE cm.user_id = $1 AND cm.status = 'active' AND ce.status = 'published'
        `;
        const params = [studentId];
        
        if (classId) {
            query += ` AND c.id = $2`;
            params.push(classId);
        }
        
        query += ` ORDER BY ce.created_at DESC`;
        
        const result = await db.query(query, params);
        const exams = [];
        for (const row of result.rows) {
            if (row.exam_data && typeof row.exam_data === 'string') {
                try { row.exam_data = JSON.parse(row.exam_data); } catch(e) {}
            }
            if (row.config && typeof row.config === 'string') {
                try { row.config = JSON.parse(row.config); } catch(e) {}
            }
            exams.push(await runtime.decorateStudentExam(db, row, studentId));
        }
        
        res.json({ success: true, data: { exams } });
        
    } catch (error) {
        logger.error('Get my exams error:', error);
        res.status(500).json({ success: false, message: 'خطا در دریافت آزمون‌ها' });
    }
};

// ============================================
// 📝 ثبت پاسخ‌های آزمون
// ============================================
const submitExam = async (req, res) => {
    try {
        const examId = req.params.examId;
        const studentId = req.user.id;
        const { answers, time_spent } = req.body;
        
        const examQuery = `
            SELECT ce.*, c.id as class_id, c.subject as class_subject, c.grade_level as class_grade, c.name as class_name
            FROM class_exams ce
            JOIN classes c ON ce.class_id = c.id
            WHERE ce.id = $1 AND ce.status = 'published'
        `;
        const examResult = await db.query(examQuery, [examId]);
        
        if (examResult.rows.length === 0) {
            return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        }
        
        const exam = examResult.rows[0];
        
        const memberCheck = await db.query(
            'SELECT * FROM class_members WHERE class_id = $1 AND user_id = $2 AND status = $3',
            [exam.class_id, studentId, 'active']
        );
        
        if (memberCheck.rows.length === 0) {
            return res.status(403).json({ success: false, message: 'شما دسترسی به این آزمون ندارید' });
        }
        
        await runtime.ensureAttemptSchema(db);
        await ensureGradingCols();
        if (exam.exam_data && typeof exam.exam_data === 'string') {
            try { exam.exam_data = JSON.parse(exam.exam_data); } catch (_) {}
        }
        if (exam.config && typeof exam.config === 'string') {
            try { exam.config = JSON.parse(exam.config); } catch (_) {}
        }
        const settings = runtime.parseSettings(exam.config);
        const win = runtime.windowStatus(settings);
        if (!win.ok && win.code === 'not_started') {
            return res.status(400).json({ success: false, message: win.message });
        }

        const attemptId = req.body && req.body.attempt_id;
        let row = null;
        if (attemptId) {
            const found = await db.query(
                `SELECT * FROM class_exam_submissions WHERE id = $1 AND exam_id = $2 AND student_id = $3`,
                [attemptId, examId, studentId]
            );
            row = found.rows[0] || null;
        }
        if (!row) {
            const open = await db.query(
                `SELECT * FROM class_exam_submissions WHERE exam_id = $1 AND student_id = $2 AND status = 'in_progress' ORDER BY attempt_no DESC LIMIT 1`,
                [examId, studentId]
            );
            row = open.rows[0] || null;
        }
        if (!row) {
            return res.status(400).json({ success: false, message: 'ابتدا آزمون را شروع کنید' });
        }
        if (row.status === 'completed') {
            return res.json({
                success: true,
                message: 'پاسخ‌های شما قبلاً ثبت شده است',
                data: { ...runtime.resultPayload(exam, row, settings), submission_id: row.id },
            });
        }

        const late = runtime.submitDeadlinePassed(row);
        const saved = runtime.parseJson(row.answers, {}) || {};
        const incoming = answers && typeof answers === 'object' ? answers : {};
        const finalAnswers = late ? saved : { ...saved, ...incoming };

        await db.query(
            `UPDATE class_exam_submissions SET time_spent = $1 WHERE id = $2`,
            [Number(time_spent) || 0, row.id]
        );
        const payload = await runtime.finalizeRow(db, exam, row, finalAnswers, settings);
        const done = (await db.query(`SELECT * FROM class_exam_submissions WHERE id = $1`, [row.id])).rows[0];

        try {
            const numQuestions = (exam.exam_data && exam.exam_data.questions) ? exam.exam_data.questions.length : 0;
            await subscriptionService.consumeMetered(studentId, 'class_exams_taken', 1);
            if (numQuestions > 0) {
                await subscriptionService.consumeMetered(studentId, 'class_questions_answered', numQuestions);
            }
        } catch (limitErr) {
            logger.warn('Failed to record class exam usage:', limitErr.message);
        }
        scheduleGamificationSync(studentId);

        const presented = runtime.resultPayload(exam, done, settings);
        res.json({
            success: true,
            message: 'پاسخ‌های شما با موفقیت ثبت شد',
            data: {
                ...presented,
                submission_id: row.id,
                score: presented.score,
                totalPoints: presented.total_points,
                scorePercentage: presented.score_percentage,
                correctCount: presented.correct_count,
                wrongCount: presented.wrong_count,
                grading_status: payload.gradingStatus,
            },
        });
        
    } catch (error) {
        logger.error('Submit exam error:', error);
        res.status(500).json({ success: false, message: 'خطا در ثبت پاسخ‌ها' });
    }
};

// ============================================
// 📊 دریافت نتایج یک آزمون (معلم)
// ============================================
const getExamResults = async (req, res) => {
    try {
        const examId = req.params.examId;
        const teacherId = req.user.id;
        
        const resultsQuery = `
            SELECT cs.*, u.name as student_name, u.email as student_email
            FROM class_exam_submissions cs
            JOIN users u ON cs.student_id = u.id
            JOIN class_exams ce ON cs.exam_id = ce.id
            WHERE cs.exam_id = $1 AND ce.teacher_id = $2 AND cs.status = 'completed'
            ORDER BY u.name ASC, cs.attempt_no ASC, cs.submitted_at ASC
        `;
        const resultsResult = await db.query(resultsQuery, [examId, teacherId]);
        
        const scores = resultsResult.rows.map((row) => Number(row.score_percentage) || 0);
        const uniqueStudents = new Set(resultsResult.rows.map((row) => String(row.student_id)));
        const stats = {
            total_students: uniqueStudents.size,
            total_attempts: resultsResult.rows.length,
            avg_score: scores.length ? Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length) : 0,
            max_score: scores.length ? Math.max(...scores) : 0,
            min_score: scores.length ? Math.min(...scores) : 0,
            passed_count: scores.filter((score) => score >= 50).length
        };
        
        res.json({ success: true, data: { results: resultsResult.rows, stats } });
        
    } catch (error) {
        logger.error('Get exam results error:', error);
        res.status(500).json({ success: false, message: 'خطا در دریافت نتایج' });
    }
};

// ============================================
// 📊 دریافت نتایج دانش‌آموز
// ============================================
const getMyResults = async (req, res) => {
    try {
        const studentId = req.user.id;
        const { classId } = req.query;
        
        let query = `
            SELECT cs.*, ce.title as exam_title, ce.exam_data, ce.config, c.name as class_name
            FROM class_exam_submissions cs
            JOIN class_exams ce ON cs.exam_id = ce.id
            JOIN classes c ON ce.class_id = c.id
            WHERE cs.student_id = $1 AND cs.status = 'completed'
        `;
        const params = [studentId];
        
        if (classId) {
            query += ` AND ce.class_id = $2`;
            params.push(classId);
        }
        
        query += ` ORDER BY cs.submitted_at DESC`;
        
        const result = await db.query(query, params);
        
        result.rows.forEach(row => {
            if (row.exam_data && typeof row.exam_data === 'string') {
                try { row.exam_data = JSON.parse(row.exam_data); } catch(e) {}
            }
            if (row.config && typeof row.config === 'string') {
                try { row.config = JSON.parse(row.config); } catch(e) {}
            }
            const settings = runtime.parseSettings(row.config);
            const presented = runtime.resultPayload(row, row, settings);
            row.exam_data = presented.exam_data;
            row.reveal = presented.reveal;
            row.pending_teacher = presented.pending_teacher;
            if (!presented.reveal.score || presented.pending_teacher) {
                row.score = null;
                row.score_percentage = null;
                row.correct_count = null;
                row.wrong_count = null;
            }
            if (!presented.reveal.key) row.open_review = [];
        });
        
        res.json({ success: true, data: { results: result.rows } });
        
    } catch (error) {
        logger.error('Get my results error:', error);
        res.status(500).json({ success: false, message: 'خطا در دریافت نتایج' });
    }
};

// ============================================
// 📊 دریافت آمار پیشرفت کلاس
// ============================================
const getClassProgress = async (req, res) => {
    try {
        const classId = req.params.classId;
        const teacherId = req.user.id;

        const owned = await db.query(
            'SELECT id FROM classes WHERE id = $1 AND teacher_id = $2',
            [classId, teacherId]
        );
        if (owned.rows.length === 0) {
            return res.status(403).json({ success: false, message: 'شما دسترسی به آمار این کلاس را ندارید' });
        }

        const query = `
            SELECT
                u.id AS student_id,
                u.name AS student_name,
                u.email AS student_email,
                COUNT(cs.id)::int AS total_exams,
                AVG(cs.score_percentage) AS avg_score,
                MAX(cs.score_percentage) AS max_score
            FROM class_members cm
            JOIN users u ON cm.user_id = u.id
            LEFT JOIN class_exams ce
                ON ce.class_id = cm.class_id AND ce.teacher_id = $2
            LEFT JOIN class_exam_submissions cs
                ON cs.exam_id = ce.id AND cs.student_id = u.id AND cs.status = 'completed'
            WHERE cm.class_id = $1 AND cm.role = 'student' AND cm.status = 'active'
            GROUP BY u.id, u.name, u.email
            ORDER BY AVG(cs.score_percentage) DESC NULLS LAST, u.name ASC
        `;
        const result = await db.query(query, [classId, teacherId]);
        const progress = result.rows.map((row) => ({
            ...row,
            total_exams: Number(row.total_exams) || 0,
            avg_score: row.avg_score == null ? 0 : Math.round(Number(row.avg_score)),
            max_score: row.max_score == null ? 0 : Math.round(Number(row.max_score)),
            has_exams: Number(row.total_exams) > 0
        }));
        const scored = progress.filter((row) => row.has_exams);
        const examCount = await db.query(
            `SELECT COUNT(*)::int AS count FROM class_exams WHERE class_id = $1 AND teacher_id = $2 AND status = 'published'`,
            [classId, teacherId]
        );

        const classStats = {
            total_students: progress.length,
            avg_class_score: scored.length
                ? Math.round(scored.reduce((sum, row) => sum + row.avg_score, 0) / scored.length)
                : 0,
            total_exams: Number(examCount.rows[0]?.count) || 0,
            top_students: scored.slice(0, 5)
        };

        res.json({ success: true, data: { progress, classStats } });
    } catch (error) {
        logger.error('Get class progress error:', error);
        res.status(500).json({ success: false, message: 'خطا در دریافت آمار پیشرفت' });
    }
};

const reviewOpenAnswers = async (req, res) => {
    try {
        await ensureGradingCols();
        const submissionId = req.params.submissionId;
        const teacherId = req.user.id;
        const decisions = Array.isArray(req.body && req.body.decisions) ? req.body.decisions : [];
        const found = await db.query(
            `SELECT cs.*, ce.teacher_id, ce.exam_data, ce.config
             FROM class_exam_submissions cs
             JOIN class_exams ce ON ce.id = cs.exam_id
             WHERE cs.id = $1 AND ce.teacher_id = $2`,
            [submissionId, teacherId]
        );
        if (!found.rows[0]) return res.status(404).json({ success: false, message: 'ارسال یافت نشد' });
        const row = found.rows[0];
        let review = row.open_review;
        if (typeof review === 'string') {
            try { review = JSON.parse(review); } catch (_) { review = []; }
        }
        if (!Array.isArray(review)) review = [];
        const map = Object.fromEntries(decisions.map((d) => [String(d.q_id), d.correct === true]));
        review = review.map((item) => {
            if (Object.prototype.hasOwnProperty.call(map, String(item.q_id))) {
                return { ...item, teacher_correct: map[String(item.q_id)] };
            }
            return item;
        });
        const answers = typeof row.answers === 'string' ? JSON.parse(row.answers) : (row.answers || {});
        const questions = (row.exam_data && row.exam_data.questions) || [];
        const openMap = Object.fromEntries(review.map((item) => {
            const decided = item.teacher_correct == null ? item.ai_correct === true : item.teacher_correct === true;
            return [item.q_id, { correct: decided }];
        }));
        const examCfg = runtime.parseJson(row.config, row.config);
        const settings = runtime.parseSettings(examCfg);
        const scored = scoreQuestions(
            questions,
            answers,
            openMap,
            classifyLanguageExam({
                title: row.exam_data && row.exam_data.title,
                subject: row.exam_data && row.exam_data.subject,
            }).languageExam,
            { negativeMark: settings.negative_mark }
        );
        await db.query(
            `UPDATE class_exam_submissions
             SET open_review = $1::jsonb, grading_status = 'final',
                 score = $2, total_points = $3, score_percentage = $4,
                 correct_count = $5, wrong_count = $6
             WHERE id = $7`,
            [JSON.stringify(review), scored.score, scored.totalPoints, scored.scorePercentage, scored.correctCount, scored.wrongCount, submissionId]
        );
        res.json({ success: true, data: { ...scored, grading_status: 'final', open_review: review } });
    } catch (error) {
        logger.error('Review open answers error:', error);
        res.status(500).json({ success: false, message: 'خطا در ثبت تصحیح معلم' });
    }
};

const loadPublishedExamForStudent = async (examId, studentId) => {
    const examQuery = `
        SELECT ce.*, c.id as class_id, c.subject as class_subject, c.grade_level as class_grade, c.name as class_name
        FROM class_exams ce
        JOIN classes c ON ce.class_id = c.id
        WHERE ce.id = $1 AND ce.status = 'published'
    `;
    const examResult = await db.query(examQuery, [examId]);
    if (!examResult.rows[0]) return { error: { status: 404, message: 'آزمون یافت نشد' } };
    const exam = examResult.rows[0];
    if (typeof exam.exam_data === 'string') {
        try { exam.exam_data = JSON.parse(exam.exam_data); } catch (_) {}
    }
    if (typeof exam.config === 'string') {
        try { exam.config = JSON.parse(exam.config); } catch (_) {}
    }
    const memberCheck = await db.query(
        'SELECT * FROM class_members WHERE class_id = $1 AND user_id = $2 AND status = $3',
        [exam.class_id, studentId, 'active']
    );
    if (!memberCheck.rows[0]) return { error: { status: 403, message: 'شما دسترسی به این آزمون ندارید' } };
    return { exam };
};

const startExam = async (req, res) => {
    try {
        await runtime.ensureAttemptSchema(db);
        await ensureGradingCols();
        const examId = req.params.examId;
        const studentId = req.user.id;
        const loaded = await loadPublishedExamForStudent(examId, studentId);
        if (loaded.error) return res.status(loaded.error.status).json({ success: false, message: loaded.error.message });
        const exam = loaded.exam;
        const settings = runtime.parseSettings(exam.config);
        const win = runtime.windowStatus(settings);
        if (!win.ok) return res.status(400).json({ success: false, message: win.message });

        const stillOpen = await runtime.finalizeExpired(db, exam, studentId, settings);
        if (stillOpen) {
            return res.json({ success: true, data: runtime.takingPayload(exam, stillOpen, settings) });
        }

        const counts = await runtime.attemptCounts(db, examId, studentId);
        const attemptCap = await subscriptionService.getAttemptCapForOwner(exam.teacher_id);
        const allowed = Math.min(runtime.allowedAttempts(settings, studentId), attemptCap);
        if (counts.completed >= allowed) {
            return res.status(400).json({ success: false, message: 'سقف تعداد تلاش برای این آزمون تمام شده است.' });
        }

        const nextNo = counts.completed + counts.running + 1;
        const questions = (exam.exam_data && exam.exam_data.questions) || [];
        const layout = runtime.buildLayout(questions, settings, [examId, studentId, nextNo]);
        const startedAt = new Date();
        const endsAt = new Date(startedAt.getTime() + settings.exam_duration * 60 * 1000);
        let inserted;
        try {
            inserted = await db.query(
                `INSERT INTO class_exam_submissions
                    (exam_id, student_id, answers, score, total_points, score_percentage, correct_count, wrong_count,
                     time_spent, status, attempt_no, started_at, ends_at, layout, grading_status, open_review, submitted_at)
                 VALUES ($1, $2, '{}'::jsonb, 0, 0, 0, 0, 0, 0, 'in_progress', $3, $4, $5, $6::jsonb, 'final', '[]'::jsonb, $4)
                 RETURNING *`,
                [examId, studentId, nextNo, startedAt, endsAt, JSON.stringify(layout)]
            );
        } catch (insErr) {
            if (insErr && insErr.code === '23505') {
                const open = await db.query(
                    `SELECT * FROM class_exam_submissions WHERE exam_id = $1 AND student_id = $2 AND status = 'in_progress' ORDER BY attempt_no DESC LIMIT 1`,
                    [examId, studentId]
                );
                if (open.rows[0]) return res.json({ success: true, data: runtime.takingPayload(exam, open.rows[0], settings) });
            }
            throw insErr;
        }
        return res.json({ success: true, data: runtime.takingPayload(exam, inserted.rows[0], settings) });
    } catch (error) {
        logger.error('Start class exam error:', error);
        return res.status(500).json({ success: false, message: 'شروع آزمون انجام نشد' });
    }
};

const saveExamProgress = async (req, res) => {
    try {
        await runtime.ensureAttemptSchema(db);
        const examId = req.params.examId;
        const studentId = req.user.id;
        const attemptId = req.body && req.body.attempt_id;
        const answers = req.body && req.body.answers && typeof req.body.answers === 'object' ? req.body.answers : {};
        if (!attemptId) return res.status(400).json({ success: false, message: 'شناسه تلاش لازم است' });
        const found = await db.query(
            `SELECT * FROM class_exam_submissions WHERE id = $1 AND exam_id = $2 AND student_id = $3`,
            [attemptId, examId, studentId]
        );
        const row = found.rows[0];
        if (!row) return res.status(404).json({ success: false, message: 'تلاش یافت نشد' });
        if (row.status === 'completed') {
            return res.json({ success: true, data: { remaining_seconds: 0, completed: true } });
        }
        const remaining = runtime.remainingSeconds(row.ends_at);
        if (runtime.submitDeadlinePassed(row)) {
            // مهلت ارسال تمام شده است: آخرین پاسخ‌های ذخیره‌شده ملاک نهایی است.
            const loaded = await loadPublishedExamForStudent(examId, studentId);
            if (loaded.exam) {
                const settings = runtime.parseSettings(loaded.exam.config);
                const saved = runtime.parseJson(row.answers, {}) || {};
                await runtime.finalizeRow(db, loaded.exam, row, saved, settings);
            }
            return res.json({ success: true, data: { remaining_seconds: 0, completed: true } });
        }
        if (remaining === 0) {
            // زمان آزمون تمام شده ولی هنوز در مهلت ارسال است؛ پیشرفت جدید ذخیره نمی‌شود.
            return res.json({ success: true, data: { remaining_seconds: 0, completed: false } });
        }
        await db.query(
            `UPDATE class_exam_submissions SET answers = $1::jsonb WHERE id = $2 AND status = 'in_progress'`,
            [JSON.stringify(answers), row.id]
        );
        return res.json({ success: true, data: { remaining_seconds: remaining, completed: false, server_now: new Date().toISOString() } });
    } catch (error) {
        logger.error('Save class exam progress error:', error);
        return res.status(500).json({ success: false, message: 'ذخیره پیشرفت انجام نشد' });
    }
};

const grantRetake = async (req, res) => {
    try {
        const examId = req.params.examId;
        const teacherId = req.user.id;
        const ids = Array.isArray(req.body && req.body.student_ids) ? req.body.student_ids : [];
        const found = await db.query(
            `SELECT * FROM class_exams WHERE id = $1 AND teacher_id = $2`,
            [examId, teacherId]
        );
        if (!found.rows[0]) return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        const exam = found.rows[0];
        const config = runtime.sanitizeConfig(runtime.parseJson(exam.config, exam.config) || {});
        const grantsBody = req.body && req.body.grants && typeof req.body.grants === 'object' && !Array.isArray(req.body.grants)
            ? req.body.grants
            : null;
        if (grantsBody) {
            Object.entries(grantsBody).forEach(([k, val]) => {
                const key = String(Number(k) || 0);
                if (key === '0') return;
                const n = Number(val);
                if (!Number.isFinite(n) || n <= 0) delete config.retake_grants[key];
                else config.retake_grants[key] = Math.min(30, Math.floor(n));
            });
        } else {
            const extra = Math.max(1, Math.min(30, Number(req.body && req.body.extra) || 1));
            ids.forEach((id) => {
                const key = String(Number(id) || 0);
                if (key === '0') return;
                config.retake_grants[key] = extra;
            });
        }
        // مجوز تلاش اضافه نباید از سقف پلن معلم بگذرد
        const grantCap = await subscriptionService.getAttemptCapForOwner(teacherId);
        const room = Math.max(0, grantCap - config.max_attempts);
        Object.keys(config.retake_grants).forEach((k) => {
            config.retake_grants[k] = Math.min(config.retake_grants[k], room);
            if (!config.retake_grants[k]) delete config.retake_grants[k];
        });
        await db.query(`UPDATE class_exams SET config = $1::jsonb, updated_at = NOW() WHERE id = $2`, [JSON.stringify(config), examId]);
        return res.json({ success: true, message: 'مجوز تلاش دوباره ثبت شد', data: { retake_grants: config.retake_grants } });
    } catch (error) {
        logger.error('Grant retake error:', error);
        return res.status(500).json({ success: false, message: 'ثبت مجوز انجام نشد' });
    }
};

const releaseResults = async (req, res) => {
    try {
        const examId = req.params.examId;
        const teacherId = req.user.id;
        const found = await db.query(
            `SELECT * FROM class_exams WHERE id = $1 AND teacher_id = $2`,
            [examId, teacherId]
        );
        if (!found.rows[0]) return res.status(404).json({ success: false, message: 'آزمون یافت نشد' });
        const config = runtime.sanitizeConfig(runtime.parseJson(found.rows[0].config, found.rows[0].config) || {});
        config.results_released_at = new Date().toISOString();
        await db.query(`UPDATE class_exams SET config = $1::jsonb, updated_at = NOW() WHERE id = $2`, [JSON.stringify(config), examId]);
        return res.json({ success: true, message: 'نتایج برای دانش‌آموزان منتشر شد', data: { results_released_at: config.results_released_at } });
    } catch (error) {
        logger.error('Release results error:', error);
        return res.status(500).json({ success: false, message: 'انتشار نتایج انجام نشد' });
    }
};

module.exports = {
    createExam,
    getTeacherExamLimits,
    getClassExams,
    getExamById,
    updateExam,
    publishExam,
    deleteExam,
    getMyExams,
    submitExam,
    startExam,
    saveExamProgress,
    grantRetake,
    releaseResults,
    getExamResults,
    getMyResults,
    getClassProgress,
    reviewOpenAnswers
};