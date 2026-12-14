// src/components/student/StudentClasses.tsx
import React, { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiLink, FiCheck, FiX, FiUsers, FiBookOpen, FiArrowRight,
  FiClock, FiUser, FiLogOut, FiHome, FiAlertCircle, FiCalendar,
  FiCopy, FiBarChart2, FiTrendingUp, FiAward, FiEye, FiFileText,
  FiPlus, FiSearch, FiRefreshCw, FiCheckCircle, FiLayers
} from 'react-icons/fi';
import { classService, Class } from '../../services/classService';
import { classExamService } from '../../services/classExamService';
import ResultsView from '../ResultsView';
import RichContent from '../RichContent';
import type { GeminiResponse, UserAnswers } from '../../types';

interface StudentClassesProps {
  studentId: number;
  studentName: string;
  onJoinClass?: () => void;
}

interface Exam {
  id: number;
  title: string;
  description: string;
  exam_data: any;
  config: any;
  status: string;
  class_name?: string;
  teacher_name?: string;
  class_id: number;
  submission_status?: string;
  score?: number;
  score_percentage?: number;
}

interface ResultDetail {
  id: number;
  exam_id?: number;
  exam_title: string;
  class_name: string;
  score: number | null;
  total_points: number;
  score_percentage: number | null;
  submitted_at: string;
  attempt_no?: number;
  answers?: any;
  exam_data?: any;
  time_spent?: number;
  reveal?: { score?: boolean; key?: boolean; solution?: boolean };
}

function parseMaybe(value: any) {
  if (typeof value !== 'string') return value;
  try { return JSON.parse(value); } catch (_) { return value; }
}

function asExam(data: any) {
  const parsed = parseMaybe(data);
  if (!parsed) return parsed;
  if (Array.isArray(parsed.questions)) return parsed;
  if (parsed.exam && Array.isArray(parsed.exam.questions)) return parsed.exam;
  return parsed;
}

type TabKey = 'classes' | 'exams' | 'results';

const fa = (v: any) => String(v ?? 0).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const scoreColor = (percentage = 0) => percentage >= 80 ? '#10b981' : percentage >= 60 ? '#3b82f6' : percentage >= 40 ? '#f59e0b' : '#ef4444';
const scoreLabel = (percentage = 0) => percentage >= 80 ? 'عالی' : percentage >= 60 ? 'خوب' : percentage >= 40 ? 'متوسط' : 'نیازمند تمرین';

const StudentClasses: React.FC<StudentClassesProps> = ({ studentName, onJoinClass }) => {
  const navigate = useNavigate();
  const [classCode, setClassCode] = useState('');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error' | 'info'; text: string } | null>(null);
  const [myClasses, setMyClasses] = useState<Class[]>([]);
  const [loadingClasses, setLoadingClasses] = useState(true);
  const [showLeaveConfirm, setShowLeaveConfirm] = useState<number | null>(null);
  const [showJoinModal, setShowJoinModal] = useState(false);
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [classExams, setClassExams] = useState<Exam[]>([]);
  const [loadingExams, setLoadingExams] = useState(false);
  const [myResults, setMyResults] = useState<ResultDetail[]>([]);
  const [loadingResults, setLoadingResults] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('classes');
  const [selectedResult, setSelectedResult] = useState<ResultDetail | null>(null);
  const [showAnswersModal, setShowAnswersModal] = useState(false);
  const [analysisView, setAnalysisView] = useState<{
    response: GeminiResponse;
    answers: UserAnswers;
    timeSpent: number;
    hideScore: boolean;
    hideKey: boolean;
    hideSolution: boolean;
    negativeMark: number;
  } | null>(null);

  useEffect(() => {
    loadMyClasses();
    loadMyResults();
  }, []);

  const showMessage = (type: 'success' | 'error' | 'info', text: string, ms = 3500) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), ms);
  };

  const loadMyClasses = async () => {
    setLoadingClasses(true);
    try {
      const result = await classService.getMyClasses();
      if (result.success && result.classes) {
        setMyClasses(result.classes);
        const first = selectedClass && result.classes.find(c => c.id === selectedClass.id) ? selectedClass : result.classes[0] || null;
        setSelectedClass(first);
        if (first) await loadClassExams(first.id);
      } else {
        showMessage('error', result.message || 'خطا در دریافت کلاس‌ها');
      }
    } catch (_) {
      showMessage('error', 'خطا در ارتباط با سرور');
    } finally {
      setLoadingClasses(false);
    }
  };

  const loadClassExams = async (classId: number) => {
    setLoadingExams(true);
    try {
      const result = await classExamService.getMyExams(classId);
      if (result.success && result.exams) setClassExams(result.exams);
    } finally {
      setLoadingExams(false);
    }
  };

  const loadMyResults = async () => {
    setLoadingResults(true);
    try {
      const result = await classExamService.getMyResults();
      if (result.success && result.results) {
        setMyResults(result.results.map((row: any) => ({
          ...row,
          answers: parseMaybe(row.answers) || {},
          exam_data: asExam(row.exam_data),
        })));
      }
    } finally {
      setLoadingResults(false);
    }
  };

  const handleSelectClass = async (cls: Class, tab: TabKey = 'exams') => {
    setSelectedClass(cls);
    setActiveTab(tab);
    await loadClassExams(cls.id);
  };

  const handleJoinClass = async () => {
    const cleanCode = classCode.trim().toUpperCase();
    if (!cleanCode) return showMessage('error', 'لطفاً کد کلاس را وارد کنید');
    setLoading(true);
    try {
      const result = await classService.joinClassByCode(cleanCode);
      if (result.success) {
        showMessage('success', result.message || 'با موفقیت به کلاس پیوستید');
        setClassCode('');
        setShowJoinModal(false);
        await loadMyClasses();
        await loadMyResults();
        if (onJoinClass) onJoinClass();
      } else showMessage('error', result.message || 'کد کلاس معتبر نیست');
    } catch (error: any) {
      showMessage('error', error?.response?.data?.message || 'خطا در ارتباط با سرور');
    } finally {
      setLoading(false);
    }
  };

  const confirmLeaveClass = async () => {
    if (!showLeaveConfirm) return;
    const classId = showLeaveConfirm;
    try {
      const result = await classService.leaveClass(classId);
      if (result.success) {
        showMessage('success', 'با موفقیت از کلاس خارج شدید');
        setShowLeaveConfirm(null);
        if (selectedClass?.id === classId) {
          setSelectedClass(null);
          setClassExams([]);
        }
        await loadMyClasses();
      } else showMessage('error', result.message || 'خطا در خروج از کلاس');
    } catch (_) {
      showMessage('error', 'خطا در ارتباط با سرور');
    }
  };

  const openAnalysis = async (result: ResultDetail, examId?: number) => {
    let examData = asExam(result.exam_data);
    let negativeMark = 0;
    const id = examId || result.exam_id;
    if (id) {
      try {
        const fetched = await classExamService.getExamById(id);
        if (fetched.success && fetched.exam?.exam_data) examData = asExam(fetched.exam.exam_data) || examData;
        const cfg = parseMaybe(fetched.exam?.config) || {};
        negativeMark = Math.max(0, Number(cfg.negative_mark) || 0);
      } catch (_) { /* داده محلی */ }
    }
    const exam = examData || { id: String(result.id), title: result.exam_title, questions: [] };
    setAnalysisView({
      answers: parseMaybe(result.answers) || {},
      timeSpent: Number(result.time_spent || 0),
      hideScore: result.reveal?.score === false || result.score_percentage == null,
      hideKey: result.reveal?.key === false,
      hideSolution: result.reveal?.solution === false,
      negativeMark,
      response: {
        exam: {
          id: String(exam.id || result.id),
          title: exam.title || result.exam_title,
          questions: exam.questions || [],
          type: exam.type,
          difficulty: exam.difficulty,
        },
        grading_instructions: { weights: { mcq: 1, fitb: 2, short: 2, tf: 1 } },
        feedback_template: { fa: 'کارنامه آزمون کلاس' },
        ui_theme: { primary: '#1E40AF', accent: '#3B82F6', background: '#F9FAFB', text_on_primary: '#FFFFFF' },
      },
    });
  };

  const handleStartExam = (exam: any) => {
    if (exam.in_progress || exam.can_start) {
      navigate('/app/take-class-exam', {
        state: {
          examId: exam.id,
          examTitle: exam.title,
          className: exam.class_name,
        }
      });
      return;
    }
    if (exam.submission_status === 'completed') {
      const found = myResults.find((r) => Number(r.exam_id) === Number(exam.id));
      if (found) return openAnalysis(found, exam.id);
      return showMessage('info', 'کارنامه این آزمون را از تب نتایج باز کنید');
    }
    showMessage('info', exam.window_message || 'الان نمی‌توانید در این آزمون شرکت کنید');
  };

  const copyClassCode = async (code: string) => {
    await navigator.clipboard.writeText(code);
    showMessage('success', 'کد کلاس کپی شد', 2200);
  };

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return myClasses;
    return myClasses.filter(cls => [cls.name, cls.teacher_name, cls.subject, cls.grade_level, cls.class_code].some(v => String(v || '').toLowerCase().includes(q)));
  }, [myClasses, search]);

  const publishedExams = classExams.filter(e => e.status === 'published');
  const pendingExams = publishedExams.filter((e: any) => e.can_start || e.in_progress);
  const avgScore = myResults.length ? Math.round(myResults.reduce((sum, r) => sum + (r.score_percentage || 0), 0) / myResults.length) : 0;
  const bestScore = myResults.length ? Math.max(...myResults.map(r => r.score_percentage || 0)) : 0;

  const isAnswerCorrect = (question: any, userAnswers: any = {}) => {
    const userAnswer = userAnswers[question.q_id];
    if (!userAnswer) return false;
    if (question.type === 'mcq' || question.type === 'tf') {
      const correct = question.options?.find((opt: any) => opt.is_correct);
      return correct?.id === userAnswer;
    }
    return typeof userAnswer === 'string' && typeof question.correct_answer === 'string' && userAnswer.trim().toLowerCase() === question.correct_answer.trim().toLowerCase();
  };

  const getUserAnswerText = (question: any, userAnswers: any = {}) => {
    const userAnswer = userAnswers[question.q_id];
    if (!userAnswer) return 'پاسخ داده نشده';
    if (question.type === 'mcq' || question.type === 'tf') return question.options?.find((opt: any) => opt.id === userAnswer)?.text || userAnswer;
    return userAnswer;
  };

  const getCorrectAnswerText = (question: any) => {
    if (question.type === 'mcq' || question.type === 'tf') return question.options?.find((opt: any) => opt.is_correct)?.text || 'پاسخ صحیح مشخص نشده';
    return question.correct_answer || 'پاسخ صحیح مشخص نشده';
  };

  return (
    <div className="student-classes-pro" dir="rtl">
      {message && <div className={`sc-toast ${message.type}`}>{message.type === 'success' ? <FiCheck /> : message.type === 'error' ? <FiX /> : <FiAlertCircle />}<span>{message.text}</span></div>}

      <section className="sc-hero">
        <div className="sc-hero-bg" />
        <div className="sc-hero-content">
          <div>
            <span className="sc-kicker"><FiLayers /> فضای کلاس‌ها</span>
            <h1>کلاس‌های من</h1>
            <p>{studentName} عزیز، کلاس‌ها، آزمون‌های کلاسی و نتایج خود را یکجا مدیریت کن.</p>
          </div>
          <button className="sc-join-main" onClick={() => setShowJoinModal(true)}><FiPlus /> پیوستن به کلاس</button>
        </div>
      </section>

      <section className="sc-stats-grid">
        {[
          { icon: <FiBookOpen />, label: 'کلاس‌های فعال', value: myClasses.length, color: '#1e40af' },
          { icon: <FiFileText />, label: 'آزمون‌های در انتظار', value: pendingExams.length, color: '#3b82f6' },
          { icon: <FiTrendingUp />, label: 'میانگین نمره', value: `${fa(avgScore)}٪`, color: '#10b981' },
          { icon: <FiAward />, label: 'بهترین نمره', value: `${fa(bestScore)}٪`, color: '#f59e0b' }
        ].map((item, i) => <div className="sc-stat" key={i} style={{ '--c': item.color } as React.CSSProperties}><div>{item.icon}</div><strong>{fa(item.value)}</strong><span>{item.label}</span></div>)}
      </section>

      <section className="sc-tabs">
        <button className={activeTab === 'classes' ? 'active' : ''} onClick={() => setActiveTab('classes')}><FiUsers /> کلاس‌ها</button>
        <button className={activeTab === 'exams' ? 'active' : ''} onClick={() => setActiveTab('exams')}><FiFileText /> آزمون‌ها</button>
        <button className={activeTab === 'results' ? 'active' : ''} onClick={() => setActiveTab('results')}><FiBarChart2 /> نتایج</button>
      </section>

      {activeTab === 'classes' && (
        <section className="sc-content-card">
          <div className="sc-toolbar"><div className="sc-search"><FiSearch /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="جستجوی کلاس، معلم یا کد کلاس..." /></div><button onClick={loadMyClasses}><FiRefreshCw /> بروزرسانی</button></div>
          {loadingClasses ? <div className="sc-loading"><div className="sc-spinner" /><p>در حال بارگذاری کلاس‌ها...</p></div> : filteredClasses.length === 0 ? <EmptyState icon={<FiBookOpen />} title={search ? 'کلاسی پیدا نشد' : 'هنوز عضو کلاسی نیستید'} text={search ? 'عبارت جستجو را تغییر دهید.' : 'کد کلاس را از معلم خود دریافت کنید و وارد کلاس شوید.'} action={() => setShowJoinModal(true)} actionText="پیوستن به کلاس" /> : (
            <div className="sc-class-grid">
              {filteredClasses.map(cls => (
                <article className={`sc-class-card ${selectedClass?.id === cls.id ? 'selected' : ''}`} key={cls.id} onClick={() => handleSelectClass(cls, 'exams')}>
                  <div className="sc-class-top"><div className="sc-class-icon"><FiBookOpen /></div><button onClick={(e) => { e.stopPropagation(); copyClassCode(cls.class_code); }}><FiCopy /></button></div>
                  <h3>{cls.name}</h3>
                  <p>{cls.description || 'توضیحی برای این کلاس ثبت نشده است'}</p>
                  <div className="sc-tags"><span>{cls.subject || 'درس نامشخص'}</span><span>{cls.grade_level || 'پایه نامشخص'}</span></div>
                  <div className="sc-class-meta"><span><FiUser /> {cls.teacher_name || 'معلم'}</span><span><FiLink /> {cls.class_code}</span></div>
                  <div className="sc-card-actions"><button onClick={(e) => { e.stopPropagation(); handleSelectClass(cls, 'exams'); }}><FiEye /> آزمون‌ها</button><button className="danger" onClick={(e) => { e.stopPropagation(); setShowLeaveConfirm(cls.id); }}><FiLogOut /> خروج</button></div>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      {activeTab === 'exams' && (
        <section className="sc-content-card">
          <div className="sc-section-head"><div><h2>آزمون‌های کلاس</h2><p>{selectedClass ? `کلاس ${selectedClass.name}` : 'برای نمایش آزمون‌ها یک کلاس انتخاب کنید'}</p></div>{selectedClass && <button onClick={() => loadClassExams(selectedClass.id)}><FiRefreshCw /> بروزرسانی</button>}</div>
          {!selectedClass ? <EmptyState icon={<FiFileText />} title="کلاسی انتخاب نشده" text="از تب کلاس‌ها، یک کلاس را انتخاب کنید." /> : loadingExams ? <div className="sc-loading"><div className="sc-spinner" /><p>در حال بارگذاری آزمون‌ها...</p></div> : publishedExams.length === 0 ? <EmptyState icon={<FiFileText />} title="آزمونی وجود ندارد" text="هنوز آزمونی برای این کلاس منتشر نشده است." /> : <div className="sc-exam-list">{publishedExams.map(exam => <ExamCard key={exam.id} exam={exam} onStart={() => handleStartExam(exam)} />)}</div>}
        </section>
      )}

      {activeTab === 'results' && (
        <section className="sc-content-card">
          <div className="sc-section-head"><div><h2>نتایج من</h2><p>کارنامه آزمون‌های کلاسی شما</p></div><button onClick={loadMyResults}><FiRefreshCw /> بروزرسانی</button></div>
          {loadingResults ? <div className="sc-loading"><div className="sc-spinner" /><p>در حال بارگذاری نتایج...</p></div> : myResults.length === 0 ? <EmptyState icon={<FiBarChart2 />} title="هنوز نتیجه‌ای ثبت نشده" text="پس از شرکت در آزمون‌ها، نتایج اینجا نمایش داده می‌شود." /> : (
            <div className="sc-results-list">
              {myResults.map(result => <ResultRow key={result.id} result={result} onView={() => openAnalysis(result)} />)}
            </div>
          )}
        </section>
      )}

      {showJoinModal && <div className="sc-modal" onClick={() => setShowJoinModal(false)}><div className="sc-modal-card" onClick={e => e.stopPropagation()}><div className="sc-modal-head"><h3>پیوستن به کلاس</h3><button onClick={() => setShowJoinModal(false)}><FiX /></button></div><div className="sc-form"><label>کد کلاس<input value={classCode} onChange={e => setClassCode(e.target.value.toUpperCase())} maxLength={8} placeholder="مثال: A1B2C3D4" autoFocus /></label><p><FiAlertCircle /> کد کلاس را از معلم خود دریافت کنید.</p></div><div className="sc-modal-actions"><button onClick={() => setShowJoinModal(false)}>انصراف</button><button className="primary" onClick={handleJoinClass} disabled={loading}>{loading ? 'در حال پیوستن...' : 'پیوستن'}</button></div></div></div>}
      {showLeaveConfirm && <div className="sc-modal" onClick={() => setShowLeaveConfirm(null)}><div className="sc-modal-card sm" onClick={e => e.stopPropagation()}><div className="sc-modal-head"><h3>خروج از کلاس</h3><button onClick={() => setShowLeaveConfirm(null)}><FiX /></button></div><div className="sc-confirm"><FiLogOut /><p>آیا از خروج از این کلاس اطمینان دارید؟</p><span>پس از خروج، دسترسی شما به محتوای کلاس از بین می‌رود.</span></div><div className="sc-modal-actions"><button onClick={() => setShowLeaveConfirm(null)}>انصراف</button><button className="danger" onClick={confirmLeaveClass}>تأیید خروج</button></div></div></div>}
      {analysisView && (
        <div className="sc-modal" onClick={() => setAnalysisView(null)}>
          <div className="sc-answers" onClick={(e) => e.stopPropagation()} style={{ width: 'min(1100px, 100%)', maxHeight: '92vh', overflow: 'auto', padding: 12 }}>
            <div className="sc-modal-head"><h3>پاسخ‌نامه و تحلیل آزمون</h3><button onClick={() => setAnalysisView(null)}><FiX /></button></div>
            <ResultsView
              response={analysisView.response}
              userAnswers={analysisView.answers}
              onRestart={() => setAnalysisView(null)}
              timeSpent={analysisView.timeSpent}
              hideSave
              restartLabel="بستن"
              hideScore={analysisView.hideScore}
              hideKey={analysisView.hideKey}
              hideSolution={analysisView.hideSolution}
              negativeMark={analysisView.negativeMark}
            />
          </div>
        </div>
      )}

      <style>{styles}</style>
    </div>
  );
};

const EmptyState = ({ icon, title, text, action, actionText }: any) => <div className="sc-empty">{icon}<h3>{title}</h3><p>{text}</p>{action && <button onClick={action}>{actionText}</button>}</div>;

const ExamCard = ({ exam, onStart }: { exam: any; onStart: () => void }) => {
  const inProg = !!exam.in_progress;
  const canStart = !!exam.can_start;
  const done = exam.submission_status === 'completed' && !canStart && !inProg;
  const label = inProg ? 'ادامه آزمون' : canStart && exam.attempts_used > 0 ? 'تلاش دوباره' : canStart ? 'شروع آزمون' : done ? 'کارنامه' : 'غیرفعال';
  const status = inProg ? 'در حال انجام' : done ? 'انجام شده' : exam.window_message || (canStart ? 'در انتظار' : 'بسته');
  return <article className="sc-exam-card"><div className="sc-exam-icon"><FiFileText /></div><div className="sc-exam-main"><h3>{exam.title}</h3><p>{exam.description || 'بدون توضیحات'}</p><div><span><FiUser /> {exam.teacher_name}</span><span><FiBookOpen /> {fa(exam.exam_data?.questions?.length || 0)} سوال</span>{exam.attempts_allowed ? <span>تلاش {fa(exam.attempts_used || 0)} از {fa(exam.attempts_allowed)}</span> : null}</div></div><div className="sc-exam-status"><span className={done ? 'done' : 'pending'}>{status}</span><button onClick={onStart} disabled={!inProg && !canStart && !done}>{label}<FiArrowRight /></button></div></article>;
};

const ResultRow = ({ result, onView }: { result: ResultDetail; onView: () => void }) => {
  const hidden = result.score_percentage == null;
  const color = hidden ? '#64748b' : scoreColor(result.score_percentage);
  return <div className="sc-result-row"><div className="sc-result-score" style={{ '--c': color } as React.CSSProperties}>{hidden ? '—' : `${fa(result.score_percentage)}٪`}</div><div className="sc-result-main"><strong>{result.exam_title}</strong><span>{result.class_name} · تلاش {fa(result.attempt_no || 1)} · {new Date(result.submitted_at).toLocaleString('fa-IR')}</span></div><div className="sc-result-meta"><b>{hidden ? 'نمره بعداً' : `${fa(result.score)}/${fa(result.total_points)}`}</b><span style={{ color }}>{hidden ? 'منتظر اعلام' : scoreLabel(result.score_percentage)}</span></div><button onClick={onView}><FiEye /> پاسخ‌ها</button></div>;
};

const AnswersModal = ({ result, onClose, isCorrect, userAnswerText, correctAnswerText }: any) => (
  <div className="sc-modal" onClick={onClose}><div className="sc-answers" onClick={e => e.stopPropagation()}><div className="sc-modal-head"><h3>پاسخ‌های آزمون</h3><button onClick={onClose}><FiX /></button></div><div className="sc-answer-summary"><span>{result.exam_title}</span><b style={{ color: scoreColor(result.score_percentage) }}>{fa(result.score_percentage)}٪</b></div><div className="sc-answer-list">{result.exam_data?.questions?.map((q: any, i: number) => { const ok = isCorrect(q, result.answers); return <div className={`sc-answer ${ok ? 'ok' : 'bad'}`} key={i}><div className="sc-answer-head"><b>سوال {fa(i + 1)}</b><span>{ok ? 'صحیح' : 'غلط'}</span></div><RichContent text={q.prompt} figure={q.figure} /><div><small>پاسخ شما:</small><strong><RichContent text={String(userAnswerText(q, result.answers) || '')} /></strong></div>{!ok && <div><small>پاسخ صحیح:</small><strong><RichContent text={String(correctAnswerText(q) || '')} /></strong></div>}</div>; })}</div></div></div>
);

const styles = `
.student-classes-pro{max-width:1180px;margin:0 auto;padding:8px 0 24px;direction:rtl;color:#0f172a}
.sc-hero{background:#fff;border:1px solid #e2e8f0;border-radius:14px;color:#0f172a;padding:18px 20px;margin-bottom:14px}
.sc-hero-bg{display:none}
.sc-hero-content{display:flex;align-items:center;justify-content:space-between;gap:14px;flex-wrap:wrap}
.sc-kicker{display:inline-flex;align-items:center;gap:6px;background:#eff6ff;color:#1e40af;border:1px solid #dbeafe;padding:4px 10px;border-radius:999px;font-size:.75rem;font-weight:700}
.sc-hero h1{margin:8px 0 4px;font-size:1.35rem}
.sc-hero p{margin:0;color:#64748b;line-height:1.7;font-size:.88rem}
.sc-join-main{border:0;background:#1e40af;color:#fff;border-radius:12px;padding:10px 16px;display:flex;align-items:center;gap:8px;font-family:inherit;font-weight:700;cursor:pointer}
.sc-stats-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
.sc-stat{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:6px}
.sc-stat div{width:36px;height:36px;border-radius:10px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center}
.sc-stat strong{font-size:1.1rem}
.sc-stat span{color:#64748b;font-size:.75rem}
.sc-tabs{display:flex;gap:4px;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:4px;margin-bottom:14px}
.sc-tabs button{flex:1;border:0;background:transparent;border-radius:9px;padding:10px 8px;font-family:inherit;font-weight:700;color:#64748b;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;font-size:.85rem}
.sc-tabs button.active{background:#1e40af;color:#fff}
.sc-content-card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:16px}
.sc-toolbar,.sc-section-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:14px;flex-wrap:wrap}
.sc-section-head h2{margin:0;font-size:1.05rem;color:#17233b}
.sc-section-head p{margin:3px 0 0;color:#68758c;font-size:.8rem}
.sc-search{display:flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;color:#64748b;flex:1;min-width:160px}
.sc-search input{border:0;outline:0;background:transparent;width:100%;font-family:inherit}
.sc-toolbar button,.sc-section-head button{border:0;background:#eff6ff;color:#1e40af;border-radius:10px;padding:9px 12px;font-family:inherit;font-weight:700;display:flex;align-items:center;gap:6px;cursor:pointer}
.sc-class-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:12px}
.sc-class-card{border:1px solid #e2e8f0;border-radius:14px;padding:14px;background:#fff;cursor:pointer}
.sc-class-card.selected{border-color:#1e40af;background:#eff6ff}
.sc-class-top{display:flex;justify-content:space-between}
.sc-class-icon{width:42px;height:42px;border-radius:10px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center}
.sc-class-top button{border:0;background:#f8fafc;border-radius:10px;width:36px;height:36px;color:#64748b}
.sc-class-card h3{margin:12px 0 6px;font-size:1rem}
.sc-class-card p{color:#64748b;font-size:.82rem;line-height:1.7;min-height:0}
.sc-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}
.sc-tags span{background:#f1f5f9;color:#475569;border-radius:999px;padding:4px 10px;font-size:.72rem}
.sc-class-meta{display:flex;justify-content:space-between;gap:8px;flex-wrap:wrap;color:#64748b;font-size:.75rem;margin:12px 0}
.sc-class-meta span{display:flex;align-items:center;gap:5px}
.sc-card-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;border-top:1px solid #f1f5f9;padding-top:12px}
.sc-card-actions button{border:0;border-radius:10px;padding:9px;font-family:inherit;font-weight:700;display:flex;align-items:center;justify-content:center;gap:6px}
.sc-card-actions button:first-child{background:#eff6ff;color:#1e40af}
.sc-card-actions .danger{background:#fef2f2;color:#b91c1c}
.sc-exam-list,.sc-results-list{display:flex;flex-direction:column;gap:10px}
.sc-exam-card,.sc-result-row{background:#f8fafc;border:1px solid #eef2f7;border-radius:12px;padding:12px;display:flex;align-items:center;gap:12px}
.sc-exam-icon{width:44px;height:44px;border-radius:10px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.sc-exam-main{flex:1;min-width:0}
.sc-exam-main h3{margin:0 0 4px;font-size:.95rem}
.sc-exam-main p{margin:0;color:#64748b;font-size:.8rem}
.sc-exam-status{display:flex;flex-direction:column;gap:8px;align-items:flex-end}
.sc-exam-status span{border-radius:999px;padding:4px 10px;font-size:.72rem;font-weight:700}
.sc-exam-status .done{background:#ecfdf5;color:#047857}
.sc-exam-status .pending{background:#fffbeb;color:#b45309}
.sc-exam-status button{border:0;background:#1e40af;color:#fff;border-radius:10px;padding:8px 12px;font-family:inherit;font-weight:700;display:flex;gap:6px;align-items:center}
.sc-result-score{width:56px;height:56px;border-radius:14px;background:color-mix(in srgb,var(--c,#1e40af) 13%,#fff);color:var(--c,#1e40af);display:flex;align-items:center;justify-content:center;font-weight:850;font-size:.95rem;flex-shrink:0}
.sc-result-main{flex:1;min-width:0}
.sc-result-main strong{display:block;color:#17233b;font-size:.92rem;margin-bottom:4px;overflow-wrap:anywhere}
.sc-result-main span{display:block;color:#68758c;font-size:.76rem;line-height:1.6}
.sc-result-meta{display:flex;flex-direction:column;align-items:flex-end;gap:3px;white-space:nowrap;font-size:.78rem;flex-shrink:0}
.sc-result-meta b{color:#17233b;font-size:.92rem}
.sc-exam-main > div{display:flex;flex-wrap:wrap;gap:6px 14px;margin-top:8px;color:#68758c;font-size:.76rem}
.sc-exam-main > div > span{display:inline-flex;align-items:center;gap:5px}
.sc-exam-main h3{color:#17233b}
.sc-result-row button{border:0;background:#eff6ff;color:#1e40af;border-radius:10px;padding:8px 12px;font-family:inherit;font-weight:700}
.sc-empty{text-align:center;padding:40px 12px;color:#94a3b8}
.sc-empty h3{color:#334155}
.sc-empty button{border:0;background:#1e40af;color:#fff;border-radius:10px;padding:10px 18px;font-family:inherit;font-weight:700}
.sc-modal{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:1000;display:flex;align-items:center;justify-content:center;padding:12px}
.sc-modal-card,.sc-answers{background:#fff;border-radius:16px;width:min(440px,100%);overflow:auto;max-height:92vh}
.sc-answers{width:min(820px,100%)}
.sc-modal-head{display:flex;align-items:center;justify-content:space-between;padding:14px 16px;border-bottom:1px solid #e2e8f0}
.sc-form{padding:16px}
.sc-form label{display:flex;flex-direction:column;gap:6px;font-weight:700}
.sc-form input{border:1px solid #e2e8f0;background:#f8fafc;border-radius:10px;padding:11px;font-family:inherit}
.sc-form p{display:flex;gap:8px;align-items:center;background:#fffbeb;border:1px solid #fde68a;color:#92400e;border-radius:10px;padding:10px;font-size:.78rem}
.sc-modal-actions{display:flex;gap:8px;padding:14px 16px;border-top:1px solid #e2e8f0}
.sc-modal-actions button{flex:1;border:0;border-radius:10px;padding:11px;font-family:inherit;font-weight:700}
.sc-modal-actions .primary{background:#1e40af;color:#fff}
.sc-modal-actions .danger{background:#dc2626;color:#fff}
.sc-confirm{text-align:center;padding:20px;color:#64748b}
.sc-toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:1100;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px;display:flex;align-items:center;gap:10px}
.sc-toast.success{border-color:#a7f3d0;color:#047857}
.sc-toast.error{border-color:#fecaca;color:#b91c1c}
.sc-loading{text-align:center;padding:40px}
.sc-spinner{width:36px;height:36px;border:3px solid #e2e8f0;border-top-color:#1e40af;border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 12px}
@keyframes spin{to{transform:rotate(360deg)}}
@media(max-width:900px){.sc-stats-grid{grid-template-columns:repeat(2,1fr)}.sc-hero-content,.sc-toolbar,.sc-section-head{flex-direction:column;align-items:stretch}.sc-join-main,.sc-toolbar button,.sc-section-head button{justify-content:center}}
@media(max-width:640px){
  .sc-tabs{display:flex}
  .sc-tabs button{font-size:.75rem;padding:8px 4px}
  .sc-class-grid{grid-template-columns:1fr}
  .sc-exam-card,.sc-result-row{flex-direction:column;align-items:stretch}
  .sc-exam-status,.sc-result-row button,.sc-exam-status button{width:100%;align-items:stretch;justify-content:center}
  .sc-modal-actions{flex-direction:column}
  .sc-toast{left:10px;right:10px;transform:none}
}
`;

export default StudentClasses;
