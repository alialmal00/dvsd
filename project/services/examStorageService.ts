// src/services/examStorageService.ts
import api from './api';

export interface DashboardStats {
    totalExams: number;
    completedExams: number;
    averageScore: number;
    totalQuestions: number;
    averageTime: number;
    bestScore: number;
    worstScore: number;
    totalCorrect?: number;
    totalWrong?: number;
}

export interface RecentExam {
    id: number;
    title: string;
    score: number;
    date: string;
    time_spent: number;
    total_points?: number;
}

export interface SavedExam {
    id: number;
    exam_title: string;
    exam_type: string;
    difficulty: string;
    score: number;
    total_points: number;
    score_percentage: number;
    correct_count: number;
    wrong_count: number;
    created_at: string;
    completed_at: string;
    submitted_at?: string;
    source?: string;
    is_favorite: boolean;
    tags: string[];
    notes: string;
    status: string;
    time_spent: number;
}

export interface SavedExamDetail extends SavedExam {
    exam_data: any;
    user_answers: any;
    config: any;
}

class ExamStorageService {
    // 🔄 کش ساده — از درخواست‌های تکراری ظرف ۵ ثانیه جلوگیری می‌کند
    private statsCache: { data: any; timestamp: number } | null = null;
    private statsPromise: Promise<any> | null = null;
    private readonly STATS_CACHE_MS = 5000; // ۵ ثانیه

    async startExam(examData: any, config: any): Promise<{ success: boolean; examId: number | null }> {
        try {
            const response = await api.post('/exams/start', {
                examData,
                exam: examData,
                config,
            });
            const examId = Number(response.data?.data?.examId || 0) || null;
            return { success: Boolean(response.data?.success), examId };
        } catch {
            return { success: false, examId: null };
        }
    }

    async completeExam(examId: number, userAnswers: Record<string, any>, timeSpent: number, results: any) {
        try {
            const response = await api.post(`/exams/${examId}/complete`, {
                userAnswers,
                timeSpent,
                results,
            });
            if (response.data?.success) {
                this.invalidateStatsCache();
                return { success: true, examId, alreadyCompleted: Boolean(response.data?.data?.alreadyCompleted) };
            }
            return { success: false, message: response.data?.message || 'ثبت نتیجه انجام نشد' };
        } catch (error: any) {
            return { success: false, message: error.response?.data?.message || 'خطا در ثبت نتیجه آزمون' };
        }
    }

    async saveExam(
        examData: any,
        userAnswers: Record<string, any>,
        config: any,
        results: {
            score: number;
            totalPoints: number;
            scorePercentage: number;
            correctAnswersCount: number;
            wrongAnswersCount: number;
            examTitle: string;
            timeSpent?: number;
        }
    ) {
        try {
            const response = await api.post('/exams/save', {
                examData,
                userAnswers,
                config,
                results
            });
            
            if (response.data.success) {
                this.invalidateStatsCache();
                return {
                    success: true,
                    examId: response.data.data.examId,
                    message: 'آزمون با موفقیت ذخیره شد'
                };
            }
            
            return { success: false, message: response.data.message || 'خطا در ذخیره آزمون' };
        } catch (error: any) {
            if (error.response?.status === 401) {
                return { success: false, message: 'لطفاً ابتدا وارد حساب کاربری خود شوید' };
            }
            return { success: false, message: error.response?.data?.message || 'خطا در ارتباط با سرور' };
        }
    }

    async getHistory(): Promise<{ success: boolean; exams?: any[]; message?: string }> {
        try {
            const response = await api.get('/exams/history');
            if (response.data?.success) {
                return { success: true, exams: response.data.data?.exams || [] };
            }
            return { success: false, message: response.data?.message || 'خطا در دریافت تاریخچه' };
        } catch (error: any) {
            return { success: false, message: error.response?.data?.message || 'خطا در دریافت تاریخچه آزمون‌ها' };
        }
    }

    async getHistoryItem(source: string, id: number): Promise<{ success: boolean; exam?: any; kind?: string; message?: string }> {
        try {
            const response = await api.get(`/exams/history/${source}/${id}`);
            if (response.data?.success) {
                return {
                    success: true,
                    exam: response.data.data?.exam,
                    kind: response.data.data?.kind,
                };
            }
            return { success: false, message: response.data?.message || 'آزمون یافت نشد' };
        } catch (error: any) {
            return { success: false, message: error.response?.data?.message || 'خطا در دریافت آزمون' };
        }
    }

    async getUserExams(filters?: {
        status?: string;
        exam_type?: string;
        is_favorite?: boolean;
        limit?: number;
    }): Promise<{ success: boolean; exams?: SavedExam[]; message?: string }> {
        try {
            const queryParams = new URLSearchParams();
            if (filters?.status) queryParams.append('status', filters.status);
            if (filters?.exam_type) queryParams.append('exam_type', filters.exam_type);
            if (filters?.is_favorite !== undefined) queryParams.append('is_favorite', String(filters.is_favorite));
            if (filters?.limit) queryParams.append('limit', String(filters.limit));
            
            const response = await api.get(`/exams?${queryParams.toString()}`);
            
            if (response.data.success) {
                return { success: true, exams: response.data.data.exams };
            }
            return { success: false, message: response.data.message };
        } catch (error: any) {
            if (error.response?.status === 401) {
                return { success: false, message: 'لطفاً دوباره وارد شوید' };
            }
            return { success: false, message: 'خطا در دریافت آزمون‌ها' };
        }
    }

    async getExamById(id: number): Promise<{ success: boolean; exam?: SavedExamDetail; message?: string }> {
        try {
            const response = await api.get(`/exams/${id}`);
            
            if (response.data.success) {
                return { success: true, exam: response.data.data.exam };
            }
            return { success: false, message: response.data.message };
        } catch (error: any) {
            return { success: false, message: error.response?.data?.message || 'خطا در دریافت آزمون' };
        }
    }

    async updateExam(id: number, updates: {
        is_favorite?: boolean;
        tags?: string[];
        notes?: string;
        status?: string;
    }): Promise<{ success: boolean; message?: string }> {
        try {
            const response = await api.put(`/exams/${id}`, updates);
            
            if (response.data.success) {
                // 🔄 کش رو باطل کن چون داده‌ها تغییر کردن
                this.invalidateStatsCache();
                return { success: true, message: 'آزمون با موفقیت به‌روزرسانی شد' };
            }
            return { success: false, message: response.data.message };
        } catch (error: any) {
            return { success: false, message: error.response?.data?.message || 'خطا در به‌روزرسانی آزمون' };
        }
    }

    async deleteExam(id: number): Promise<{ success: boolean; message?: string }> {
        try {
            const response = await api.delete(`/exams/${id}`);
            
            if (response.data.success) {
                // 🔄 کش رو باطل کن چون داده‌ها تغییر کردن
                this.invalidateStatsCache();
                return { success: true, message: 'آزمون با موفقیت حذف شد' };
            }
            return { success: false, message: response.data.message };
        } catch (error: any) {
            return { success: false, message: error.response?.data?.message || 'خطا در حذف آزمون' };
        }
    }

    // 🔄 باطل کردن کش (مثلاً بعد از ذخیره/حذف آزمون)
    invalidateStatsCache() {
        this.statsCache = null;
        this.statsPromise = null;
    }

    async getUserStats(): Promise<{ 
        success: boolean; 
        stats?: DashboardStats; 
        recentExams?: RecentExam[];
        message?: string 
    }> {
        // 🔄 اگر کش هنوز معتبره، همون رو برگردان
        if (this.statsCache && (Date.now() - this.statsCache.timestamp) < this.STATS_CACHE_MS) {
            return this.statsCache.data;
        }

        // 🔄 اگر درخواستی در حال اجراست، منتظرش بمون (جلوگیری از درخواست موازی)
        if (this.statsPromise) {
            return this.statsPromise;
        }

        this.statsPromise = this._fetchStats();
        try {
            const result = await this.statsPromise;
            return result;
        } finally {
            this.statsPromise = null;
        }
    }

    private async _fetchStats(): Promise<{ 
        success: boolean; 
        stats?: DashboardStats; 
        recentExams?: RecentExam[];
        message?: string 
    }> {
        try {
            const response = await api.get('/exams/stats');
            
            if (response.data.success && response.data.data) {
                const raw = response.data.data.stats || {};
                const num = (v: any) => {
                    const n = Number(v);
                    return Number.isFinite(n) ? n : 0;
                };
                const result = { 
                    success: true, 
                    stats: {
                        totalExams: num(raw.total_exams),
                        completedExams: num(raw.completed_exams),
                        averageScore: Math.round(num(raw.avg_score)),
                        totalQuestions: num(raw.total_questions),
                        averageTime: num(raw.avg_time_minutes),
                        bestScore: num(raw.best_score),
                        worstScore: num(raw.worst_score),
                        totalCorrect: num(raw.total_correct),
                        totalWrong: num(raw.total_wrong)
                    },
                    recentExams: response.data.data.recentExams || []
                };
                // 🔄 ذخیره در کش
                this.statsCache = { data: result, timestamp: Date.now() };
                return result;
            }
            return { success: false, message: 'خطا در دریافت آمار' };
        } catch (error: any) {
            return { success: false, message: error.response?.data?.message || 'خطا در دریافت آمار' };
        }
    }

    async getProgress(): Promise<{
        success: boolean;
        stats?: DashboardStats & { totalCorrect?: number; totalWrong?: number };
        exams?: SavedExam[];
        message?: string;
    }> {
        try {
            const response = await api.get('/exams/progress');
            if (!response.data.success || !response.data.data) {
                return { success: false, message: response.data.message || 'خطا در دریافت نمودار پیشرفت' };
            }
            const raw = response.data.data.stats || {};
            const num = (v: any) => {
                const n = Number(v);
                return Number.isFinite(n) ? n : 0;
            };
            const exams = (response.data.data.exams || []).map((exam: any) => ({
                ...exam,
                exam_title: exam.exam_title || exam.title,
                score_percentage: num(exam.score_percentage),
                correct_count: num(exam.correct_count),
                wrong_count: num(exam.wrong_count),
                status: 'completed'
            }));
            return {
                success: true,
                stats: {
                    totalExams: num(raw.completed_exams || raw.total_exams),
                    completedExams: num(raw.completed_exams),
                    averageScore: Math.round(num(raw.avg_score)),
                    totalQuestions: num(raw.total_questions),
                    averageTime: 0,
                    bestScore: num(raw.best_score),
                    worstScore: num(raw.worst_score),
                    totalCorrect: num(raw.total_correct),
                    totalWrong: num(raw.total_wrong)
                },
                exams
            };
        } catch (error: any) {
            try {
                const [statsResult, examsResult] = await Promise.all([
                    this.getUserStats(),
                    this.getUserExams({ status: 'completed', limit: 100 })
                ]);
                const exams = (examsResult.exams || []).map((exam: any) => ({
                    ...exam,
                    exam_title: exam.exam_title || exam.title,
                    score_percentage: Number(exam.score_percentage) || 0,
                    correct_count: Number(exam.correct_count) || 0,
                    wrong_count: Number(exam.wrong_count) || 0,
                    status: 'completed'
                }));
                return {
                    success: true,
                    stats: statsResult.stats,
                    exams
                };
            } catch (_) {
                return { success: false, message: error.response?.data?.message || 'خطا در دریافت نمودار پیشرفت' };
            }
        }
    }
}

export const examStorageService = new ExamStorageService();
