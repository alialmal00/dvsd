import React, { useEffect, useMemo, useRef, useState } from 'react';
import type { GeminiResponse, UserAnswers } from '../types';
import type { ExamPaperMeta } from '../services/examPaper';
import PaperDownloadMenu from './PaperDownloadMenu';
import { examStorageService } from '../services/examStorageService';
import { buildExamDiagnostic, type ExamTelemetry, type HistoryExamLite } from '../utils/examDiagnostics';
import { classifyLanguageExam, localOpenGrade, isChoiceCorrect, type OpenGrade } from '../utils/answerGrade';
import api from '../services/api';
import {
  AlertCircle, BookOpen, CheckCircle, Clock, RefreshCw, Save,
} from 'lucide-react';
import '../styles/results.css';
import RichContent from './RichContent';

interface Props {
  response: GeminiResponse;
  userAnswers: UserAnswers;
  userName?: string;
  onRestart: () => void;
  timeSpent?: number;
  examDuration?: number;
  savedExamId?: number | null;
  hideSave?: boolean;
  restartLabel?: string;
  historyKind?: 'taken' | 'created' | null;
  paperMeta?: ExamPaperMeta;
  telemetry?: ExamTelemetry | null;
  examTakenAt?: string | number | null;
  examSource?: string | null;
  scorePendingTeacher?: boolean;
  initialOpenGrades?: Record<string, OpenGrade>;
  hideScore?: boolean;
  hideKey?: boolean;
  hideSolution?: boolean;
  canExportPDF?: boolean;
  /** نمره‌ای که برای هر پاسخ نادرست چهارگزینه‌ای کم می‌شود (همان مقدار تنظیم‌شدهٔ آزمون کلاسی). */
  negativeMark?: number;
}

type Tab = 'summary' | 'answers' | 'analysis';
type Filter = 'all' | 'ok' | 'bad';

const ResultsView: React.FC<Props> = ({
  response, userAnswers, userName, onRestart, timeSpent = 0, examDuration = 30,
  savedExamId = null, hideSave = false, restartLabel, historyKind = null, paperMeta, telemetry = null,
  examTakenAt = null, examSource = null, scorePendingTeacher = false, initialOpenGrades,
  hideScore = false, hideKey = false, hideSolution = false, canExportPDF = true, negativeMark = 0,
}) => {
  const penaltyActive = Number(negativeMark) > 0;
  const { exam } = response;
  const [activeTab, setActiveTab] = useState<Tab>('summary');
  const [answerFilter, setAnswerFilter] = useState<Filter>('all');
  const [openWhy, setOpenWhy] = useState<Record<string, boolean>>({});
  const [savedId, setSavedId] = useState<number | null>(savedExamId);
  const [resultsPersisted, setResultsPersisted] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [downloadingQuestions, setDownloadingQuestions] = useState(false);
  const [downloadingAnswers, setDownloadingAnswers] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [historyExams, setHistoryExams] = useState<HistoryExamLite[]>([]);
  const historyStarted = useRef(false);
  const [openGradeMap, setOpenGradeMap] = useState<Record<string, OpenGrade>>(initialOpenGrades || {});
  const openGradeStarted = useRef(false);
  const [openGradeDone, setOpenGradeDone] = useState(false);

  const results = useMemo(() => {
    let score = 0;
    let totalPoints = 0;
    let correctAnswersCount = 0;
    let unansweredCount = 0;
    const weak = new Map<string, number>();
    const strong = new Map<string, number>();
    const penalty = Math.max(0, Math.min(10, Number(negativeMark) || 0));

    const langBlob = [exam.title, paperMeta?.subject, paperMeta?.grade, ...(exam.questions || []).flatMap((q) => q.concept_tags || [])].join(' ');
    const { languageExam } = classifyLanguageExam(langBlob);
    const questionAnalysis = exam.questions.map((q, index) => {
      totalPoints += q.points || 1;
      const userAnswer = userAnswers[q.q_id];
      const answered = userAnswer !== undefined && userAnswer !== null && String(userAnswer).trim() !== '';
      let isCorrect = false;
      let userAnswerText = 'بدون پاسخ';
      let correctAnswerText = '';
      let openGrade: OpenGrade | null = null;

      if (q.type === 'mcq' || q.type === 'tf') {
        const correctOpt = q.options?.find((o) => o.is_correct);
        const selectedOpt = q.options?.find((o) => String(o.id) === String(userAnswer) || (userAnswer === true && o.id === 'true') || (userAnswer === false && o.id === 'false'));
        correctAnswerText = correctOpt?.text || '';
        userAnswerText = selectedOpt?.text || (answered ? String(userAnswer) : 'بدون پاسخ');
        isCorrect = isChoiceCorrect(q, userAnswer);
      } else {
        correctAnswerText = q.correct_answer || '';
        userAnswerText = answered ? String(userAnswer) : 'بدون پاسخ';
        openGrade = openGradeMap[q.q_id] || localOpenGrade(userAnswer, q.correct_answer, languageExam);
        isCorrect = answered && openGrade.correct;
      }

      if (!answered) unansweredCount += 1;
      if (isCorrect) {
        score += q.points || 1;
        correctAnswersCount += 1;
      } else if (answered && penalty > 0 && q.type === 'mcq') {
        score -= penalty;
      }
      q.concept_tags?.forEach((tag) => {
        if (isCorrect) strong.set(tag, (strong.get(tag) || 0) + 1);
        else if (answered) weak.set(tag, (weak.get(tag) || 0) + 1);
      });

      return { ...q, index: index + 1, isCorrect, answered, userAnswerText, correctAnswerText, openGrade };
    });

    score = Math.round(Math.max(0, score) * 100) / 100;
    const wrongAnswersCount = questionAnalysis.filter((q) => q.answered && !q.isCorrect).length;
    const scorePercentage = totalPoints ? Math.round((score / totalPoints) * 100) : 0;
    const performance = getPerformance(scorePercentage);
    const weakTopics = [...weak.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([topic, count]) => ({ topic, count }));
    const strongTopics = [...strong.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([topic, count]) => ({ topic, count }));
    const recommendations = buildRecommendations(scorePercentage, weakTopics, questionAnalysis);
    const byType = summarizeByType(questionAnalysis);
    const studyPlan = buildStudyPlan(scorePercentage, weakTopics, questionAnalysis, timeSpent, examDuration);

    return {
      score, totalPoints, correctAnswersCount, wrongAnswersCount, unansweredCount,
      scorePercentage, questionAnalysis, performance, weakTopics, strongTopics,
      recommendations, byType, studyPlan,
    };
  }, [exam, userAnswers, timeSpent, examDuration, openGradeMap, paperMeta, negativeMark]);

  const diagnostic = useMemo(() => buildExamDiagnostic({
    questions: results.questionAnalysis,
    score: results.score,
    totalPoints: results.totalPoints,
    percent: results.scorePercentage,
    timeSpent,
    examDuration,
    telemetry,
    history: historyExams,
    currentExamId: savedId,
    currentExamSource: examSource,
    currentExamAt: examTakenAt,
  }), [results, timeSpent, examDuration, telemetry, historyExams, savedId, examSource, examTakenAt]);

  useEffect(() => {
    if (historyKind === 'created' || scorePendingTeacher) {
      setOpenGradeDone(true);
      return;
    }
    if (openGradeStarted.current) return;
    const items = results.questionAnalysis
      .filter((q) => (q.type === 'fitb' || q.type === 'short') && q.answered && q.openGrade?.method === 'none')
      .map((q) => ({ id: q.q_id, prompt: q.prompt, expected: q.correct_answer, answer: userAnswers[q.q_id] }));
    if (!items.length) {
      setOpenGradeDone(true);
      return;
    }
    openGradeStarted.current = true;
    api.post('/generation/grade-open', {
      items,
      title: exam.title,
      subject: paperMeta?.subject,
      book: paperMeta?.subject,
      grade: paperMeta?.grade,
      tags: [exam.title, paperMeta?.subject, paperMeta?.grade, ...(exam.questions || []).flatMap((q) => q.concept_tags || [])],
    }, { timeout: 25000 }).then((res) => {
      const grades = res.data?.data?.grades || [];
      if (!grades.length) return;
      setOpenGradeMap((prev) => {
        const next = { ...prev };
        grades.forEach((g: any) => {
          if (!g?.id) return;
          next[g.id] = { correct: !!g.correct, spelling: !!g.spelling, note: g.note || '', method: g.method || 'ai' };
        });
        return next;
      });
    }).catch(() => {}).finally(() => setOpenGradeDone(true));
  }, [results.questionAnalysis, historyKind, exam.title, paperMeta, userAnswers, exam.questions, scorePendingTeacher]);

  useEffect(() => {
    if (historyKind === 'created') return;
    if (historyStarted.current) return;
    historyStarted.current = true;
    examStorageService.getProgress().then((res) => {
      if (res.success && res.exams) {
        setHistoryExams(res.exams.filter((e: any) => {
          const pct = Number(e.score_percentage);
          if (!Number.isFinite(pct) || pct < 0 || pct > 100) return false;
          if (String(e.status || '') === 'in_progress') return false;
          return true;
        }));
      }
    }).catch(() => {});
  }, [historyKind]);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage(null), 3500);
  };

  const persistResults = async (silent = false) => {
    if (hideSave || isSaving) return;
    setIsSaving(true);
    const payload = {
      score: results.score,
      totalPoints: results.totalPoints,
      scorePercentage: results.scorePercentage,
      correctAnswersCount: results.correctAnswersCount,
      wrongAnswersCount: results.wrongAnswersCount,
      totalQuestions: exam.questions.length,
      examTitle: exam.title || 'آزمون',
      timeSpent,
    };
    try {
      if (savedId) {
        const res = await examStorageService.completeExam(savedId, userAnswers, timeSpent, payload);
        if (res.success) {
          setResultsPersisted(true);
          if (!silent) showMessage('success', 'نتیجه آزمون ثبت شد');
        } else if (!silent) showMessage('error', res.message || 'ثبت نتیجه انجام نشد');
      } else {
        const saved = await examStorageService.saveExam(exam, userAnswers, {
          exam_type: exam.type || 'ترکیبی', difficulty: exam.difficulty || 'متوسط', num_questions: exam.questions.length,
          user_name: userName || 'کاربر', source_text: '', exam_duration: examDuration,
        }, payload);
        if (saved.success) {
          setSavedId(saved.examId || null);
          setResultsPersisted(true);
          if (!silent) showMessage('success', 'نتیجه آزمون ذخیره شد');
        } else if (!silent) showMessage('error', saved.message || 'ذخیره آزمون انجام نشد');
      }
    } catch (e: any) {
      if (!silent) showMessage('error', e.response?.data?.message || 'خطا در ذخیره نتیجه آزمون');
    } finally { setIsSaving(false); }
  };

  const autoSaveStarted = useRef(false);
  useEffect(() => {
    if (hideSave || autoSaveStarted.current || !openGradeDone) return;
    autoSaveStarted.current = true;
    persistResults(true);
  }, [hideSave, savedId, openGradeDone, results.scorePercentage]);

  const paperInfo = (): ExamPaperMeta => ({
    title: exam.title || 'آزمون',
    studentName: paperMeta?.studentName || userName || '',
    designer: paperMeta?.designer || userName || '',
    subject: paperMeta?.subject || exam.title || '',
    grade: paperMeta?.grade || '',
    className: paperMeta?.className || '',
    school: paperMeta?.school || '',
    durationMin: paperMeta?.durationMin ?? examDuration,
    date: paperMeta?.date || '',
  });

  const handleDownloadQuestions = async (format: 'pdf' | 'doc') => {
    setDownloadingQuestions(true);
    try {
      const { downloadExamPaper } = await import('../services/examPaper');
      await downloadExamPaper('questions', exam.questions, paperInfo(), format);
      showMessage('success', format === 'doc' ? 'فایل Word سؤال‌ها آماده شد' : 'فایل PDF سؤال‌ها آماده شد');
    } catch (_) { showMessage('error', 'دانلود سؤال‌ها انجام نشد'); }
    finally { setDownloadingQuestions(false); }
  };

  const handleDownloadAnswers = async (format: 'pdf' | 'doc') => {
    setDownloadingAnswers(true);
    try {
      const { downloadExamPaper } = await import('../services/examPaper');
      await downloadExamPaper('answers', exam.questions, paperInfo(), format);
      showMessage('success', format === 'doc' ? 'فایل Word پاسخ‌نامه آماده شد' : 'فایل PDF پاسخ‌نامه آماده شد');
    } catch (_) { showMessage('error', 'دانلود پاسخ‌نامه انجام نشد'); }
    finally { setDownloadingAnswers(false); }
  };

  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return mins > 0
      ? `${mins.toLocaleString('fa-IR')} دقیقه و ${secs.toLocaleString('fa-IR')} ثانیه`
      : `${secs.toLocaleString('fa-IR')} ثانیه`;
  };

  const fa = (n: number) => n.toLocaleString('fa-IR');
  const filteredAnswers = results.questionAnalysis.filter((q) => {
    if (answerFilter === 'ok') return q.isCorrect;
    if (answerFilter === 'bad') return q.answered && !q.isCorrect;
    return true;
  });
  const whyOpen = (q: any) => (openWhy[q.q_id] === undefined ? !q.isCorrect : openWhy[q.q_id]);
  const created = historyKind === 'created';
  const confLabel = diagnostic.confidence === 'high' ? 'اطمینان بالا' : diagnostic.confidence === 'medium' ? 'اطمینان متوسط' : 'اطمینان محدود';
  const shownInsights = diagnostic.insights.slice(0, 5);
  const shownStrengths = diagnostic.strengths;
  const shownFocus = diagnostic.focus;
  const shownHeadline = diagnostic.headline;

  return (
    <div className="rs-page" dir="rtl">
      {message && (
        <div className={`rs-toast ${message.type}`}>
          {message.type === 'success' ? <CheckCircle size={18} /> : <AlertCircle size={18} />}
          <span>{message.text}</span>
        </div>
      )}

      <header className="rs-head">
        <span className="rs-kicker">{created ? 'آزمون ساخته‌شده' : 'کارنامه آزمون'}</span>
        <h1>{exam.title || (created ? 'آزمون ساخته‌شده' : 'نتیجه آزمون')}</h1>
        <p>{hideScore ? 'پاسخ شما ثبت شد. نمره طبق تنظیم معلم بعداً اعلام می‌شود.' : results.performance.message}</p>
        {scorePendingTeacher ? <p className="rs-spell">این نمره اولیه است و پس از بررسی پاسخ‌های تشریحی توسط معلم نهایی می‌شود.</p> : null}
      </header>

      <section className="rs-board">
        <div className="rs-score">
          <strong className="rs-score-num">{hideScore ? '—' : fa(results.score)}</strong>
          <span className="rs-score-den">{hideScore ? 'نمره هنوز اعلام نشده' : `از ${fa(results.totalPoints)} نمره`}</span>
          {!hideScore && penaltyActive ? (
            <span className="rs-score-den">نمره منفی: هر پاسخ نادرست {Number(negativeMark).toLocaleString('fa-IR', { maximumFractionDigits: 2 })} نمره</span>
          ) : null}
        </div>
        <div className="rs-board-main">
          <div className="rs-board-row">
            <span className={`rs-pill ${results.performance.tone}`}>{results.performance.title}</span>
            <strong>{fa(results.scorePercentage)}٪</strong>
          </div>
          <div className="rs-track" aria-hidden="true">
            <i style={{ width: `${results.scorePercentage}%` }} />
          </div>
          <div className="rs-board-meta">
            <span><BookOpen size={14} /> {exam.questions.length.toLocaleString('fa-IR')} سؤال</span>
            <span><Clock size={14} /> {formatTime(timeSpent)}</span>
            {examDuration ? <span>مدت آزمون {fa(examDuration)} دقیقه</span> : null}
          </div>
        </div>
      </section>

      <section className="rs-kpis">
        <div className="rs-kpi ok">
          <span className="rs-kpi-label">پاسخ صحیح</span>
          <strong>{fa(results.correctAnswersCount)}</strong>
        </div>
        <div className="rs-kpi bad">
          <span className="rs-kpi-label">نادرست</span>
          <strong>{fa(results.wrongAnswersCount)}</strong>
        </div>
        <div className="rs-kpi">
          <span className="rs-kpi-label">بدون پاسخ</span>
          <strong>{fa(results.unansweredCount)}</strong>
        </div>
        <div className="rs-kpi">
          <span className="rs-kpi-label">تعداد سؤال</span>
          <strong>{fa(exam.questions.length)}</strong>
        </div>
      </section>

      <div className="rs-toolbar">
        <div className="rs-tabs" role="tablist">
          <button type="button" className={`rs-tab${activeTab === 'summary' ? ' active' : ''}`} onClick={() => setActiveTab('summary')}>خلاصه</button>
          <button type="button" className={`rs-tab${activeTab === 'answers' ? ' active' : ''}`} onClick={() => setActiveTab('answers')}>مرور پاسخ‌ها</button>
          <button type="button" className={`rs-tab${activeTab === 'analysis' ? ' active' : ''}`} onClick={() => setActiveTab('analysis')}>تحلیل</button>
        </div>
        <div className="rs-actions">
          {!hideSave && (
            <button type="button" className="rs-btn" onClick={() => persistResults(false)} disabled={isSaving || resultsPersisted}>
              {isSaving ? <RefreshCw className="spin" size={16} /> : <Save size={16} />}
              {resultsPersisted ? 'ذخیره شده' : 'ذخیره نتیجه'}
            </button>
          )}
          <PaperDownloadMenu label="دانلود سؤال‌ها" busy={downloadingQuestions} canPdf={canExportPDF} onPdf={() => handleDownloadQuestions('pdf')} onDoc={() => handleDownloadQuestions('doc')} />
          <PaperDownloadMenu label="دانلود پاسخ‌نامه" busy={downloadingAnswers} canPdf={canExportPDF} onPdf={() => handleDownloadAnswers('pdf')} onDoc={() => handleDownloadAnswers('doc')} />
          <button type="button" className="rs-btn primary" onClick={onRestart}>
            <RefreshCw size={16} /> {restartLabel || 'آزمون جدید'}
          </button>
        </div>
      </div>

      {activeTab === 'summary' && (
        <section className="rs-grid">
          <article className="rs-card">
            <h2>نقاط قوت</h2>
            {results.strongTopics.length ? (
              <ul className="rs-list">{results.strongTopics.map((x) => <li key={x.topic}><span>{x.topic}</span><strong>{fa(x.count)}</strong></li>)}</ul>
            ) : <p className="rs-empty">هنوز نقطه قوت مشخصی دیده نشد.</p>}
          </article>
          <article className="rs-card">
            <h2>نیاز به تمرین</h2>
            {results.weakTopics.length ? (
              <ul className="rs-list">{results.weakTopics.map((x) => <li key={x.topic}><span>{x.topic}</span><strong>{fa(x.count)}</strong></li>)}</ul>
            ) : <p className="rs-empty">مبحث ضعیفی شناسایی نشد.</p>}
          </article>
          <article className="rs-card wide">
            <h2>عملکرد بر اساس نوع سؤال</h2>
            {results.byType.length ? (
              <div className="rs-bars">
                {results.byType.map((t) => {
                  const pct = t.total ? Math.round((t.correct / t.total) * 100) : 0;
                  return (
                    <div className="rs-bar-row" key={t.type}>
                      <span className="rs-bar-lab">{t.label}</span>
                      <div className="rs-bar-track"><i className="rs-bar-fill" style={{ width: `${pct}%` }} /></div>
                      <span className="rs-bar-val">{fa(t.correct)}/{fa(t.total)}</span>
                    </div>
                  );
                })}
              </div>
            ) : <p className="rs-empty">نوع سؤال جداگانه‌ای ثبت نشده است.</p>}
          </article>
          <article className="rs-card wide">
            <h2>گام بعدی</h2>
            <ul className="rs-list steps">{results.studyPlan.slice(0, 3).map((r: string, i: number) => <li key={i}>{r}</li>)}</ul>
          </article>
        </section>
      )}

      {activeTab === 'answers' && (
        <section>
          <div className="rs-filters">
            <button type="button" className={`rs-filter${answerFilter === 'all' ? ' on' : ''}`} onClick={() => setAnswerFilter('all')}>همه ({fa(results.questionAnalysis.length)})</button>
            <button type="button" className={`rs-filter${answerFilter === 'ok' ? ' on' : ''}`} onClick={() => setAnswerFilter('ok')}>صحیح ({fa(results.correctAnswersCount)})</button>
            <button type="button" className={`rs-filter${answerFilter === 'bad' ? ' on' : ''}`} onClick={() => setAnswerFilter('bad')}>نادرست ({fa(results.wrongAnswersCount)})</button>
          </div>
          <div className="rs-answers">
            {filteredAnswers.map((q) => {
              const open = whyOpen(q);
              const hasWhy = !!(q.explanation || q.solution_steps || (!q.isCorrect && q.common_mistake));
              return (
                <article key={q.q_id} className={`rs-q ${q.isCorrect ? 'ok' : 'bad'}`}>
                  <div className="rs-q-head">
                    <strong>سؤال {fa(q.index)}</strong>
                    <span className={`rs-pill ${hideKey ? 'good' : (q.isCorrect ? 'excellent' : 'poor')}`}>{hideKey ? (q.answered ? 'ثبت شد' : 'بدون پاسخ') : (q.isCorrect ? 'صحیح' : (q.answered ? 'نادرست' : 'بدون پاسخ'))}</span>
                  </div>
                  <div className="rs-q-prompt"><RichContent text={q.prompt} figure={(q as any).figure} /></div>
                  <div className={`rs-compare ${hideKey ? '' : (q.isCorrect ? 'user-ok' : 'user-bad')}`}>
                    <div><small>پاسخ شما</small><RichContent text={q.userAnswerText} /></div>
                    {!hideKey ? <div><small>پاسخ صحیح</small><RichContent text={q.correctAnswerText || '—'} /></div> : null}
                  </div>
                  {q.openGrade?.spelling ? (
                    <p className="rs-spell">{q.openGrade.note || 'غلط املایی یا نوشتاری در پاسخ دیده شد.'}</p>
                  ) : null}
                  {q.concept_tags?.length > 0 && (
                    <div className="rs-tags">{q.concept_tags.map((t, i) => <span key={i}>{t}</span>)}</div>
                  )}
                  {hasWhy && !hideSolution && (
                    <>
                      <button
                        type="button"
                        className="rs-why-toggle"
                        onClick={() => setOpenWhy((s) => ({ ...s, [q.q_id]: !open }))}
                      >
                        {open ? 'بستن توضیح' : 'توضیح و روش حل'}
                      </button>
                      {open && (
                        <div className="rs-why">
                          {q.explanation ? <p><small>چرا این پاسخ درست است</small><RichContent text={q.explanation} /></p> : null}
                          {q.solution_steps ? <p><small>روش حل</small><RichContent text={q.solution_steps} /></p> : null}
                          {!q.isCorrect && q.common_mistake ? <p><small>اشتباه رایج</small><RichContent text={q.common_mistake} /></p> : null}
                        </div>
                      )}
                    </>
                  )}
                </article>
              );
            })}
            {!filteredAnswers.length && <article className="rs-card"><p className="rs-empty">موردی در این فیلتر نیست.</p></article>}
          </div>
        </section>
      )}

      {activeTab === 'analysis' && (
        <section className="rs-dx">
          <article className="rs-card wide rs-dx-verdict">
            <div className="rs-dx-top">
              <span className="rs-dx-kicker">۱</span>
              <span className={`rs-dx-conf ${diagnostic.confidence}`}>{confLabel}</span>
            </div>
            <h2 className="rs-dx-headline">{shownHeadline}</h2>
            <p className="rs-dx-brief">{diagnostic.brief}</p>
            {diagnostic.counterfactual ? (
              <p className="rs-dx-cf">{diagnostic.counterfactual.label}، نمره‌تان حدود {fa(diagnostic.counterfactual.ifFixed)} از {fa(diagnostic.counterfactual.total)} می‌شد.</p>
            ) : null}
          </article>

          <div className="rs-dx-kpis">
            <div><small>درصد نمره این آزمون</small><b>{fa(diagnostic.snapshot.percent)}٪</b></div>
            <div><small>پاسخ درست</small><b>{fa(diagnostic.snapshot.correct)}</b></div>
            <div><small>پاسخ غلط</small><b>{fa(diagnostic.snapshot.wrong)}</b></div>
            <div><small>بدون پاسخ</small><b>{fa(diagnostic.snapshot.blank)}</b></div>
          </div>

          {shownInsights.length > 0 && (
            <article className="rs-card wide">
              <span className="rs-dx-kicker">۲</span>
              <h2>الگوی پنهان این آزمون</h2>
              <ol className="rs-dx-insights">
                {shownInsights.map((ins: any, i: number) => (
                  <li className="rs-dx-insight" key={ins.id || i}>
                    <em>{fa(i + 1)}</em>
                    <div>
                      <strong>{typeof ins === 'string' ? ins : ins.text}</strong>
                      {ins.evidence ? <span>{ins.evidence}</span> : null}
                    </div>
                  </li>
                ))}
              </ol>
            </article>
          )}

          <div className="rs-dx-split">
            <article className="rs-card">
              <span className="rs-dx-kicker">۳</span>
              <h2>مبحث‌هایی که در آن‌ها قوی بودید</h2>
              {shownStrengths.length
                ? <ul className="rs-list">{shownStrengths.map((s: string, i: number) => <li key={i}>{s}</li>)}</ul>
                : <p className="rs-empty">قوت پایدار با شواهد کافی دیده نشد.</p>}
            </article>
            <article className="rs-card">
              <span className="rs-dx-kicker">۴</span>
              <h2>جایی که باید اول درست شود</h2>
              {shownFocus ? (
                <div className="rs-dx-focus">
                  <strong>{shownFocus.topic}</strong>
                  <p>{shownFocus.why}</p>
                  <p>{shownFocus.doNext}</p>
                </div>
              ) : <p className="rs-empty">تمرکز مشخصی لازم نیست.</p>}
            </article>
          </div>

          <div className="rs-dx-split">
            <article className="rs-card">
              <span className="rs-dx-kicker">۵</span>
              <h2>نتیجه به تفکیک سطح سؤال</h2>
              {!diagnostic.snapshot.bands.length ? (
                <p className="rs-empty">سطح سختی برای سؤال‌ها ثبت نشده است.</p>
              ) : (
              <div className="rs-bars">
                {diagnostic.snapshot.bands.map((b) => {
                  const pct = b.total ? Math.round((b.ok / b.total) * 100) : 0;
                  return (
                    <div className="rs-bar-row" key={b.label}>
                      <span className="rs-bar-lab">{b.label}</span>
                      <div className="rs-bar-track"><i className="rs-bar-fill" style={{ width: `${pct}%` }} /></div>
                      <span className="rs-bar-val">{fa(b.ok)}/{fa(b.total)}</span>
                    </div>
                  );
                })}
              </div>
              )}
            </article>
            <article className="rs-card">
              <span className="rs-dx-kicker">۶</span>
              <h2>نتیجه به تفکیک نوع سؤال</h2>
              {diagnostic.snapshot.types.length ? (
                <div className="rs-bars">
                  {diagnostic.snapshot.types.map((t) => {
                    const pct = t.total ? Math.round((t.ok / t.total) * 100) : 0;
                    return (
                      <div className="rs-bar-row" key={t.label}>
                        <span className="rs-bar-lab">{t.label}</span>
                        <div className="rs-bar-track"><i className="rs-bar-fill" style={{ width: `${pct}%` }} /></div>
                        <span className="rs-bar-val">{fa(t.ok)}/{fa(t.total)}</span>
                      </div>
                    );
                  })}
                </div>
              ) : <p className="rs-empty">نوع جداگانه‌ای ثبت نشده.</p>}
            </article>
          </div>

          <article className="rs-card wide">
            <span className="rs-dx-kicker">۷</span>
            <h2>{diagnostic.history.mode === 'older' ? 'مقایسه با وضعیت فعلی شما' : 'مقایسه با آزمون‌های قبلی شما'}</h2>
            <div className="rs-dx-histgrid">
              <div><small>درصد این آزمون</small><b>{fa(diagnostic.snapshot.percent)}٪</b></div>
              <div><small>{diagnostic.history.oneLabel}</small><b>{diagnostic.history.prevOne != null ? `${fa(Math.round(diagnostic.history.prevOne))}٪` : '—'}</b></div>
              <div><small>{diagnostic.history.avgLabel}</small><b>{diagnostic.history.prevAvg != null ? `${fa(diagnostic.history.prevAvg)}٪` : '—'}</b></div>
            </div>
            {diagnostic.history.note ? <p className="rs-dx-hist">{diagnostic.history.note}</p> : null}
          </article>

          {diagnostic.lever && (
            <article className="rs-card wide rs-dx-lever">
              <span className="rs-dx-kicker">۸</span>
              <h2>یک کار با بیشترین اثر روی نمره</h2>
              <p>{diagnostic.lever.action}</p>
              <span>در همین برگه از این بخش {fa(diagnostic.lever.deltaPoints)} نمره از دست رفته است</span>
            </article>
          )}
        </section>
      )}
    </div>
  );
};

function getPerformance(percent: number) {
  if (percent >= 90) return { title: 'عالی', message: 'تسلط خوبی روی محتوای آزمون دارید. می‌توانید سطح سخت‌تر یا آزمون زمان‌دار کار کنید.', tone: 'excellent' };
  if (percent >= 75) return { title: 'خیلی خوب', message: 'نتیجه قوی است؛ اشتباه‌های باقی‌مانده معمولاً از یک یا دو مبحث مشخص می‌آید.', tone: 'good' };
  if (percent >= 60) return { title: 'قابل قبول', message: 'پایه خوبی دارید، اما چند مفهوم هنوز کامل جا نیفتاده و نیاز به تمرین هدفمند دارد.', tone: 'ok' };
  if (percent >= 45) return { title: 'نیاز به مرور', message: 'اول پاسخ‌های غلط را با راه‌حل بخوانید، بعد همان مبحث را دوباره تمرین کنید.', tone: 'review' };
  return { title: 'نیاز به تمرین جدی', message: 'مفاهیم پایه همین منبع را از نو بخوانید و با آزمون کوتاه‌تر شروع کنید.', tone: 'poor' };
}

function typeLabel(t: string) {
  return t === 'mcq' ? 'چهارگزینه‌ای' : t === 'tf' ? 'درست/نادرست' : t === 'fitb' ? 'جای‌خالی' : t === 'short' ? 'پاسخ کوتاه' : t;
}

function summarizeByType(questions: any[]) {
  const map = new Map<string, { type: string; label: string; total: number; correct: number }>();
  questions.forEach((q) => {
    const cur = map.get(q.type) || { type: q.type, label: typeLabel(q.type), total: 0, correct: 0 };
    cur.total += 1;
    if (q.isCorrect) cur.correct += 1;
    map.set(q.type, cur);
  });
  return [...map.values()];
}

function buildRecommendations(percent: number, weakTopics: any[], questions: any[]) {
  const wrong = questions.filter((q) => q.answered && !q.isCorrect);
  const base = percent < 60
    ? ['هر سؤال غلط را با توضیح پاسخ بخوانید و علت اشتباه را یک خط بنویسید', 'همان مبحث را از روی منبع دوباره بخوانید، نه کل کتاب', 'یک آزمون کوتاه فقط از مباحث غلط بسازید']
    : ['سؤال‌های غلط را بدون نگاه به گزینه، دوباره حل کنید', 'زمان پاسخ را کمی کم کنید تا سرعت هم بالا برود', 'یک سطح سخت‌تر از همین مبحث تمرین کنید'];
  if (weakTopics.length) base.unshift(`اولویت مرور: ${weakTopics.slice(0, 3).map((t) => t.topic).join('، ')}`);
  if (wrong.some((q) => q.type === 'short' || q.type === 'fitb')) base.push('در سؤال‌های تشریحی پاسخ را کوتاه و دقیق بنویسید.');
  return base;
}

function buildStudyPlan(percent: number, weakTopics: any[], questions: any[], timeSpent: number, examDuration: number) {
  const plan: string[] = [];
  const minutes = Math.max(1, Math.round((timeSpent || 0) / 60));
  if (examDuration && timeSpent > examDuration * 60 * 0.9) plan.push(`زمان شما حدود ${minutes.toLocaleString('fa-IR')} دقیقه بود؛ سؤال‌های ساده‌تر را اول جواب بدهید.`);
  if (weakTopics[0]) plan.push(`امروز فقط مبحث «${weakTopics[0].topic}» را بخوانید و چند سؤال تازه از همان مبحث حل کنید.`);
  if (weakTopics[1]) plan.push(`فردا مبحث «${weakTopics[1].topic}» را تمرین کنید و اشتباه رایج را با راه‌حل مقایسه کنید.`);
  const hardestWrong = questions.filter((q) => q.answered && !q.isCorrect).sort((a, b) => (b.difficulty || 0) - (a.difficulty || 0))[0];
  if (hardestWrong) plan.push(`سخت‌ترین سؤال غلط، سؤال ${Number(hardestWrong.index).toLocaleString('fa-IR')} بود؛ راه‌حل آن را مرحله‌به‌مرحله بازنویسی کنید.`);
  if (percent >= 75) plan.push('برای تثبیت، یک آزمون زمان‌دار با تعداد سؤال بیشتر از همین منبع بگیرید.');
  else plan.push('تا وقتی درصد این مباحث به بالای ۷۰ نرسد، مبحث جدید شروع نکنید.');
  return plan.slice(0, 5);
}

export default ResultsView;
