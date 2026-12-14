// src/App.tsx
import React, { useState, useEffect, useCallback, useRef, useContext } from 'react';
import type { AppState, ExamConfig, GeminiResponse, UserAnswers } from './types';
import type { ExamTelemetry } from './utils/examDiagnostics';
import { generateExam } from './services/geminiService';
import { examStorageService, SavedExam, SavedExamDetail } from './services/examStorageService';
import ConfigurationForm from './components/ConfigurationForm';
import LoadingView from './components/LoadingView';
import ExamView from './components/ExamView';
import ResultsView from './components/ResultsView';
import SavedExamsList from './components/SavedExamsList';
import AdvisorPage from './pages/AdvisorPage';
import ClassManager from './components/teacher/ClassManager';
import StudentClasses from './components/student/StudentClasses';
import ProgressChart from './components/ProgressChart';
import Profile from './components/Profile';
import SupportTicket from './components/SupportTicket';
import AchievementsPage from './components/AchievementsPage';
import NotificationBell from './components/NotificationBell';
import SubscriptionPage from './pages/dashboard/SubscriptionPage';
import BillingPage from './pages/dashboard/BillingPage';
import { useNavigate } from 'react-router-dom';
import { AuthContext } from './index';
import { useEntitlements } from './context/EntitlementsContext';
import { getStoredPanelRole } from './utils/isRoleSelected';
import { toPersianNumbers } from './utils/persianUtils';
import api from './services/api';
import {
  FiUser, FiUsers, FiHome, FiLogOut, FiMenu, FiX,
  FiBook, FiFileText, FiBarChart2, FiCalendar, FiPlus,
  FiMessageSquare, FiGrid, FiTrendingUp, FiAward, FiClock,
  FiStar, FiTarget, FiCheckCircle, FiSettings, FiBell, FiHelpCircle,
  FiShoppingBag, FiCreditCard, FiDollarSign
} from 'react-icons/fi';
import './styles/app.css';
import './styles/footer.css';
import './styles/exam-config.css';
import logoMark from './assets/images/logo-mark.png';

const App: React.FC = () => {
  const { user, isAuthenticated, logout, checkAuth, updateUser } = useContext(AuthContext);
  const navigate = useNavigate();
  // 🏛️ Entitlements مرکزی — منبع واحد محدودیت‌ها (بدون Hard-code محلی)
  const { entitlements, legacy: entLegacy, can: entCan, refresh: refreshEntitlements } = useEntitlements();
  const [renewalBannerDismissed, setRenewalBannerDismissed] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);

  // User state
  const [userName, setUserName] = useState<string>('');

  // App states
  const [appState, setAppState] = useState<AppState>('configuring');
  const [error, setError] = useState<string | null>(null);
  const [examConfig, setExamConfig] = useState<ExamConfig>({
    source_text: '',
    exam_type: 'ترکیبی',
    difficulty: 'متوسط',
    num_questions: 5,
    chapter_filter: '',
    chapter_filter_end: '',
    user_name: '',
    exam_duration: 30,
    grade_id: null,
    textbook_id: null,
    chapter_ids: [],
    topic_ids: [],
  });
  const [geminiResponse, setGeminiResponse] = useState<GeminiResponse | null>(null);
  const [userAnswers, setUserAnswers] = useState<UserAnswers>({});
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [timeSpent, setTimeSpent] = useState<number>(0);
  const [examTelemetry, setExamTelemetry] = useState<ExamTelemetry | null>(null);
  const [resultsTakenAt, setResultsTakenAt] = useState<number | null>(null);

  // Side pages visibility
  const [showAdvisorPage, setShowAdvisorPage] = useState(false);
  const [showClassManager, setShowClassManager] = useState(false);
  const [showStudentClasses, setShowStudentClasses] = useState(false);
  const [showProgressChart, setShowProgressChart] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [showSupport, setShowSupport] = useState(false);
  const [showAchievements, setShowAchievements] = useState(false);
  const [showSubscriptionPage, setShowSubscriptionPage] = useState(false);
  const [showBillingPage, setShowBillingPage] = useState(false);
  const [unreadNotifications, setUnreadNotifications] = useState<number>(0);
  const [savedExamsCount, setSavedExamsCount] = useState<number>(0);
  const [viewingExamId, setViewingExamId] = useState<number | null>(null);
  const [viewingExamData, setViewingExamData] = useState<SavedExamDetail | null>(null);
  const [historyKind, setHistoryKind] = useState<'taken' | 'created' | null>(null);
  const configSectionRef = useRef<HTMLDivElement>(null);

  // Subscription & Plan states
  const [currentPlan, setCurrentPlan] = useState<any>(null);
  const [subscription, setSubscription] = useState<any>(null);
  const [usage, setUsage] = useState<any>(null);
  const [userLimits, setUserLimits] = useState<any>(null);
  const subscriptionDataLoadedRef = useRef(false);
  const authVerifiedRef = useRef(false);

  // Dashboard stats
  const [dashboardStats, setDashboardStats] = useState({
    totalExams: 0,
    completedExams: 0,
    averageScore: 0,
    totalQuestions: 0,
    averageTime: 0,
    bestScore: 0,
    worstScore: 0
  });

  // ========== تابع کمکی برای دریافت محدودیت‌ها ==========
  const hasActivePlan = Boolean(entitlements?.plan) && (
    !entitlements?.requires_subscription
    || Boolean(entitlements.plan?.is_free)
    || String(entitlements.plan?.name || '').includes('رایگان')
  );
  const FEATURE_LIMIT_KEYS: Record<string, string> = {
    max_classes: 'class_create',
    max_students_class: 'class_students_per_class',
    max_exams_month: 'exam_generation',
    max_questions_exam: 'exam_questions_per_exam',
    max_advisor_month: 'advisor_chat',
    max_advisor_chars: 'advisor_message_chars',
    max_file_chars: 'file_upload_size',
  };
  const getLimit = useCallback((key: string, fallback = 0): number => {
    if (!hasActivePlan) return 0;
    const featKey = FEATURE_LIMIT_KEYS[key];
    const feat = featKey ? entitlements?.features?.[featKey] : undefined;
    if (feat) {
      if (feat.limit == null) return Number.MAX_SAFE_INTEGER;
      const n = Number(feat.limit);
      return Number.isFinite(n) ? n : fallback;
    }
    const fromPlan = userLimits?.plan?.[key];
    if (fromPlan == null) return fallback;
    const n = typeof fromPlan === 'number' ? fromPlan : Number(fromPlan);
    return Number.isFinite(n) ? n : fallback;
  }, [userLimits, hasActivePlan, entitlements]);

  useEffect(() => {
    setAuthChecked(true);
    authVerifiedRef.current = true;
  }, []);

  const normalizeRole = (role?: string) => {
    const r = String(role || '').trim().toLowerCase();
    if (r === 'teacher' || r === 'معلم') return 'teacher';
    if (r === 'university' || r === 'دانشجو') return 'university';
    if (r === 'admin' || r === 'ادمین') return 'admin';
    if (r === 'student' || r === 'دانش‌آموز' || r === 'دانش اموز') return 'student';
    return '';
  };

  const storedPanel = getStoredPanelRole();
  const userRole =
    storedPanel === 'teacher' || storedPanel === 'university' || storedPanel === 'student'
      ? storedPanel
      : (normalizeRole(user?.role) || 'student');

  // ========== تنظیم نام کاربر ==========
  useEffect(() => {
    if (user?.name) setUserName(user.name);
  }, [user]);

  // ========== بارگذاری داده‌های اشتراک از Entitlements مرکزی ==========
  // EntitlementsContext خودش اتوماتیک fetchEntitlements می‌کند — نیاز به فراخوانی مجدد نیست

  useEffect(() => {
    if (entLegacy) {
      setUserLimits(entLegacy);
      if (entitlements) {
        setCurrentPlan(entitlements.plan || null);
        setSubscription(entitlements.subscription || null);
        setUsage(entitlements.usage || null);
      }
    }
  }, [entLegacy, entitlements]);

  // ========== لود کردن آمار داشبورد + محدودیت‌ها (موازی) ==========
  const loadDashboardStats = useCallback(async () => {
    if (!user || !user.role_selected) {
      return;
    }
    try {
      // 🚀 موازی کردن درخواست‌ها (به‌جای پشت سر هم)
      const [statsResult, examsResult] = await Promise.all([
        examStorageService.getUserStats(),
        examStorageService.getHistory()
      ]);

      if (statsResult?.success && statsResult?.stats) {
        setDashboardStats({
          totalExams: Number(statsResult.stats.totalExams || 0),
          completedExams: Number(statsResult.stats.completedExams || 0),
          averageScore: Number(statsResult.stats.averageScore || 0),
          totalQuestions: Number(statsResult.stats.totalQuestions || 0),
          averageTime: Number(statsResult.stats.averageTime || 0),
          bestScore: Number(statsResult.stats.bestScore || 0),
          worstScore: Number(statsResult.stats.worstScore || 0)
        });
      }
      if (examsResult?.success && examsResult?.exams) {
        setSavedExamsCount(examsResult.exams.length);
      }
    } catch (err) {
      // بی‌اثر
    }
  }, [user]);

  // 🚀 یک‌بار پس از احراز هویت: لود آمار (در پس‌زمینه — مسدود نکن)
  useEffect(() => {
    if (!authChecked || !isAuthenticated || !user) return;
    if (subscriptionDataLoadedRef.current) return;
    subscriptionDataLoadedRef.current = true;
    // فقط اگر role_selected داره، stats رو لود کن
    if (user.role_selected) {
      loadDashboardStats();
    }
  }, [authChecked, isAuthenticated, user, loadDashboardStats]);

  // ========== توابع کمکی رفرش ==========
  const refreshStats = useCallback(() => {
    loadDashboardStats();
  }, [loadDashboardStats]);

  const loadUserLimits = useCallback(async () => {
    await refreshEntitlements();
  }, [refreshEntitlements]);

  // ========== اگر احراز هویت بررسی نشده ==========
  if (!authChecked) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p>در حال بارگذاری...</p>
      </div>
    );
  }

  const safeUser = user || { id: 0, name: userName || 'کاربر', phone: '', role: 'student', role_selected: true, profile_completed: false };

  // ========== Helpers ==========
  const scrollToExamCreator = () => {
    setTimeout(() => {
      if (configSectionRef.current) {
        configSectionRef.current.scrollIntoView({ behavior: 'smooth', block: 'start' });
        const firstInput = configSectionRef.current.querySelector('input, textarea');
        if (firstInput && firstInput instanceof HTMLElement) firstInput.focus();
      }
    }, 100);
  };

  const closeAllSidePages = () => {
    setShowClassManager(false);
    setShowStudentClasses(false);
    setShowAdvisorPage(false);
    setShowProgressChart(false);
    setShowProfile(false);
    setShowSupport(false);
    setShowAchievements(false);
    setShowSubscriptionPage(false);
    setShowBillingPage(false);
  };

  const goToExamCreator = () => {
    setAppState('configuring');
    setSidebarOpen(false);
    closeAllSidePages();
    scrollToExamCreator();
  };

  // ========== Exam handlers ==========
  const persistExamStart = async (data: GeminiResponse, config: ExamConfig): Promise<GeminiResponse> => {
    try {
      const started = await examStorageService.startExam(data.exam, {
        exam_type: config.exam_type,
        difficulty: config.difficulty,
        num_questions: config.num_questions,
        user_name: config.user_name,
        exam_duration: config.exam_duration,
        grade_id: config.grade_id,
        textbook_id: config.textbook_id,
        chapter_ids: config.chapter_ids,
      });
      if (started.examId) {
        setTimeout(() => loadUserLimits(), 400);
        return { ...data, savedExamId: started.examId };
      }
    } catch (_) {}
    return data;
  };

  const handleStartExam = async (config: ExamConfig) => {
    if (!hasActivePlan || getLimit('max_exams_month') <= 0) {
      setError(hasActivePlan ? 'سقف ساخت آزمون در پلن شما تمام شده است.' : 'برای ساخت آزمون باید اشتراک فعال داشته باشید.');
      return;
    }
    setExamConfig(config);
    setAppState('generating');
    setError(null);
    try {
      const response = await generateExam(config, { skipAutoSave: true });
      if (!response || !response.exam) {
        throw new Error('پاسخ نامعتبر از سرور دریافت شد');
      }
      setUserAnswers({});
      // بعد از ساخت سؤال‌ها مستقیم وارد آزمون می‌شویم؛ مرحلهٔ تأیید سؤال‌ها حذف شده است.
      const stored = await persistExamStart(response, config);
      setGeminiResponse(stored);
      setAppState('taking');
    } catch (err: any) {
      setError(err.message || 'خطا در تولید آزمون');
      setAppState('configuring');
    }
  };

  const handleSubmitExam = (answers: UserAnswers, spentTime: number, telemetry?: ExamTelemetry) => {
    setUserAnswers(answers);
    setTimeSpent(spentTime);
    setExamTelemetry(telemetry || null);
    setResultsTakenAt(Date.now());
    setAppState('results');
    setTimeout(() => refreshStats(), 2000);
    setTimeout(() => loadUserLimits(), 2200);
  };

  const handleRestart = () => {
    if (viewingExamId) {
      setAppState('saved-exams');
      setGeminiResponse(null);
      setUserAnswers({});
      setViewingExamId(null);
      setViewingExamData(null);
      setHistoryKind(null);
      setTimeSpent(0);
      setExamTelemetry(null);
      setResultsTakenAt(null);
      refreshStats();
      return;
    }
    setAppState('configuring');
    setGeminiResponse(null);
    setUserAnswers({});
    setError(null);
    setViewingExamId(null);
    setViewingExamData(null);
    setHistoryKind(null);
    setTimeSpent(0);
    setExamTelemetry(null);
    setResultsTakenAt(null);
    refreshStats();
  };

  const handleViewSavedExam = async (item: any) => {
    const source = String(item?.source || 'personal');
    const examId = Number(item?.id || item);
    setAppState('loading');
    try {
      const result = await examStorageService.getHistoryItem(source, examId);
      if (result?.success && result?.exam) {
        const raw = result.exam.exam_data;
        const examObj = Array.isArray(raw?.questions)
          ? raw
          : (raw?.exam && Array.isArray(raw.exam.questions) ? raw.exam : { questions: [], title: result.exam.exam_title });
        setViewingExamId(examId);
        setViewingExamData({
          ...result.exam,
          source,
          completed_at: result.exam.completed_at || result.exam.created_at || result.exam.submitted_at || null,
        });
        setHistoryKind(result.kind === 'created' ? 'created' : 'taken');
        const savedResponse: GeminiResponse = {
          exam: {
            id: String(examObj.id || examId),
            title: examObj.title || result.exam.exam_title || 'آزمون',
            questions: examObj.questions || [],
            type: examObj.type,
            difficulty: examObj.difficulty,
          },
          grading_instructions: { weights: { mcq: 1, fitb: 2, short: 2, tf: 1 } },
          feedback_template: { fa: result.exam.class_name ? `کلاس ${result.exam.class_name}` : 'بازخورد آزمون' },
          ui_theme: { primary: '#1E40AF', accent: '#3B82F6', background: '#F9FAFB', text_on_primary: '#FFFFFF' }
        };
        setGeminiResponse(savedResponse);
        setUserAnswers(result.exam.user_answers || {});
        setTimeSpent(result.exam.time_spent || 0);
        setAppState('results');
      } else {
        alert(result?.message || 'خطا در دریافت آزمون');
        setAppState('saved-exams');
      }
    } catch (err) {
      alert('خطا در دریافت آزمون');
      setAppState('saved-exams');
    }
  };

  const handleRecreateExam = (config: any) => {
    setExamConfig({
      source_text: config?.source_text || '',
      exam_type: config?.exam_type || 'ترکیبی',
      difficulty: config?.difficulty || 'متوسط',
      num_questions: config?.num_questions || 5,
      chapter_filter: config?.chapter_filter || '',
      chapter_filter_end: config?.chapter_filter_end || '',
      user_name: config?.user_name || userName,
      exam_duration: config?.exam_duration || 30
    });
    setAppState('configuring');
    scrollToExamCreator();
  };

  // ========== Auth actions ==========
  const handleLogout = async () => {
    try { await logout(); } catch (_) {}
    navigate('/login', { replace: true });
  };

  // ========== Navigation for side pages ==========
  const openSidePage = (page: string) => {
    setSidebarOpen(false);
    closeAllSidePages();
    switch (page) {
      case 'advisor': setShowAdvisorPage(true); break;
      case 'classManager': setShowClassManager(true); break;
      case 'studentClasses': setShowStudentClasses(true); break;
      case 'progress': setShowProgressChart(true); break;
      case 'profile': setShowProfile(true); break;
      case 'support': setShowSupport(true); break;
      case 'achievements': setShowAchievements(true); break;
      case 'subscription':
        setShowSubscriptionPage(true);
        setAppState('configuring');
        break;
      case 'billing':
        setShowBillingPage(true);
        setAppState('configuring');
        break;
    }
  };

  const handleNavigateToSavedExams = () => {
    setAppState('saved-exams');
    setSidebarOpen(false);
    closeAllSidePages();
    refreshStats();
  };

  // ========== Role based config ==========
  const roleConfig: Record<string, {
    title: string;
    icon: React.ReactNode;
    quickActions: { label: string; icon: React.ReactNode; action: () => void; color: string }[];
  }> = {
    student: {
      title: 'دانش‌آموز',
      icon: <FiUser />,
      quickActions: [
        { label: 'آزمون جدید', icon: <FiPlus />, action: goToExamCreator, color: '#2563eb' },
        { label: 'تاریخچه آزمون‌ها', icon: <FiFileText />, action: handleNavigateToSavedExams, color: '#10b981' },
        { label: 'کلاس‌های من', icon: <FiUsers />, action: () => openSidePage('studentClasses'), color: '#8b5cf6' },
        { label: 'نمودار پیشرفت', icon: <FiTrendingUp />, action: () => openSidePage('progress'), color: '#f59e0b' },
        { label: 'دستاوردها', icon: <FiAward />, action: () => openSidePage('achievements'), color: '#ec4899' },
        { label: 'مشاوره آموزشی', icon: <FiMessageSquare />, action: () => openSidePage('advisor'), color: '#06b6d4' }
      ]
    },
    teacher: {
      title: 'معلم',
      icon: <FiUsers />,
      quickActions: [
        { label: 'ساخت آزمون جدید', icon: <FiPlus />, action: goToExamCreator, color: '#2563eb' },
        { label: 'تاریخچه آزمون‌ها', icon: <FiFileText />, action: handleNavigateToSavedExams, color: '#10b981' },
        { label: 'مدیریت کلاس‌ها', icon: <FiUsers />, action: () => openSidePage('classManager'), color: '#8b5cf6' },
        { label: 'نمودار پیشرفت', icon: <FiTrendingUp />, action: () => openSidePage('progress'), color: '#f59e0b' },
        { label: 'دستاوردها', icon: <FiAward />, action: () => openSidePage('achievements'), color: '#ec4899' },
        { label: 'مشاوره آموزشی', icon: <FiMessageSquare />, action: () => openSidePage('advisor'), color: '#06b6d4' }
      ]
    },
    university: {
      title: 'دانشجو',
      icon: <FiBook />,
      quickActions: [
        { label: 'آزمون تخصصی جدید', icon: <FiPlus />, action: goToExamCreator, color: '#2563eb' },
        { label: 'تاریخچه آزمون‌ها', icon: <FiFileText />, action: handleNavigateToSavedExams, color: '#10b981' },
        { label: 'نمودار پیشرفت', icon: <FiTrendingUp />, action: () => openSidePage('progress'), color: '#f59e0b' },
        { label: 'دستاوردها', icon: <FiAward />, action: () => openSidePage('achievements'), color: '#ec4899' },
        { label: 'مشاوره آموزشی', icon: <FiMessageSquare />, action: () => openSidePage('advisor'), color: '#06b6d4' }
      ]
    }
  };

  const currentRole = roleConfig[userRole] || roleConfig.student;
  const isProfileIncomplete = user?.profile_completed !== true;
  const userAvatar = user?.avatar;

  // ========== Main content renderer ==========
  const renderContent = () => {
    if (showAdvisorPage) {
      return (
        <AdvisorPage
          userRole={userRole}
          userName={userName}
          onClose={() => setShowAdvisorPage(false)}
          limits={{
            maxAdvisorMessages: getLimit('max_advisor_month'),
            maxAdvisorChars: hasActivePlan ? (userLimits?.plan?.max_advisor_chars ?? 0) : 0,
            advisorUsed: userLimits?.usage?.advisor_used ?? 0
          }}
        />
      );
    }
    if (showClassManager && userRole === 'teacher') {
      return (
        <ClassManager
          teacherId={user?.id || 0}
          teacherName={userName}
          userRole={userRole}
          limits={{
            maxClasses: getLimit('max_classes'),
            maxStudentsPerClass: getLimit('max_students_class'),
            classesCount: userLimits?.usage?.classes_used ?? 0,
            requiresSubscription: !hasActivePlan,
          }}
        />
      );
    }
    if (showStudentClasses && userRole === 'student') {
      return (
        <StudentClasses
          studentId={user?.id || 0}
          studentName={userName}
          onJoinClass={() => setShowStudentClasses(false)}
        />
      );
    }
    if (showProgressChart) {
      return <ProgressChart userId={user?.id || 0} userName={userName} userRole={userRole} onStartExam={goToExamCreator} />;
    }
    if (showProfile) {
      return <Profile user={user} onUpdate={(updatedUser) => updateUser(updatedUser)} />;
    }
    if (showSupport) {
      return <SupportTicket user={user} />;
    }
    if (showAchievements) {
      return <AchievementsPage userId={user?.id || 0} userName={userName} userRole={userRole} />;
    }
    if (showSubscriptionPage) {
      return <SubscriptionPage />;
    }
    if (showBillingPage) {
      return <BillingPage />;
    }
    switch (appState) {
      case 'generating':
      case 'loading':
        return <LoadingView />;

      case 'taking':
        if (geminiResponse) {
          return (
            <ExamView
              examData={geminiResponse.exam}
              onSubmit={handleSubmitExam}
              duration={examConfig.exam_duration}
              limits={{
                maxQuestions: getLimit('max_questions_exam', 5)
              }}
            />
          );
        }
        return null;

      case 'results':
        if (geminiResponse) {
          return (
            <ResultsView
              response={geminiResponse}
              userAnswers={userAnswers}
              userName={examConfig.user_name || userName}
              onRestart={handleRestart}
              timeSpent={timeSpent}
              examDuration={examConfig.exam_duration}
              canExportPDF={entCan('pdf_export')}
              savedExamId={viewingExamId || geminiResponse.savedExamId}
              hideSave={Boolean(viewingExamId)}
              restartLabel={viewingExamId ? 'بازگشت به تاریخچه' : undefined}
              historyKind={historyKind}
              telemetry={examTelemetry}
              examTakenAt={viewingExamData?.completed_at || viewingExamData?.created_at || viewingExamData?.submitted_at || resultsTakenAt}
              examSource={viewingExamData?.source || 'personal'}
              paperMeta={{
                title: geminiResponse.exam?.title,
                studentName: examConfig.user_name || userName,
                designer: examConfig.user_name || userName,
                subject: geminiResponse.curriculum?.book || geminiResponse.curriculum?.subject || geminiResponse.exam?.title || '',
                grade: geminiResponse.curriculum?.grade || examConfig.grade_name || '',
                durationMin: examConfig.exam_duration,
              }}
            />
          );
        }
        return null;

      case 'saved-exams':
        return <SavedExamsList onViewExam={handleViewSavedExam} onRecreateExam={handleRecreateExam} onNewExam={goToExamCreator} />;

      case 'configuring':
      default:
        return (
          <div className="dash">
            <section className="dash-hero">
              <div className="dash-hero-main">
                <div className="dash-hero-icon">{currentRole.icon}</div>
                <div className="dash-hero-copy">
                  <span className="dash-kicker">پنل {currentRole.title}</span>
                  <h1>سلام {userName} عزیز</h1>
                  <p>برای شروع، آزمون بسازید یا وضعیت خود را از کارت‌های زیر ببینید.</p>
                  {currentPlan && (
                    <span className="dash-plan">
                      اشتراک {currentPlan.name}
                      {subscription && (
                        <em>
                          {subscription.duration === '1m' ? '۱ ماهه' : subscription.duration === '3m' ? '۳ ماهه' : '۹ ماهه'}
                        </em>
                      )}
                    </span>
                  )}
                </div>
              </div>
              <button type="button" className="dash-hero-cta" onClick={goToExamCreator}>
                <FiPlus /> آزمون جدید
              </button>
            </section>

            <section className="dash-stats">
              {[
                { icon: <FiFileText />, value: toPersianNumbers(dashboardStats.totalExams), label: 'آزمون‌ها' },
                { icon: <FiCalendar />, value: toPersianNumbers(dashboardStats.completedExams), label: 'تکمیل‌شده' },
                { icon: <FiBarChart2 />, value: `${toPersianNumbers(dashboardStats.averageScore)}٪`, label: 'میانگین نمره' },
                { icon: <FiClock />, value: `${toPersianNumbers(dashboardStats.averageTime)} دقیقه`, label: 'میانگین زمان' },
              ].map((stat) => (
                <article className="dash-stat" key={stat.label}>
                  <div className="dash-stat-icon">{stat.icon}</div>
                  <div>
                    <b>{stat.value}</b>
                    <span>{stat.label}</span>
                  </div>
                </article>
              ))}
            </section>

            <section className="dash-shortcuts">
              <h2>میانبرها</h2>
              <div className="dash-chips">
                {currentRole.quickActions.map((action) => (
                  <button type="button" key={action.label} className="dash-chip" onClick={action.action}>
                    {action.icon}
                    {action.label}
                  </button>
                ))}
                <button type="button" className="dash-chip" onClick={() => openSidePage('subscription')}>
                  <FiShoppingBag /> اشتراک‌ها
                </button>
                <button type="button" className="dash-chip" onClick={() => openSidePage('billing')}>
                  <FiCreditCard /> صورت‌حساب‌ها
                </button>
              </div>
            </section>

            <section className="dash-builder config-section" ref={configSectionRef}>
              <div className="dash-builder-head">
                <h2>ساخت آزمون جدید</h2>
                <p>
                  {userRole === 'university'
                    ? 'فایل یا جزوه را بگذارید تا سؤال ساخته شود. تحلیل و کارنامه مثل قبل هوشمند است.'
                    : 'پایه و کتاب را انتخاب کنید. جزوه اختیاری است و جمع نمره همیشه ۲۰ است.'}
                </p>
              </div>
              <ConfigurationForm
                onStartExam={handleStartExam}
                initialConfig={examConfig}
                error={error}
                sourceMode={userRole === 'university' ? 'file' : 'catalog'}
                limits={{
                  maxExams: getLimit('max_exams_month'),
                  maxQuestions: getLimit('max_questions_exam'),
                  maxFileChars: hasActivePlan ? (Number(userLimits?.plan?.max_file_chars) || 0) : 0,
                  examsUsed: userLimits?.usage?.exams_used ?? 0
                }}
              />
            </section>
          </div>
        );
    }
  };

  const menuKey = showProfile ? 'profile'
    : showSupport ? 'support'
    : showAdvisorPage ? 'advisor'
    : showClassManager ? 'classManager'
    : showStudentClasses ? 'studentClasses'
    : showProgressChart ? 'progress'
    : showAchievements ? 'achievements'
    : showSubscriptionPage ? 'subscription'
    : showBillingPage ? 'billing'
    : appState === 'saved-exams' ? 'history'
    : 'dashboard';

  return (
    <div className="app-container">
      {/* Mobile sidebar overlay */}
      <div className={`mobile-sidebar-overlay ${sidebarOpen ? 'active' : ''}`} onClick={() => setSidebarOpen(false)} />

      {/* Mobile sidebar */}
      <div className={`mobile-sidebar ${sidebarOpen ? 'open' : ''}`}>
        <div className="sidebar-header">
          <h3>منو</h3>
          <button className="close-btn" onClick={() => setSidebarOpen(false)}><FiX size={24} /></button>
        </div>
        <div className="user-info-sidebar">
          <div className="user-avatar">{userAvatar ? <img src={userAvatar} alt={userName} /> : (userName?.charAt(0) || 'U')}</div>
          <div className="user-details">
            <p className="user-name">{userName}</p>
            <p className="user-email">{user?.phone || roleConfig[userRole]?.title || 'کاربر آزمونیک'}</p>
            <div className="user-badges-row">
              <span className="user-role-tag">{currentRole.title}</span>
              {currentPlan && (
                <span className="plan-tag-sidebar">{currentPlan.name}</span>
              )}
            </div>
          </div>
        </div>
        <div className="sidebar-menu">
          <button onClick={goToExamCreator} className={`menu-item${menuKey === 'dashboard' ? ' active' : ''}`}><FiHome className="menu-icon" /><span>داشبورد</span></button>
          <button onClick={goToExamCreator} className="menu-item"><FiPlus className="menu-icon" /><span>آزمون جدید</span></button>
          <button onClick={handleNavigateToSavedExams} className={`menu-item${menuKey === 'history' ? ' active' : ''}`}>
            <FiFileText className="menu-icon" /><span>تاریخچه آزمون‌ها</span>
            {savedExamsCount > 0 && <span className="menu-badge">{savedExamsCount}</span>}
          </button>
          {userRole === 'teacher' && (
            <button onClick={() => openSidePage('classManager')} className={`menu-item${menuKey === 'classManager' ? ' active' : ''}`}><FiUsers className="menu-icon" /><span>مدیریت کلاس‌ها</span></button>
          )}
          {userRole === 'student' && (
            <button onClick={() => openSidePage('studentClasses')} className={`menu-item${menuKey === 'studentClasses' ? ' active' : ''}`}><FiUsers className="menu-icon" /><span>کلاس‌های من</span></button>
          )}
          <button onClick={() => openSidePage('progress')} className={`menu-item${menuKey === 'progress' ? ' active' : ''}`}><FiTrendingUp className="menu-icon" /><span>نمودار پیشرفت</span></button>
          <button onClick={() => openSidePage('achievements')} className={`menu-item${menuKey === 'achievements' ? ' active' : ''}`}><FiAward className="menu-icon" /><span>دستاوردها</span></button>
          <button onClick={() => openSidePage('advisor')} className={`menu-item${menuKey === 'advisor' ? ' active' : ''}`}><FiMessageSquare className="menu-icon" /><span>مشاوره آموزشی</span></button>
          <div className="sidebar-divider" />
          <button onClick={() => openSidePage('subscription')} className={`menu-item${menuKey === 'subscription' ? ' active' : ''}`}>
            <FiShoppingBag className="menu-icon" />
            <span>اشتراک‌ها</span>
            {!subscription && <span className="menu-badge">جدید</span>}
          </button>
          <button onClick={() => openSidePage('billing')} className={`menu-item${menuKey === 'billing' ? ' active' : ''}`}>
            <FiCreditCard className="menu-icon" />
            <span>صورت‌حساب‌ها</span>
          </button>
          <div className="sidebar-divider" />
          <button onClick={() => openSidePage('profile')} className={`menu-item${menuKey === 'profile' ? ' active' : ''}`}><FiUser className="menu-icon" /><span>پروفایل</span>{isProfileIncomplete && <span className="profile-incomplete-badge">تکمیل نشده</span>}</button>
          <button onClick={() => openSidePage('support')} className={`menu-item${menuKey === 'support' ? ' active' : ''}`}><FiHelpCircle className="menu-icon" /><span>پشتیبانی</span></button>
          <button onClick={handleLogout} className="menu-item logout"><FiLogOut className="menu-icon" /><span>خروج</span></button>
        </div>
      </div>

      {/* Header */}
      <header className="app-header">
        <div className="header-container">
          <div className="header-start">
            <button type="button" className="menu-toggle" onClick={() => setSidebarOpen(true)} aria-label="منو">
              <FiMenu size={20} />
            </button>
          </div>
          <div className="logo">
            <img src={logoMark} alt="" />
            <span className="logo-text">آزمونیک</span>
          </div>
          <div className="header-end">
            <button
              type="button"
              className="header-chip"
              onClick={() => openSidePage('subscription')}
              title={currentPlan?.name || 'اشتراک'}
            >
              <FiDollarSign size={15} />
              <span className="header-chip-text">{currentPlan?.name || 'بدون اشتراک'}</span>
            </button>
            <NotificationBell onNotificationCountChange={setUnreadNotifications} />
            <button type="button" className="header-user" onClick={() => openSidePage('profile')} title="پروفایل">
              <span className="header-user-meta">
                <span className="user-name">{userName}</span>
                <span className="user-role">{currentRole.title}</span>
              </span>
              <span className="user-avatar">{userAvatar ? <img src={userAvatar} alt="" /> : (userName?.charAt(0) || 'U')}</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main content */}
      {/* 🔔 بنر تمدید اشتراک — اشتراک خودکار تمدید نمی‌شود */}
      {(entitlements?.renewal_notice?.show) && !renewalBannerDismissed && (
        <div className="renewal-banner">
          <div className="renewal-banner-content">
            <FiClock size={22} className="renewal-banner-icon" />
            <div className="renewal-banner-text">
            <strong>{entitlements?.requires_subscription ? 'اشتراک فعالی ندارید' : 'اشتراک شما به پایان رسیده است'}</strong>
            <span>{entitlements.renewal_notice?.message || 'برای ساخت آزمون، مشاور و کلاس باید اشتراک تهیه کنید.'}</span>
            </div>
            <button
              className="renewal-banner-btn"
              onClick={() => { closeAllSidePages(); setShowSubscriptionPage(true); }}
            >
              تمدید اشتراک
            </button>
          </div>
          <button
            className="renewal-banner-close"
            onClick={() => setRenewalBannerDismissed(true)}
            aria-label="بستن"
          >
            <FiX size={18} />
          </button>
        </div>
      )}

      <main className="app-main">{renderContent()}</main>

      {/* Footer */}
      <footer className="modern-footer">
        <div className="modern-footer-content">
          <div className="modern-footer-logo">
            <img src={logoMark} alt="آزمونیک" />
            <span>آزمونیک</span>
          </div>
          <div className="modern-footer-text">پلتفرم پیشرفته تولید آزمون و تحلیل عملکرد تحصیلی</div>
        </div>
      </footer>

    </div>
  );
};

export default App;
