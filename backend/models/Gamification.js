const logger = require('../utils/logger');
// models/Gamification.js
const db = require('../config/db');

// 📌 پرچ کش مایگریشن
let _tablesEnsured = false;

async function ensureTables() {
    if (_tablesEnsured) return;
    try {
        await db.query(`
            CREATE TABLE IF NOT EXISTS user_points (
                user_id INTEGER PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
                total_points INTEGER NOT NULL DEFAULT 0,
                level INTEGER NOT NULL DEFAULT 1,
                experience INTEGER NOT NULL DEFAULT 0,
                created_at TIMESTAMP DEFAULT NOW(),
                updated_at TIMESTAMP DEFAULT NOW()
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS point_transactions (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                points INTEGER NOT NULL,
                reason VARCHAR(100) NOT NULL,
                reference_id INTEGER,
                reference_type VARCHAR(50),
                created_at TIMESTAMP DEFAULT NOW()
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS badges (
                id SERIAL PRIMARY KEY,
                name VARCHAR(50) NOT NULL UNIQUE,
                title VARCHAR(100) NOT NULL,
                icon VARCHAR(10) DEFAULT '🏅',
                description TEXT,
                requirement_type VARCHAR(50) NOT NULL,
                requirement_value INTEGER NOT NULL DEFAULT 1,
                subject_filter VARCHAR(50),
                category VARCHAR(50) DEFAULT 'general',
                created_at TIMESTAMP DEFAULT NOW()
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS user_badges (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                badge_id INTEGER NOT NULL REFERENCES badges(id) ON DELETE CASCADE,
                earned_at TIMESTAMP DEFAULT NOW(),
                UNIQUE(user_id, badge_id)
            )
        `);
        await db.query(`
            CREATE TABLE IF NOT EXISTS advisor_messages (
                id SERIAL PRIMARY KEY,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                message TEXT,
                reply TEXT,
                created_at TIMESTAMP DEFAULT NOW()
            )
        `);
        // نشان‌های پیش‌فرض
        const defaultBadges = [
            ['first_exam', 'اولین آزمون', '📝', 'اولین آزمون خود را تکمیل کنید', 'exam_count', 1, 'exam'],
            ['five_exams', 'پنج آزمون', '📚', '۵ آزمون تکمیل کنید', 'exam_count', 5, 'exam'],
            ['ten_exams', 'ده آزمون', '🎓', '۱۰ آزمون تکمیل کنید', 'exam_count', 10, 'exam'],
            ['twenty_exams', 'بیست آزمون', '🏆', '۲۰ آزمون تکمیل کنید', 'exam_count', 20, 'exam'],
            ['high_score', 'نمره عالی', '⭐', 'در یک آزمون نمره بالای ۹۰ بگیرید', 'high_score', 1, 'exam'],
            ['three_high_scores', 'سه نمره عالی', '🌟', 'در ۳ آزمون نمره بالای ۹۰ بگیرید', 'high_score', 3, 'exam'],
            ['perfect_score', 'نمره کامل', '💎', 'در یک آزمون نمره ۱۰۰ بگیرید', 'perfect_score', 1, 'exam'],
            ['first_class', 'اولین کلاس', '🏫', 'اولین کلاس خود را بسازید', 'class_count', 1, 'class'],
            ['three_classes', 'سه کلاس', '👨‍🏫', '۳ کلاس بسازید', 'class_count', 3, 'class'],
        ];
        for (const b of defaultBadges) {
            await db.query(
                `INSERT INTO badges (name, title, icon, description, requirement_type, requirement_value, category)
                 VALUES ($1,$2,$3,$4,$5,$6,$7) ON CONFLICT (name) DO NOTHING`,
                b
            );
        }
        _tablesEnsured = true;
    } catch (e) {
        logger.warn('ensureTables warning:', e.message);
        _tablesEnsured = true; // جلوگیری از تلاش مکرر
    }
}

class Gamification {
    // افزودن امتیاز به کاربر
    static async addPoints(userId, points, reason, referenceId = null, referenceType = null) {
        try {
            await ensureTables();

            // جلوگیری از دوباره‌شماری برای رخدادهای دارای مرجع مثل آزمون/کلاس
            // پیام مشاور referenceId ندارد و هر پیام باید جداگانه امتیاز بگیرد.
            if (referenceId !== null && referenceId !== undefined && referenceType) {
                const existing = await db.query(
                    `SELECT id FROM point_transactions
                     WHERE user_id = $1 AND reference_type = $2 AND reference_id = $3
                     LIMIT 1`,
                    [userId, referenceType, referenceId]
                );
                if (existing.rows.length > 0) {
                    await this.recalculateUserPoints(userId);
                    await this.checkBadges(userId);
                    logger.info(`🏆 Duplicate gamification event skipped for user ${userId} (${referenceType}:${referenceId})`);
                    return;
                }
            }

            // ثبت تراکنش اول انجام می‌شود؛ سپس مجموع امتیاز از روی تاریخچه بازسازی می‌شود
            await db.query(`
                INSERT INTO point_transactions (user_id, points, reason, reference_id, reference_type)
                VALUES ($1, $2, $3, $4, $5)
            `, [userId, points, reason, referenceId, referenceType]);

            await this.recalculateUserPoints(userId);

            // بررسی نشان‌های جدید
            await this.checkBadges(userId);

            logger.info(`🏆 +${points} points for user ${userId} (${reason})`);
        } catch (error) {
            logger.error('addPoints error:', error.message);
            // خطای گیمیفیکیشن نباید جلوی عملیات اصلی رو بگیره
        }
    }

    // بازسازی امتیاز کاربر از روی تاریخچه تراکنش‌ها
    static async recalculateUserPoints(userId) {
        try {
            const result = await db.query(
                'SELECT COALESCE(SUM(points), 0)::int AS total FROM point_transactions WHERE user_id = $1',
                [userId]
            );
            const total = parseInt(result.rows[0]?.total || 0);
            const level = Math.floor(total / 100) + 1;

            if (total <= 0) {
                await db.query('DELETE FROM user_points WHERE user_id = $1', [userId]);
                return;
            }

            await db.query(`
                INSERT INTO user_points (user_id, total_points, level, experience, created_at, updated_at)
                VALUES ($1, $2, $3, $2, NOW(), NOW())
                ON CONFLICT (user_id)
                DO UPDATE SET
                    total_points = EXCLUDED.total_points,
                    level = EXCLUDED.level,
                    experience = EXCLUDED.experience,
                    updated_at = NOW()
            `, [userId, total, level]);
        } catch (e) {
            logger.warn('recalculateUserPoints error:', e.message);
        }
    }

    // ثبت مکالمه موفق مشاور به عنوان سابقه دائمی
    static async logAdvisorMessage(userId, message = '', reply = '') {
        try {
            await ensureTables();

            // جلوگیری از دوباره‌شماری وقتی هم advisorController و هم frontend endpoint ثبت را صدا می‌زنند
            const duplicate = await db.query(
                `SELECT id FROM advisor_messages
                 WHERE user_id = $1
                   AND COALESCE(message, '') = COALESCE($2, '')
                   AND COALESCE(reply, '') = COALESCE($3, '')
                   AND created_at > NOW() - INTERVAL '2 minutes'
                 ORDER BY id DESC
                 LIMIT 1`,
                [userId, message || '', reply || '']
            );

            if (duplicate.rows.length > 0) {
                const existingId = duplicate.rows[0].id;
                await this.addPoints(userId, 2, 'advisor_chat', existingId, 'advisor_message');
                return existingId;
            }

            const result = await db.query(
                `INSERT INTO advisor_messages (user_id, message, reply, created_at)
                 VALUES ($1, $2, $3, NOW())
                 RETURNING id`,
                [userId, message, reply]
            );
            const messageId = result.rows[0]?.id || null;
            await this.addPoints(userId, 2, 'advisor_chat', messageId, 'advisor_message');
            return messageId;
        } catch (e) {
            logger.error('logAdvisorMessage error:', e.message);
            // fallback: اگر جدول لاگ پیام خطا داد، حداقل امتیاز مستقیم را امتحان کن
            await this.addPoints(userId, 2, 'advisor_chat', null, 'advisor');
            return null;
        }
    }

    // بررسی ارتقای سطح
    static async checkLevelUp(userId) {
        try {
            const userPoints = await db.query(
                'SELECT total_points, level FROM user_points WHERE user_id = $1',
                [userId]
            );
            if (!userPoints.rows[0]) return;

            const { total_points, level } = userPoints.rows[0];
            const newLevel = Math.floor(total_points / 100) + 1;

            if (newLevel > level) {
                await db.query(
                    'UPDATE user_points SET level = $1 WHERE user_id = $2',
                    [newLevel, userId]
                );
                logger.info(`🎉 User ${userId} leveled up to ${newLevel}!`);
            }
        } catch (e) {
            logger.warn('checkLevelUp error:', e.message);
        }
    }

    // بررسی و اعطای نشان‌ها
    static async checkBadges(userId) {
        try {
            const badges = await db.query('SELECT * FROM badges');
            if (!badges.rows || badges.rows.length === 0) return;

            for (const badge of badges.rows) {
                const existing = await db.query(
                    'SELECT id FROM user_badges WHERE user_id = $1 AND badge_id = $2',
                    [userId, badge.id]
                );
                if (existing.rows.length > 0) continue;

                let earned = false;

                switch (badge.requirement_type) {
                    case 'exam_count':
                        // همه آزمون‌های کاربر: آزمون شخصی + آزمون کلاسی دانش‌آموز
                        const examCount = await db.query(`
                            SELECT COUNT(*)::int AS count
                            FROM (
                                SELECT id FROM saved_exams WHERE user_id = $1 AND status = 'completed'
                                UNION ALL
                                SELECT exam_id AS id FROM class_exam_submissions WHERE student_id = $1
                            ) x
                        `, [userId]);
                        earned = parseInt(examCount.rows[0].count) >= badge.requirement_value;
                        break;

                    case 'high_score':
                    case 'high_score_count':
                        const highScoreExams = await db.query(`
                            SELECT COUNT(*)::int AS count
                            FROM (
                                SELECT score_percentage FROM saved_exams WHERE user_id = $1 AND status = 'completed'
                                UNION ALL
                                SELECT score_percentage FROM class_exam_submissions WHERE student_id = $1
                            ) x
                            WHERE COALESCE(score_percentage, 0) >= 90
                        `, [userId]);
                        earned = parseInt(highScoreExams.rows[0].count) >= badge.requirement_value;
                        break;

                    case 'class_count':
                        // این نشان مخصوص نقش معلم/استاد است؛ دانش‌آموز با عضویت کلاس امتیاز ساخت کلاس نمی‌گیرد
                        const classCount = await db.query(
                            "SELECT COUNT(*) FROM classes WHERE teacher_id = $1",
                            [userId]
                        );
                        earned = parseInt(classCount.rows[0].count) >= badge.requirement_value;
                        break;

                    case 'perfect_score':
                    case 'perfect_score_count':
                        const perfect = await db.query(`
                            SELECT COUNT(*)::int AS count
                            FROM (
                                SELECT score_percentage FROM saved_exams WHERE user_id = $1 AND status = 'completed'
                                UNION ALL
                                SELECT score_percentage FROM class_exam_submissions WHERE student_id = $1
                            ) x
                            WHERE COALESCE(score_percentage, 0) = 100
                        `, [userId]);
                        earned = parseInt(perfect.rows[0].count) >= 1;
                        break;

                    case 'online_attendance':
                        try {
                            const attendance = await db.query(
                                'SELECT COUNT(*) FROM online_class_attendees WHERE student_id = $1',
                                [userId]
                            );
                            earned = parseInt(attendance.rows[0].count) >= badge.requirement_value;
                        } catch (_) { earned = false; }
                        break;

                    case 'ticket_count':
                        try {
                            const tickets = await db.query(
                                "SELECT COUNT(*) FROM tickets WHERE user_id = $1 AND status = 'answered'",
                                [userId]
                            );
                            earned = parseInt(tickets.rows[0].count) >= badge.requirement_value;
                        } catch (_) { earned = false; }
                        break;
                }

                if (earned) {
                    await db.query(
                        'INSERT INTO user_badges (user_id, badge_id) VALUES ($1, $2) ON CONFLICT DO NOTHING',
                        [userId, badge.id]
                    );
                    logger.info(`🏅 Badge "${badge.title}" earned by user ${userId}`);
                }
            }
        } catch (e) {
            logger.warn('checkBadges error:', e.message);
        }
    }

    // همگام‌سازی امتیازها از روی «منابع واقعی دیتابیس»
    // منبع حقیقت دستاوردها:
    // saved_exams + class_exam_submissions + classes + usage_counters/advisor_messages
    // یعنی اگر داده در دیتابیس وجود داشته باشد، با باز کردن دستاوردها امتیاز از نو ساخته می‌شود.
    static async syncFromHistory(userId) {
        try {
            await ensureTables();

            // ---------- ۱) آزمون‌های شخصی ذخیره‌شده ----------
            const personal = await db.query(`
                SELECT
                    COUNT(*)::int AS count,
                    COALESCE(SUM(
                        10
                        + CASE WHEN COALESCE(score_percentage, 0) >= 90 THEN 5 ELSE 0 END
                        + CASE WHEN COALESCE(score_percentage, 0) = 100 THEN 3 ELSE 0 END
                    ), 0)::int AS points
                FROM saved_exams
                WHERE user_id = $1 AND status = 'completed'
            `, [userId]);
            const personalExamCount = parseInt(personal.rows[0]?.count || 0);
            const personalExamPoints = parseInt(personal.rows[0]?.points || 0);

            // ---------- ۲) آزمون‌های کلاسی دانش‌آموز ----------
            let classExamCount = 0;
            let classExamPoints = 0;
            const classSubTable = await db.query(`SELECT to_regclass('public.class_exam_submissions') AS table_name`);
            if (classSubTable.rows[0]?.table_name) {
                const statusCol = await db.query(`
                    SELECT 1 FROM information_schema.columns
                    WHERE table_schema = 'public'
                      AND table_name = 'class_exam_submissions'
                      AND column_name = 'status'
                    LIMIT 1
                `);
                const statusWhere = statusCol.rows.length > 0 ? "AND COALESCE(status, 'completed') = 'completed'" : '';
                const classExam = await db.query(`
                    SELECT
                        COUNT(*)::int AS count,
                        COALESCE(SUM(
                            10
                            + CASE WHEN COALESCE(score_percentage, 0) >= 90 THEN 5 ELSE 0 END
                            + CASE WHEN COALESCE(score_percentage, 0) = 100 THEN 3 ELSE 0 END
                        ), 0)::int AS points
                    FROM class_exam_submissions
                    WHERE student_id = $1 ${statusWhere}
                `, [userId]);
                classExamCount = parseInt(classExam.rows[0]?.count || 0);
                classExamPoints = parseInt(classExam.rows[0]?.points || 0);
            }

            // ---------- ۳) کلاس‌های ساخته‌شده توسط معلم/استاد ----------
            let classCreateCount = 0;
            let classCreatePoints = 0;
            const classesTable = await db.query(`SELECT to_regclass('public.classes') AS table_name`);
            if (classesTable.rows[0]?.table_name) {
                const cls = await db.query(`
                    SELECT COUNT(*)::int AS count
                    FROM classes
                    WHERE teacher_id = $1
                      AND COALESCE(status, 'active') <> 'deleted'
                `, [userId]);
                classCreateCount = parseInt(cls.rows[0]?.count || 0);
                classCreatePoints = classCreateCount * 3;
            }

            // ---------- ۴) مشاور هوشمند ----------
            // دقیقاً از همان داده‌ای استفاده می‌کنیم که بخش اشتراک/مصرف ذخیره می‌کند.
            let advisorUsageCount = 0;
            const usageTable = await db.query(`SELECT to_regclass('public.usage_counters') AS table_name`);
            if (usageTable.rows[0]?.table_name) {
                const advisorUsage = await db.query(`
                    SELECT COALESCE(SUM(advisor_used), 0)::int AS count
                    FROM usage_counters
                    WHERE user_id = $1
                `, [userId]);
                advisorUsageCount = parseInt(advisorUsage.rows[0]?.count || 0);
            }

            // اگر بعدها جدول advisor_messages هم واقعاً پر شد، فقط برای حالتی که از usage بیشتر است استفاده می‌کنیم تا دوباره‌شماری نشود.
            let advisorMessageCount = 0;
            const advisorMessagesTable = await db.query(`SELECT to_regclass('public.advisor_messages') AS table_name`);
            if (advisorMessagesTable.rows[0]?.table_name) {
                const advisorMsgs = await db.query(`
                    SELECT COUNT(*)::int AS count
                    FROM advisor_messages
                    WHERE user_id = $1
                `, [userId]);
                advisorMessageCount = parseInt(advisorMsgs.rows[0]?.count || 0);
            }
            const advisorCount = Math.max(advisorUsageCount, advisorMessageCount);
            const advisorPoints = advisorCount * 2;

            // ---------- ۵) بازسازی تراکنش‌های خلاصه دستاورد ----------
            // این‌ها فقط خروجی سیستم دستاورد هستند و هر بار از منابع واقعی بالا بازسازی می‌شوند.
            await db.query(`
                DELETE FROM point_transactions
                WHERE user_id = $1
                  AND (
                    reason IN (
                      -- خروجی خلاصه جدید
                      'achievement_personal_exams',
                      'achievement_class_exams',
                      'achievement_classes_created',
                      'achievement_advisor_usage',
                      -- خروجی‌های قدیمی/بک‌فیل/زنده که حالا از روی دیتابیس بازسازی می‌شوند
                      'exam_history',
                      'class_exam_history',
                      'class_create_history',
                      'advisor_history',
                      'exam_backfill',
                      'personal_exam_save',
                      'exam_complete',
                      'class_exam_backfill',
                      'class_exam_submit',
                      'class_create_backfill',
                      'class_create',
                      'advisor_backfill',
                      'advisor_chat'
                    )
                    OR reference_type IN (
                      'personal_exam',
                      'class_exam',
                      'class',
                      'advisor',
                      'advisor_message',
                      'advisor_usage_counter',
                      'saved_exams',
                      'class_exam_submissions',
                      'classes',
                      'usage_counters'
                    )
                  )
            `, [userId]);

            const inserts = [
                { points: personalExamPoints, reason: 'achievement_personal_exams', type: 'saved_exams', count: personalExamCount },
                { points: classExamPoints, reason: 'achievement_class_exams', type: 'class_exam_submissions', count: classExamCount },
                { points: classCreatePoints, reason: 'achievement_classes_created', type: 'classes', count: classCreateCount },
                { points: advisorPoints, reason: 'achievement_advisor_usage', type: 'usage_counters', count: advisorCount },
            ];

            for (const item of inserts) {
                if (item.points > 0) {
                    await db.query(`
                        INSERT INTO point_transactions
                        (user_id, points, reason, reference_id, reference_type, created_at)
                        VALUES ($1, $2, $3, $4, $5, NOW())
                    `, [userId, item.points, item.reason, item.count, item.type]);
                }
            }

            await this.recalculateUserPoints(userId);
            await this.checkBadges(userId);

            return {
                personalExamCount, personalExamPoints,
                classExamCount, classExamPoints,
                classCreateCount, classCreatePoints,
                advisorCount, advisorPoints,
                total: personalExamPoints + classExamPoints + classCreatePoints + advisorPoints,
            };
        } catch (e) {
            logger.error('syncFromHistory error:', e.message);
            // خطای sync نباید باعث خراب شدن صفحه دستاوردها شود
            return null;
        }
    }

    // دریافت امتیازات کاربر
    static async getUserPoints(userId) {
        try {
            await ensureTables();
            await this.syncFromHistory(userId);

            // مطمئن بش رکورد کاربر وجود داره
            await db.query(`
                INSERT INTO user_points (user_id, total_points, level, experience)
                VALUES ($1, 0, 1, 0) ON CONFLICT (user_id) DO NOTHING
            `, [userId]);

            const result = await db.query(`
                SELECT up.*,
                       (SELECT json_agg(json_build_object(
                           'id', b.id, 'name', b.name, 'title', b.title,
                           'icon', b.icon, 'description', b.description,
                           'category', b.category, 'earned_at', ub.earned_at
                       ) ORDER BY ub.earned_at DESC)
                        FROM user_badges ub
                        JOIN badges b ON ub.badge_id = b.id
                        WHERE ub.user_id = up.user_id) as badges
                FROM user_points up
                WHERE up.user_id = $1
            `, [userId]);

            return result.rows[0] || { total_points: 0, level: 1, experience: 0, badges: [] };
        } catch (e) {
            logger.error('getUserPoints error:', e.message);
            return { total_points: 0, level: 1, experience: 0, badges: [] };
        }
    }

    // دریافت آخرین تراکنش‌ها
    static async getRecentTransactions(userId, limit = 20) {
        try {
            const result = await db.query(
                `SELECT * FROM point_transactions WHERE user_id = $1 ORDER BY created_at DESC LIMIT $2`,
                [userId, limit]
            );
            return result.rows;
        } catch (e) {
            return [];
        }
    }

    // دریافت همه نشان‌ها (بدریافت شده + دریافت نشده)
    static async getAllBadgesWithStatus(userId) {
        try {
            await ensureTables();
            await this.syncFromHistory(userId);
            const result = await db.query(`
                SELECT b.*,
                       ub.earned_at,
                       CASE WHEN ub.id IS NOT NULL THEN true ELSE false END as earned
                FROM badges b
                LEFT JOIN user_badges ub ON ub.badge_id = b.id AND ub.user_id = $1
                ORDER BY b.category, b.requirement_value
            `, [userId]);
            return result.rows;
        } catch (e) {
            return [];
        }
    }
}

module.exports = Gamification;
