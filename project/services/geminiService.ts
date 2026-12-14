// services/geminiService.ts
// ساخت آزمون فقط از طریق بک‌اند انجام می‌شود تا کلیدهای سرویس و کنترل سهمیه در مرورگر افشا یا دور زده نشوند.
import type { ExamConfig, GeminiResponse } from '../types';
import api from './api';

export const generateExam = async (
  config: ExamConfig,
  _opts?: { skipAutoSave?: boolean }
): Promise<GeminiResponse> => {
  const hasCurriculum = Boolean(config.grade_id || config.textbook_id);
  const booklet = String(config.booklet_text || config.source_text || '').trim();
  if (!hasCurriculum && booklet.length < 10) {
    throw new Error('پایه و کتاب را انتخاب کنید یا متن منبع را وارد کنید');
  }

  try {
    const generationRes = await api.post('/generation/exam', config, { timeout: 120000 });
    if (!generationRes.data?.success || !generationRes.data?.data) {
      throw new Error(generationRes.data?.message || 'خطا در ساخت آزمون. لطفاً دوباره تلاش کنید.');
    }

    const data = generationRes.data.data as GeminiResponse;
    // ذخیره جدا از ساخت سوال است تا خطای /exams/start مانع شروع آزمون نشود.
    return data;
  } catch (error: any) {
    const status = error?.response?.status;
    const serverMessage = error?.response?.data?.message;
    if (status === 429 || status === 403) {
      throw new Error(serverMessage || 'سقف سهمیه شما کامل شده است. اشتراک خود را تمدید یا ارتقا دهید.');
    }
    if (status === 500 && String(serverMessage || '').includes('شروع آزمون')) {
      throw new Error('ساخت سوال انجام شد اما ذخیره اولیه آزمون روی سرور خطا داد. صفحه را تازه‌سازی کنید یا اسکریپت رفع روی سرور را اجرا کنید.');
    }
    if (error?.code === 'ECONNABORTED' || String(error.message || '').toLowerCase().includes('timeout')) {
      throw new Error('ساخت آزمون بیشتر از حد انتظار طول کشید. متن را کمی کوتاه‌تر کنید یا دوباره تلاش کنید.');
    }
    throw new Error(serverMessage || error.message || 'خطا در ساخت آزمون. لطفاً دوباره تلاش کنید.');
  }
};

export const importExamPaper = async (payload: {
  text?: string;
  images?: { mime: string; data: string }[];
}): Promise<{ title?: string; questions: any[]; warning?: string }> => {
  try {
    const res = await api.post('/generation/paper-import', {
      text: payload.text || '',
      images: (payload.images || []).slice(0, 3),
    }, { timeout: 180000 });
    if (!res.data?.success || !res.data?.data) {
      throw new Error(res.data?.message || 'خواندن برگه انجام نشد');
    }
    return res.data.data;
  } catch (error: any) {
    const status = error?.response?.status;
    const serverMessage = error?.response?.data?.message;
    if (status === 429) {
      throw new Error(serverMessage || 'الان تعداد درخواست‌ها زیاد است. کمی بعد دوباره فایل را بفرستید.');
    }
    if (status === 403) {
      throw new Error(serverMessage || 'برای ساخت آزمون از فایل باید اشتراک فعال داشته باشید.');
    }
    if (status === 503 || status === 502) {
      throw new Error(serverMessage || 'الان نتوانستیم برگه را کامل بخوانیم. چند دقیقه بعد دوباره تلاش کنید.');
    }
    if (status === 422) {
      throw new Error(serverMessage || 'سؤالی از این فایل به دست نیامد.');
    }
    if (error?.code === 'ECONNABORTED' || String(error.message || '').toLowerCase().includes('timeout')) {
      throw new Error('خواندن برگه بیش از حد طول کشید. فایل کوچک‌تری بفرستید یا متن را بچسبانید.');
    }
    throw new Error(serverMessage || error.message || 'خواندن برگه انجام نشد');
  }
};

export default { generateExam, importExamPaper };
