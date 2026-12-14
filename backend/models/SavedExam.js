const logger = require('../utils/logger');
// backend/models/SavedExam.js
const db = require('../config/db');

let _savedExamsEnsured = false;
async function ensureSavedExamsSchema() {
    if (_savedExamsEnsured) return;
    const stmts = [
        `CREATE TABLE IF NOT EXISTS saved_exams (
            id SERIAL PRIMARY KEY,
            user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
            exam_data JSONB,
            user_answers JSONB,
            config JSONB,
            exam_title VARCHAR(255),
            exam_type VARCHAR(80),
            difficulty VARCHAR(80),
            status VARCHAR(30) DEFAULT 'in_progress',
            score NUMERIC,
            total_points NUMERIC,
            score_percentage NUMERIC,
            correct_count INTEGER DEFAULT 0,
            wrong_count INTEGER DEFAULT 0,
            time_spent INTEGER DEFAULT 0,
            is_favorite BOOLEAN DEFAULT false,
            notes TEXT,
            created_at TIMESTAMP DEFAULT NOW(),
            completed_at TIMESTAMP
        )`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS status VARCHAR(30) DEFAULT 'in_progress'`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS exam_title VARCHAR(255)`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS exam_type VARCHAR(80)`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS difficulty VARCHAR(80)`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS exam_data JSONB`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS config JSONB`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS user_answers JSONB`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS created_at TIMESTAMP DEFAULT NOW()`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS completed_at TIMESTAMP`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS score NUMERIC`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS total_points NUMERIC`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS score_percentage NUMERIC`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS correct_count INTEGER DEFAULT 0`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS wrong_count INTEGER DEFAULT 0`,
        `ALTER TABLE saved_exams ADD COLUMN IF NOT EXISTS time_spent INTEGER DEFAULT 0`,
        `ALTER TABLE saved_exams ALTER COLUMN user_answers DROP NOT NULL`,
        `ALTER TABLE saved_exams ALTER COLUMN config DROP NOT NULL`,
        `ALTER TABLE saved_exams ALTER COLUMN exam_data DROP NOT NULL`,
    ];
    for (const q of stmts) {
        try { await db.query(q); } catch (e) { logger.warn('ensureSavedExamsSchema:', e.message); }
    }
    _savedExamsEnsured = true;
}

class SavedExam {
    // ✅ ذخیره آزمون در زمان شروع (با وضعیت in_progress)
    static async createInProgress(userId, examData, config) {
        await ensureSavedExamsSchema();
        try {
            await db.query(`ALTER TABLE saved_exams ALTER COLUMN exam_data TYPE TEXT USING exam_data::text`);
        } catch (_) {}
        try {
            await db.query(`ALTER TABLE saved_exams ALTER COLUMN config TYPE TEXT USING config::text`);
        } catch (_) {}
        try {
            await db.query(`ALTER TABLE saved_exams ALTER COLUMN user_answers TYPE TEXT USING user_answers::text`);
        } catch (_) {}

        const jsonSafe = (obj) => JSON.stringify(obj || {}, (_, v) => {
            if (typeof v === 'string') return v.replace(/\u0000/g, '');
            if (typeof v === 'number' && !Number.isFinite(v)) return 0;
            return v;
        });

        const slimConfig = { ...(config || {}) };
        if (typeof slimConfig.source_text === 'string' && slimConfig.source_text.length > 20000) {
            slimConfig.source_text = slimConfig.source_text.slice(0, 20000);
        }

        const title = String((examData && examData.title) || 'آزمون جدید').slice(0, 200);
        const examType = String((config && config.exam_type) || 'ترکیبی').slice(0, 80);
        const difficulty = String((config && config.difficulty) || 'متوسط').slice(0, 80);
        const examJson = jsonSafe(examData);
        const configJson = jsonSafe(slimConfig);
        const emptyAnswers = '{}';

        let cols = [];
        try {
            const colR = await db.query(
                `SELECT column_name, is_nullable, data_type, column_default
                 FROM information_schema.columns
                 WHERE table_schema = 'public' AND table_name = 'saved_exams'`
            );
            cols = colR.rows || [];
        } catch (_) {}

        const byName = {};
        for (const c of cols) byName[c.column_name] = c;
        const has = (n) => !cols.length || Boolean(byName[n]);
        const payload = {
            user_id: userId,
            exam_data: examJson,
            user_answers: emptyAnswers,
            config: configJson,
            exam_title: title,
            exam_type: examType,
            difficulty,
            status: 'in_progress',
            score: 0,
            total_points: 0,
            score_percentage: 0,
            correct_count: 0,
            wrong_count: 0,
            time_spent: 0,
            is_favorite: false,
            notes: '',
            tags: [],
        };

        const fieldList = [];
        const valueSql = [];
        const values = [];
        const pushVal = (field, val) => {
            if (!has(field)) return;
            fieldList.push(field);
            values.push(val);
            valueSql.push(`$${values.length}`);
        };
        const pushNow = (field) => {
            if (!has(field)) return;
            fieldList.push(field);
            valueSql.push('NOW()');
        };

        pushVal('user_id', userId);
        pushVal('exam_data', examJson);
        pushVal('user_answers', emptyAnswers);
        pushVal('config', configJson);
        pushVal('exam_title', title);
        pushVal('exam_type', examType);
        pushVal('difficulty', difficulty);
        pushVal('status', 'in_progress');
        pushNow('created_at');

        for (const c of cols) {
            if (c.is_nullable !== 'NO' || c.column_default) continue;
            if (c.column_name === 'id' || fieldList.includes(c.column_name)) continue;
            if ((c.data_type || '').includes('timestamp') || c.data_type === 'date') {
                pushNow(c.column_name);
                continue;
            }
            if (payload[c.column_name] !== undefined) pushVal(c.column_name, payload[c.column_name]);
            else if ((c.data_type || '').includes('int') || (c.data_type || '').includes('numeric')) pushVal(c.column_name, 0);
            else if ((c.data_type || '').includes('bool')) pushVal(c.column_name, false);
            else if ((c.data_type || '').includes('json') || (c.data_type || '').includes('array')) pushVal(c.column_name, '{}');
            else pushVal(c.column_name, '');
        }

        const attempts = [];
        if (fieldList.length) {
            attempts.push({
                sql: `INSERT INTO saved_exams (${fieldList.join(',')}) VALUES (${valueSql.join(',')}) RETURNING id, created_at`,
                values,
            });
        }
        attempts.push(
            { sql: `INSERT INTO saved_exams (user_id, exam_data, config, exam_title, status) VALUES ($1,$2,$3,$4,'in_progress') RETURNING id`, values: [userId, examJson, configJson, title] },
            { sql: `INSERT INTO saved_exams (user_id, exam_data) VALUES ($1,$2) RETURNING id`, values: [userId, examJson] },
            { sql: `INSERT INTO saved_exams (user_id) VALUES ($1) RETURNING id`, values: [userId] },
        );

        let lastError = null;
        for (const attempt of attempts) {
            try {
                const result = await db.query(attempt.sql, attempt.values);
                if (result.rows[0]) return result.rows[0];
            } catch (e) {
                lastError = e;
                logger.warn('createInProgress attempt failed:', e.message);
            }
        }
        throw lastError || new Error('createInProgress failed');
    }

    // ✅ تکمیل آزمون (به‌روزرسانی وضعیت به completed)
    static async completeExam(examId, userId, userAnswers, results) {
        try {
            const query = `
                UPDATE saved_exams 
                SET 
                    user_answers = $1,
                    score = $2,
                    total_points = $3,
                    score_percentage = $4,
                    correct_count = $5,
                    wrong_count = $6,
                    time_spent = $7,
                    status = 'completed',
                    completed_at = NOW()
                WHERE id = $8 AND user_id = $9 AND status != 'completed'
                RETURNING *
            `;
            
            const wrongCount = results.wrongAnswersCount || 
                              (results.totalQuestions - results.correctAnswersCount);
            
            const values = [
                JSON.stringify(userAnswers),
                results.score || 0,
                results.totalPoints || 0,
                results.scorePercentage || 0,
                results.correctAnswersCount || 0,
                wrongCount,
                results.timeSpent || 0,
                examId,
                userId
            ];
            
            const result = await db.query(query, values);
            if (result.rows[0]) return result.rows[0];

            // Idempotency: اگر آزمون قبلاً تکمیل شده باشد، دوباره نمره/پاسخ/زمان را overwrite نکن.
            const existing = await db.query(
                `SELECT * FROM saved_exams WHERE id = $1 AND user_id = $2 AND status = 'completed'`,
                [examId, userId]
            );
            if (existing.rows[0]) return { ...existing.rows[0], already_completed: true };
            return null;
            
        } catch (error) {
            logger.error('Error completing exam:', error);
            throw error;
        }
    }

    // ✅ ذخیره آزمون کامل (برای آزمون‌هایی که از قبل کامل شدن)
    static async create(userId, examData, userAnswers, config, results) {
        try {
            logger.info('Creating saved exam for user:', userId);

            const wrongCount = results.wrongAnswersCount || 
                              (examData.questions ? examData.questions.length - results.correctAnswersCount : 0);
            
            const examTitle = results.examTitle || examData.title || 'آزمون بدون عنوان';
            const examType = config.exam_type || 'ترکیبی';
            const difficulty = config.difficulty || 'متوسط';
            const query = `
                INSERT INTO saved_exams (
                    user_id, exam_data, user_answers, config,
                    score, total_points, score_percentage,
                    correct_count, wrong_count, exam_title,
                    exam_type, difficulty, status, completed_at, time_spent
                ) VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, 'completed', $13, $14)
                RETURNING id, created_at
            `;
            const values = [
                userId,
                JSON.stringify(examData),
                JSON.stringify(userAnswers),
                JSON.stringify(config),
                results.score || 0,
                results.totalPoints || 0,
                results.scorePercentage || 0,
                results.correctAnswersCount || 0,
                wrongCount,
                examTitle,
                examType,
                difficulty,
                new Date(),
                results.timeSpent || 0
            ];
            const result = await db.query(query, values);
            return result.rows[0];
            
        } catch (error) {
            logger.error('Error in SavedExam.create:', error);
            throw error;
        }
    }

    // ✅ دریافت آزمون‌های کاربر (با وضعیت‌های مختلف)
    static async findByUserId(userId, filters = {}) {
        try {
            let query = `
                SELECT id, exam_title, exam_type, difficulty, score, 
                       total_points, score_percentage, correct_count, 
                       wrong_count, created_at, completed_at, is_favorite,
                       tags, notes, status, time_spent
                FROM saved_exams 
                WHERE user_id = $1
            `;
            
            const queryParams = [userId];
            let paramIndex = 2;
            
            if (filters.status) {
                query += ` AND status = $${paramIndex}`;
                queryParams.push(filters.status);
                paramIndex++;
            }
            
            if (filters.exam_type) {
                query += ` AND exam_type = $${paramIndex}`;
                queryParams.push(filters.exam_type);
                paramIndex++;
            }
            
            if (filters.is_favorite !== undefined) {
                query += ` AND is_favorite = $${paramIndex}`;
                queryParams.push(filters.is_favorite);
                paramIndex++;
            }
            
            // اگر فیلتر status نداشته باشه، همه وضعیت‌ها رو برگردون
            if (!filters.status) {
                query += ` AND status IN ('completed', 'in_progress')`;
            }
            
            query += ` ORDER BY created_at DESC`;
            const limit = Math.min(Math.max(parseInt(String(filters.limit || 50), 10) || 50, 1), 100);
            query += ` LIMIT $${paramIndex}`;
            queryParams.push(limit);
            
            const result = await db.query(query, queryParams);
            return result.rows;
            
        } catch (error) {
            logger.error('Error finding exams:', error);
            throw error;
        }
    }

    // ✅ حذف فیزیکی آزمون
    static async delete(examId, userId) {
        try {
            const query = 'DELETE FROM saved_exams WHERE id = $1 AND user_id = $2 RETURNING id';
            const result = await db.query(query, [examId, userId]);
            return result.rows[0];
            
        } catch (error) {
            logger.error('Error deleting exam:', error);
            throw error;
        }
    }

    // ✅ دریافت یک آزمون با جزئیات
    static async findById(id, userId) {
        try {
            const query = `
                SELECT * FROM saved_exams 
                WHERE id = $1 AND user_id = $2
            `;
            
            const result = await db.query(query, [id, userId]);
            
            if (result.rows[0]) {
                try {
                    result.rows[0].exam_data = JSON.parse(result.rows[0].exam_data);
                    result.rows[0].user_answers = JSON.parse(result.rows[0].user_answers);
                    result.rows[0].config = JSON.parse(result.rows[0].config);
                } catch (parseError) {
                    logger.error('Error parsing JSON:', parseError);
                }
            }
            return result.rows[0];
            
        } catch (error) {
            logger.error('Error finding exam by id:', error);
            throw error;
        }
    }

    // ✅ به‌روزرسانی آزمون
    static async update(id, userId, updates) {
        try {
            const allowedFields = ['is_favorite', 'tags', 'notes', 'status'];
            const updateFields = [];
            const values = [];
            let paramIndex = 1;
            
            Object.keys(updates).forEach(key => {
                if (allowedFields.includes(key)) {
                    updateFields.push(`${key} = $${paramIndex}`);
                    if (key === 'tags' && Array.isArray(updates[key])) {
                        values.push(updates[key]);
                    } else {
                        values.push(updates[key]);
                    }
                    paramIndex++;
                }
            });
            
            if (updateFields.length === 0) return null;
            
            values.push(id, userId);
            const query = `
                UPDATE saved_exams 
                SET ${updateFields.join(', ')} 
                WHERE id = $${paramIndex} AND user_id = $${paramIndex + 1}
                RETURNING id
            `;
            
            const result = await db.query(query, values);
            return result.rows[0];
            
        } catch (error) {
            logger.error('Error updating exam:', error);
            throw error;
        }
    }

    // ✅ آمار پیشرفت کاربر
    static async getUserStats(userId) {
        try {
            const query = `
                SELECT 
                    COUNT(*) as total_exams,
                    COUNT(CASE WHEN status = 'completed' THEN 1 END) as completed_exams,
                    COUNT(CASE WHEN status = 'in_progress' THEN 1 END) as in_progress_exams,
                    COALESCE(SUM(correct_count), 0) as total_correct,
                    COALESCE(SUM(wrong_count), 0) as total_wrong,
                    COALESCE(AVG(score_percentage), 0) as avg_score,
                    COALESCE(MAX(score_percentage), 0) as max_score,
                    COALESCE(MIN(score_percentage), 0) as min_score,
                    COALESCE(AVG(time_spent), 0) as avg_time,
                    (
                        SELECT json_agg(
                            json_build_object(
                                'id', id,
                                'title', exam_title,
                                'score', score_percentage,
                                'date', created_at,
                                'time_spent', time_spent,
                                'status', status
                            ) ORDER BY created_at DESC
                        )
                        FROM saved_exams
                        WHERE user_id = $1
                        LIMIT 10
                    ) as recent_exams
                FROM saved_exams
                WHERE user_id = $1
            `;
            
            const result = await db.query(query, [userId]);
            return result.rows[0];
            
        } catch (error) {
            logger.error('Error getting user stats:', error);
            throw error;
        }
    }
}

module.exports = SavedExam;