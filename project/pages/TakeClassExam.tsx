import React, { useState, useEffect, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import ExamView from '../components/ExamView';
import ResultsView from '../components/ResultsView';
import { classExamService } from '../services/classExamService';
import {
  FiAlertCircle, FiAlertTriangle, FiArrowLeft, FiArrowRight, FiAward,
  FiBookOpen, FiCheckCircle, FiClock, FiCopy, FiFileText, FiLayers,
  FiLock, FiShuffle, FiTarget, FiWifi,
} from 'react-icons/fi';
import type { GeminiResponse, UserAnswers } from '../types';
import { parseAdvanced } from '../utils/classExamSettings';
import '../styles/class-exam-briefing.css';

const draftKey = (examId: number, attemptId: number) => `azmoonik:class-exam-draft:${examId}:${attemptId}`;

function readDraft(examId: number, attemptId: number): UserAnswers {
  try {
    const raw = window.localStorage.getItem(draftKey(examId, attemptId));
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
  } catch (_) {
    return {};
  }
}

function writeDraft(examId: number, attemptId: number, answers: UserAnswers) {
  try {
    window.localStorage.setItem(draftKey(examId, attemptId), JSON.stringify(answers));
  } catch (_) { /* حافظهٔ مرورگر ممکن است پر یا غیرفعال باشد */ }
}

function clearDraft(examId: number, attemptId: number) {
  try {
    window.localStorage.removeItem(draftKey(examId, attemptId));
  } catch (_) { /* noop */ }
}

interface LocationState {
  examId: number;
  examTitle?: string;
  className?: string;
}

interface ExamPreview {
  id?: number | string;
  title?: string;
  description?: string;
  class_name?: string;
  teacher_name?: string;
  exam_data?: any;
  config?: any;
  can_start?: boolean;
  in_progress?: boolean;
  attempts_used?: number;
  attempts_allowed?: number;
  window_message?: string;
  submission_status?: string | null;
}

function asExam(data: any) {
  if (!data) return null;
  if (Array.isArray(data.questions)) return data;
  if (data.exam && Array.isArray(data.exam.questions)) return data.exam;
  return data;
}

function asObject(value: any) {
  if (typeof value === 'string') {
    try { return JSON.parse(value); } catch { return {}; }
  }
  return value && typeof value === 'object' ? value : {};
}

const faNumber = (value: number | string) => new Intl.NumberFormat('fa-IR').format(Number(value || 0));
const faPoints = (value: number | string) => new Intl.NumberFormat('fa-IR', { maximumFractionDigits: 2 }).format(Number(value || 0));

function revealDescription(policy: any) {
  const mode = policy?.mode || 'immediate';
  if (mode === 'manual') return 'پس از انتشار نتیجه توسط معلم';
  if (mode === 'delay') {
    const minutes = Math.max(0, Number(policy?.delay_minutes) || 0);
    if (minutes >= 60 && minutes % 60 === 0) return `${faNumber(minutes / 60)} ساعت پس از ثبت پاسخ`;
    return `${faNumber(minutes)} دقیقه پس از ثبت پاسخ`;
  }
  if (mode === 'at' && policy?.at) {
    const date = new Date(policy.at);
    if (!Number.isNaN(date.getTime())) return `از ${date.toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' })}`;
  }
  return 'بلافاصله پس از پایان آزمون';
}

const TakeClassExam: React.FC = () => {
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as LocationState | null;
  const examId = state?.examId ? Number(state.examId) : 0;

  const [previewExam, setPreviewExam] = useState<ExamPreview | null>(null);
  const [examData, setExamData] = useState<any>(null);
  const [examTitle, setExamTitle] = useState(state?.examTitle || '');
  const [className, setClassName] = useState(state?.className || '');
  const [timeLimit, setTimeLimit] = useState(30);
  const [remaining, setRemaining] = useState<number>(0);
  const [attemptId, setAttemptId] = useState<number | null>(null);
  const [noBack, setNoBack] = useState(false);
  const [preventCopy, setPreventCopy] = useState(false);
  const [initialAnswers, setInitialAnswers] = useState<UserAnswers>({});
  const [loading, setLoading] = useState(true);
  const [starting, setStarting] = useState(false);
  const [isStarted, setIsStarted] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [finished, setFinished] = useState<any>(null);

  useEffect(() => {
    if (!examId) {
      setError('اطلاعات آزمون یافت نشد. از فهرست آزمون‌های کلاس دوباره وارد شوید.');
      setLoading(false);
      return;
    }
    let cancelled = false;
    (async () => {
      const result = await classExamService.getExamById(examId);
      if (cancelled) return;
      if (!result.success || !result.exam) {
        setError(result.message || 'اطلاعات آزمون دریافت نشد');
        setLoading(false);
        return;
      }
      const exam = result.exam as ExamPreview;
      setPreviewExam(exam);
      setExamTitle((previous) => previous || exam.title || exam.exam_data?.title || 'آزمون کلاسی');
      setClassName((previous) => previous || exam.class_name || '');
      setLoading(false);
    })();
    return () => { cancelled = true; };
  }, [examId]);

  const handleStartExam = async () => {
    if (!examId || starting || !previewExam) return;
    setStarting(true);
    setError(null);
    try {
      const started = await classExamService.startExam(examId);
      if (!started.success || !started.data) {
        setError(started.message || 'شروع آزمون انجام نشد. تنظیمات و زمان برگزاری را بررسی کنید.');
        return;
      }
      const data = started.data;
      const nextExam = asExam(data.exam_data);
      if (!nextExam || !Array.isArray(nextExam.questions)) {
        setError('دادهٔ سؤال‌های آزمون دریافت نشد. لطفاً با معلم تماس بگیرید.');
        return;
      }
      setAttemptId(data.attempt_id);
      setExamData(nextExam);
      setExamTitle((previous) => previous || nextExam.title || previewExam.title || 'آزمون کلاسی');
      setClassName((previous) => previous || previewExam.class_name || '');
      setTimeLimit(data.settings?.exam_duration || 30);
      setRemaining(typeof data.remaining_seconds === 'number' ? data.remaining_seconds : (data.settings?.exam_duration || 30) * 60);
      setNoBack(!!data.settings?.no_back);
      setPreventCopy(!!data.settings?.prevent_copy);
      // پاسخ‌های روی این دستگاه جدیدترند؛ اگر وجود داشته باشند بر نسخهٔ سرور مقدم‌اند.
      setInitialAnswers({ ...(data.answers || {}), ...readDraft(examId, data.attempt_id) });
      setIsStarted(true);
    } catch (_) {
      setError('خطا در ارتباط با سرور هنگام شروع آزمون. دوباره تلاش کنید.');
    } finally {
      setStarting(false);
    }
  };

  const handleProgress = useCallback((answers: UserAnswers) => {
    if (!examId || !attemptId) return;
    writeDraft(examId, attemptId, answers);
    classExamService.saveProgress(examId, attemptId, answers);
  }, [examId, attemptId]);

  // true فقط وقتی سرور ثبت را تأیید کند. در غیر این صورت آزمون باز می‌ماند و ExamView دوباره تلاش می‌کند.
  const handleSubmit = async (answers: UserAnswers, timeSpent: number): Promise<boolean> => {
    if (!examId) return false;
    try {
      const result = await classExamService.submitExam(examId, answers, timeSpent, attemptId || undefined);
      if (!result.success) return false;
      const data: any = result.data || result;
      const exam = asExam(data.exam_data) || { id: String(examId), title: examTitle, questions: [] };
      const openGrades: Record<string, any> = {};
      (Array.isArray(data.open_review) ? data.open_review : []).forEach((item: any) => {
        if (!item?.q_id) return;
        openGrades[item.q_id] = {
          correct: item.ai_correct === true,
          spelling: item.spelling === true,
          note: item.note || '',
          method: 'server',
        };
      });
      if (attemptId) clearDraft(examId, attemptId);
      setFinished({
        answers,
        timeSpent,
        pendingTeacher: data.grading_status === 'pending_teacher' || data.pending_teacher,
        reveal: data.reveal || { score: true, key: true, solution: true },
        serverScore: {
          score: data.score,
          total: data.totalPoints ?? data.total_points,
          percentage: data.scorePercentage ?? data.score_percentage,
        },
        openGrades,
        submissionId: data.submission_id || null,
        takenAt: Date.now(),
        response: {
          exam: {
            id: String(exam.id || examId),
            title: exam.title || examTitle,
            questions: exam.questions || [],
            type: exam.type,
            difficulty: exam.difficulty,
          },
          grading_instructions: { weights: { mcq: 1, fitb: 2, short: 2, tf: 1 } },
          feedback_template: { fa: 'نتیجه آزمون کلاسی' },
          ui_theme: { primary: '#1E40AF', accent: '#3B82F6', background: '#F9FAFB', text_on_primary: '#FFFFFF' },
        } as GeminiResponse,
      });
      return true;
    } catch (_) {
      return false;
    }
  };

  const handleBack = () => navigate('/app');
  const previewConfig = asObject(previewExam?.config);
  const previewSettings = parseAdvanced(previewConfig);
  const previewExamData = asExam(previewExam?.exam_data);
  const previewTitle = previewExam?.title || previewExamData?.title || examTitle || 'آزمون کلاسی';
  const previewClassName = previewExam?.class_name || className;
  const questionCount = Array.isArray(previewExamData?.questions) ? previewExamData.questions.length : 0;
  const previewDuration = Math.max(1, Number(previewConfig.exam_duration) || 30);
  const attemptsUsed = Math.max(0, Number(previewExam?.attempts_used) || 0);
  const attemptsAllowed = Math.max(1, Number(previewExam?.attempts_allowed) || previewSettings.max_attempts || 1);
  const isResuming = Boolean(previewExam?.in_progress);
  const canEnterExam = isResuming || previewExam?.can_start === true;
  const cannotStartMessage = previewExam?.window_message || (attemptsUsed >= attemptsAllowed
    ? 'تعداد تلاش‌های مجاز این آزمون به پایان رسیده است.'
    : 'این آزمون در حال حاضر برای شرکت شما فعال نیست. وضعیت برگزاری را از معلم پیگیری کنید.');
  const description = String(previewExam?.description || '').trim();
  const generatedDescription = `آزمون ${previewExamData?.type || previewConfig.exam_type || ''} - سطح ${previewExamData?.difficulty || previewConfig.difficulty || ''}`.trim();
  const defaultClassDescription = `آزمون کلاس ${previewClassName || ''}`.trim();
  const isGenericDescription = !description || description === generatedDescription || description === defaultClassDescription;
  const showTeacherNote = !isGenericDescription;

  const tips: { icon: React.ReactNode; title: string; text: string; tone?: string }[] = [
    { icon: <FiBookOpen />, title: 'صورت هر سؤال را کامل بخوان', text: 'پیش از انتخاب پاسخ، همهٔ بخش‌های سؤال و گزینه‌ها را با دقت بررسی کن.' },
    { icon: <FiClock />, title: 'زمانت را مدیریت کن', text: `برای ${faNumber(previewDuration)} دقیقهٔ آزمون برنامه داشته باش؛ با خروج از صفحه، زمانِ تلاشِ آغازشده متوقف نمی‌شود.`, tone: 'violet' },
    { icon: <FiTarget />, title: 'پاسخ را با دقت ثبت کن', text: 'در سؤال‌های تشریحی، پاسخ را روشن و خوانا بنویس و پیش از رفتن به سؤال بعد آن را بررسی کن.', tone: 'teal' },
    { icon: <FiWifi />, title: 'با اتصال پایدار وارد شو', text: 'قبل از شروع، اینترنت و شارژ دستگاهت را بررسی کن تا تمرکزت در میانهٔ آزمون به‌هم نخورد.', tone: 'blue' },
  ];
  if (previewSettings.no_back) {
    tips.push({ icon: <FiAlertTriangle />, title: 'امکان بازگشت به سؤال قبلی نیست', text: 'بعد از رفتن به سؤال بعدی، نمی‌توانی به سؤال‌های قبلی برگردی؛ پاسخ را پیش از ادامه بازبینی کن.', tone: 'amber' });
  } else {
    tips.push({ icon: <FiCheckCircle />, title: 'بازبینی سؤال‌های قبلی مجاز است', text: 'می‌توانی بین سؤال‌ها رفت‌وبرگشت کنی و پاسخ‌هایت را مرور یا اصلاح کنی.', tone: 'teal' });
  }
  if (previewSettings.prevent_copy) {
    tips.push({ icon: <FiCopy />, title: 'کپی متن سؤال محدود شده', text: 'در محیط آزمون، کپی مستقیم متن محدود است؛ این قابلیت بازدارنده است و جایگزین نظارت آزمون نیست.', tone: 'amber' });
  }
  if (previewSettings.shuffle_questions || previewSettings.shuffle_options) {
    const shuffled = [
      previewSettings.shuffle_questions ? 'ترتیب سؤال‌ها' : '',
      previewSettings.shuffle_options ? 'ترتیب گزینه‌ها' : '',
    ].filter(Boolean).join(' و ');
    tips.push({ icon: <FiShuffle />, title: 'چیدمان آزمون', text: `${shuffled} ممکن است برای هر دانش‌آموز متفاوت باشد.`, tone: 'violet' });
  }
  if (previewSettings.negative_mark > 0) {
    tips.push({ icon: <FiAlertCircle />, title: 'نمره منفی فعال است', text: `در سؤال‌های چهارگزینه‌ای، به ازای هر پاسخ نادرست ${faPoints(previewSettings.negative_mark)} نمره از نمرهٔ تو کم می‌شود.`, tone: 'amber' });
  }

  const settingRows: { icon: React.ReactNode; label: string; value: string; detail: string }[] = [
    { icon: <FiClock />, label: 'زمان پاسخ‌گویی', value: `${faNumber(previewDuration)} دقیقه`, detail: 'زمان‌سنج پس از شروع آزمون فعال می‌شود.' },
    { icon: <FiFileText />, label: 'تعداد سؤال', value: `${faNumber(questionCount)} سؤال`, detail: 'سؤال‌ها در صفحهٔ آزمون نمایش داده می‌شوند.' },
    { icon: <FiLayers />, label: 'تلاش مجاز', value: isResuming ? 'تلاش قبلی' : `${faNumber(attemptsUsed)} از ${faNumber(attemptsAllowed)}`, detail: isResuming ? 'این تلاش ادامه پیدا می‌کند و زمان آن متوقف نشده است.' : 'تلاش‌های استفاده‌شده و مجاز برای حساب تو.' },
    { icon: <FiLock />, label: 'بازگشت به سؤال قبل', value: previewSettings.no_back ? 'غیرفعال' : 'مجاز', detail: previewSettings.no_back ? 'پس از عبور از سؤال، بازگشت ممکن نیست.' : 'امکان مرور و اصلاح پاسخ‌ها وجود دارد.' },
    { icon: <FiCopy />, label: 'کپی متن سؤال', value: previewSettings.prevent_copy ? 'محدود' : 'محدود نشده', detail: previewSettings.prevent_copy ? 'محدودیت کپی در محیط آزمون فعال است.' : 'محدودیتی از طرف تنظیم آزمون فعال نیست.' },
    { icon: <FiShuffle />, label: 'ترتیب سؤال و گزینه', value: previewSettings.shuffle_questions || previewSettings.shuffle_options ? 'ممکن است جابه‌جا شود' : 'ترتیب ثابت', detail: [previewSettings.shuffle_questions ? 'سؤال‌ها جابه‌جا می‌شوند.' : '', previewSettings.shuffle_options ? 'گزینه‌ها جابه‌جا می‌شوند.' : ''].filter(Boolean).join(' ') || 'ترتیب نمایش برای همه یکسان است.' },
    { icon: <FiTarget />, label: 'نمره منفی چهارگزینه‌ای', value: previewSettings.negative_mark > 0 ? `${faPoints(previewSettings.negative_mark)} نمره` : 'ندارد', detail: previewSettings.negative_mark > 0 ? 'به ازای هر پاسخ نادرستِ چهارگزینه‌ای، این مقدار از نمرهٔ کل کم می‌شود.' : 'پاسخ نادرست چهارگزینه‌ای نمره منفی ندارد.' },
  ];
  const resultPolicies = [
    { label: 'نمره', value: revealDescription(previewSettings.score_reveal) },
    { label: 'پاسخ‌نامه', value: revealDescription(previewSettings.key_reveal) },
    { label: 'راه‌حل‌ها', value: revealDescription(previewSettings.solution_reveal) },
  ];

  if (loading) {
    return <div className="ceb-state"><span className="ceb-spinner" /><p>در حال آماده‌سازی اطلاعات آزمون…</p></div>;
  }

  if (!previewExam) {
    return (
      <main className="ceb-shell" dir="rtl">
        <section className="ceb-error-card" role="alert">
          <span><FiAlertCircle /></span><h1>آزمون در دسترس نیست</h1>
          <p>{error || 'اطلاعات آزمون دریافت نشد.'}</p>
          <button type="button" onClick={handleBack}><FiArrowRight /> بازگشت به آزمون‌های کلاس</button>
        </section>
      </main>
    );
  }

  if (!isStarted) {
    return (
      <main className="ceb-shell" dir="rtl">
        <div className="ceb-glow ceb-glow--one" aria-hidden="true" />
        <div className="ceb-glow ceb-glow--two" aria-hidden="true" />
        <div className="ceb-wrap">
          <button type="button" className="ceb-back" onClick={handleBack}><FiArrowRight /> بازگشت به آزمون‌های کلاس</button>

          <header className="ceb-hero">
            <div className="ceb-hero__copy">
              <span className="ceb-kicker"><FiAward /> راهنمای شروع آزمون</span>
              <h1>قبل از شروع،<br /><em>با آمادگی وارد شو</em></h1>
              <p>نکته‌های زیر را مرور کن تا با آگاهی از شرایط این آزمون، با تمرکز بیشتری پاسخ بدهی.</p>
              <div className="ceb-exam-title">
                <span><FiBookOpen /></span>
                <div><small>{previewClassName ? `کلاس ${previewClassName}` : 'آزمون کلاسی'}</small><strong>{previewTitle}</strong>{previewExam.teacher_name ? <small>طراح: {previewExam.teacher_name}</small> : null}</div>
              </div>
            </div>
            <div className="ceb-hero__visual" aria-hidden="true">
              <div className="ceb-orbit ceb-orbit--one" /><div className="ceb-orbit ceb-orbit--two" />
              <div className="ceb-hero-card"><span><FiCheckCircle /></span><small>چند لحظه برای آمادگی</small><strong>آرام باش؛<br />سؤال‌ها را یکی‌یکی حل کن</strong><i /><i /><i /></div>
              <b className="ceb-floating ceb-floating--top"><FiTarget /> تمرکز روی هر سؤال</b>
              <b className="ceb-floating ceb-floating--bottom"><FiClock /> زمان را هوشمندانه مدیریت کن</b>
            </div>
          </header>

          {error && <div className="ceb-inline-error" role="alert"><FiAlertCircle /><span>{error}</span></div>}

          <section className="ceb-summary" aria-label="خلاصه آزمون">
            {[
              { icon: <FiFileText />, label: 'تعداد سؤال', value: `${faNumber(questionCount)} سؤال`, tone: 'indigo' },
              { icon: <FiClock />, label: 'زمان پاسخ‌گویی', value: `${faNumber(previewDuration)} دقیقه`, tone: 'teal' },
              { icon: <FiLayers />, label: isResuming ? 'وضعیت' : 'تلاش‌ها', value: isResuming ? 'ادامه تلاش قبلی' : `${faNumber(attemptsUsed)} از ${faNumber(attemptsAllowed)}`, tone: 'blue' },
              { icon: <FiTarget />, label: 'نمره منفی چهارگزینه‌ای', value: previewSettings.negative_mark > 0 ? `${faPoints(previewSettings.negative_mark)} نمره` : 'ندارد', tone: previewSettings.negative_mark > 0 ? 'amber' : 'violet' },
            ].map((item) => <article className={`ceb-stat ceb-stat--${item.tone}`} key={item.label}><span>{item.icon}</span><small>{item.label}</small><strong>{item.value}</strong></article>)}
          </section>

          {showTeacherNote && <section className="ceb-teacher-note"><span><FiFileText /></span><div><small>یادداشت معلم</small><p>{description}</p></div></section>}

          <div className="ceb-content-grid">
            <section className="ceb-tips-card">
              <header className="ceb-section-heading"><span>چک‌لیست پیش از ورود</span><h2>چند نکتهٔ مهم برای این آزمون</h2><p>شرایط اختصاصی آزمون و توصیه‌های کاربردی را مرور کن.</p></header>
              <div className="ceb-tips-list">
                {tips.map((tip, index) => <article className={`ceb-tip ${tip.tone ? `ceb-tip--${tip.tone}` : ''}`} key={`${tip.title}-${index}`}><span className="ceb-tip__icon">{tip.icon}</span><div><h3>{tip.title}</h3><p>{tip.text}</p></div></article>)}
              </div>
              <div className="ceb-good-luck"><span><FiAward /></span><div><strong>موفق باشی!</strong><p>با آرامش جلو برو و بهترین تلاشت را انجام بده.</p></div></div>
            </section>

            <aside className="ceb-settings-card">
              <header><span className="ceb-settings-card__icon"><FiLayers /></span><div><h2>تنظیمات این آزمون</h2><p>طبق مواردی که معلم برای این آزمون انتخاب کرده</p></div></header>
              <div className="ceb-setting-list">
                {settingRows.map((item) => <div className="ceb-setting" key={item.label}><span className="ceb-setting__icon">{item.icon}</span><div><strong>{item.label}</strong><small>{item.detail}</small></div><b>{item.value}</b></div>)}
              </div>
              <section className="ceb-result-policy"><h3>نمایش پس از پایان</h3>{resultPolicies.map((item) => <div key={item.label}><span>{item.label}</span><strong>{item.value}</strong></div>)}</section>
            </aside>
          </div>

          {!canEnterExam && <div className="ceb-closed-note" role="status"><FiLock /><span>{cannotStartMessage}</span></div>}
          {questionCount === 0 && <div className="ceb-closed-note" role="alert"><FiAlertCircle /><span>برای این آزمون سؤالی دریافت نشد. قبل از شروع، موضوع را با معلم پیگیری کن.</span></div>}

          <section className="ceb-action-bar">
            <div><span>وقتی آماده‌ای</span><h2>{isResuming ? 'به تلاش قبلی ادامه بده' : 'آزمون را با تمرکز شروع کن'}</h2><p>{isResuming ? 'زمان تلاش قبلی متوقف نشده است؛ پس از ادامه، زمان باقی‌مانده محاسبه می‌شود.' : 'با زدن دکمه، تلاش ثبت و زمان آزمون آغاز می‌شود.'}</p></div>
            <button type="button" onClick={handleStartExam} disabled={!canEnterExam || questionCount === 0 || starting}>
              {starting ? 'در حال آماده‌سازی…' : isResuming ? 'ادامه آزمون' : 'شروع آزمون'}
              {starting ? <span className="ceb-button-spinner" /> : <FiArrowLeft />}
            </button>
          </section>
        </div>
      </main>
    );
  }

  if (error || !examData) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100vh', gap: '20px' }}>
        <FiAlertCircle size={48} color="#ef4444" />
        <h3>آزمون شروع نشد</h3>
        <p>{error || 'اطلاعات آزمون یافت نشد'}</p>
        <button onClick={handleBack} style={{ padding: '10px 20px', background: '#2563eb', color: 'white', border: 'none', borderRadius: '8px', cursor: 'pointer' }}>
          <FiArrowRight style={{ display: 'inline', marginLeft: '8px' }} /> بازگشت به کلاس‌ها
        </button>
      </div>
    );
  }

  if (finished) {
    const hideScore = (finished.reveal && finished.reveal.score === false) || (finished.serverScore && finished.serverScore.percentage == null);
    const hideKey = finished.reveal && finished.reveal.key === false;
    const hideSolution = finished.reveal && finished.reveal.solution === false;
    return (
      <div>
        <div style={{ padding: '16px 24px', background: '#1e293b', color: 'white' }}>
          <button onClick={handleBack} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', fontSize: '16px' }}>← بازگشت به کلاس‌ها</button>
        </div>
        {hideScore && hideKey ? (
          <div style={{ maxWidth: 640, margin: '40px auto', padding: 24, background: '#fff', borderRadius: 16, textAlign: 'center' }}>
            <h2>پاسخ شما ثبت شد</h2>
            <p style={{ color: '#64748b' }}>نمره و پاسخ‌نامه طبق تنظیم معلم بعداً نمایش داده می‌شود.</p>
            <button onClick={handleBack} style={{ marginTop: 16, padding: '10px 18px', background: '#1e40af', color: '#fff', border: 0, borderRadius: 10, fontFamily: 'inherit', fontWeight: 800 }}>بازگشت</button>
          </div>
        ) : (
          <ResultsView
            response={finished.response}
            userAnswers={finished.answers}
            userName=""
            onRestart={handleBack}
            timeSpent={finished.timeSpent}
            examDuration={timeLimit}
            hideSave
            restartLabel="بازگشت به کلاس‌ها"
            negativeMark={previewSettings.negative_mark}
            scorePendingTeacher={finished.pendingTeacher}
            initialOpenGrades={finished.openGrades}
            savedExamId={finished.submissionId || null}
            examSource="class"
            examTakenAt={finished.takenAt || null}
            hideScore={hideScore}
            hideKey={hideKey}
            hideSolution={hideSolution}
            paperMeta={{
              title: examTitle,
              className,
              subject: examTitle,
              durationMin: timeLimit,
              studentName: '',
              designer: '',
            }}
          />
        )}
      </div>
    );
  }

  return (
    <div>
      <div style={{ padding: '16px 24px', background: '#1e293b', color: 'white', display: 'flex', alignItems: 'center', gap: '20px' }}>
        <button onClick={handleBack} style={{ background: 'none', border: 'none', color: 'white', cursor: 'pointer', fontSize: '16px' }}>
          ← بازگشت
        </button>
        <div>
          <h2 style={{ margin: 0 }}>{examTitle || 'آزمون کلاس'}</h2>
          {className ? <p style={{ margin: 0, fontSize: '14px', opacity: 0.8 }}>کلاس: {className}</p> : null}
        </div>
      </div>
      <ExamView
        examData={examData}
        onSubmit={handleSubmit}
        duration={timeLimit}
        classMode
        noBack={noBack}
        preventCopy={preventCopy}
        remainingSeconds={remaining}
        initialAnswers={initialAnswers}
        onProgress={handleProgress}
      />
    </div>
  );
};

export default TakeClassExam;
