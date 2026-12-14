// src/pages/dashboard/SubscriptionPage.tsx
import React, { useContext, useEffect, useMemo, useState } from 'react';
import {
  FiAlertCircle,
  FiAward,
  FiBookOpen,
  FiCalendar,
  FiCheck,
  FiCheckCircle,
  FiCreditCard,
  FiFileText,
  FiHardDrive,
  FiInfo,
  FiLoader,
  FiMessageSquare,
  FiRefreshCw,
  FiShield,
  FiShoppingBag,
  FiStar,
  FiTrendingUp,
  FiUsers,
  FiX,
  FiXCircle,
  FiZap,
} from 'react-icons/fi';
import { AuthContext } from '../../index';
import { useEntitlements } from '../../context/EntitlementsContext';
import { fetchEntitlements } from '../../services/entitlements';
import api from '../../services/api';

interface Plan {
  id: number;
  name: string;
  panel_type: string;
  price_1m: number;
  price_3m: number;
  price_9m: number;
  max_exams_month: number;
  max_questions_exam: number;
  max_file_chars: number;
  max_attempts_per_exam?: number;
  max_classes: number;
  max_students_class: number;
  max_advisor_month: number;
  max_advisor_chars: number;
  is_active: boolean;
  is_free?: boolean;
  description?: string;
}

interface Subscription {
  id: number;
  user_id: number;
  plan_id: number;
  plan_name: string;
  duration: string;
  start_date: string;
  end_date: string;
  status: string;
}

interface Usage {
  exams_used: number;
  advisor_used: number;
  questions_used: number;
  classes_used: number;
  storage_used_mb: number;
  class_exams_taken: number;
  class_questions_answered: number;
  personal_exams_completed: number;
  personal_questions_answered: number;
}

interface Payment {
  id: number;
  plan_name: string;
  duration: string;
  amount: number;
  status: string;
  description: string;
  created_at: string;
}

interface UserLimits {
  plan: {
    id: number;
    name: string;
    is_free: boolean;
    max_exams_month: number | null;
    max_questions_exam: number | null;
    max_total_questions: number | null;
    max_file_chars: number | null;
    max_attempts_per_exam?: number | null;
    max_classes: number | null;
    max_students_class: number | null;
    max_advisor_month: number | null;
    max_advisor_chars: number | null;
  };
  usage: Partial<Usage>;
  limits: Record<string, number | null>;
  subscription: Subscription | null;
  features?: any;
}

type DurationKey = '1m' | '3m' | '9m';

const emptyUsage: Usage = {
  exams_used: 0,
  advisor_used: 0,
  questions_used: 0,
  classes_used: 0,
  storage_used_mb: 0,
  class_exams_taken: 0,
  class_questions_answered: 0,
  personal_exams_completed: 0,
  personal_questions_answered: 0,
};

const durationLabels: Record<DurationKey, string> = {
  '1m': '۱ ماهه',
  '3m': '۳ ماهه',
  '9m': '۹ ماهه',
};

const n = (value: any) => Number.parseInt(value ?? 0, 10) || 0;
const limitText = (value: number | null | undefined, suffix: string) => value == null ? 'نامحدود' : `${value.toLocaleString('fa-IR')} ${suffix}`;

const SubscriptionPage: React.FC = () => {
  const { user } = useContext(AuthContext);
  const { refresh: refreshEntitlements } = useEntitlements();

  const [plans, setPlans] = useState<Plan[]>([]);
  const [currentSubscription, setCurrentSubscription] = useState<Subscription | null>(null);
  const [currentPlan, setCurrentPlan] = useState<Plan | null>(null);
  const [usage, setUsage] = useState<Usage>(emptyUsage);
  const [userLimits, setUserLimits] = useState<UserLimits | null>(null);
  const [loading, setLoading] = useState(true);
  const [purchasing, setPurchasing] = useState<number | null>(null);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [selectedDuration, setSelectedDuration] = useState<Record<number, DurationKey>>({});
  const [showCancelConfirm, setShowCancelConfirm] = useState(false);
  const [cancelling, setCancelling] = useState(false);

  useEffect(() => {
    loadAllData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadAllData = async () => {
    setLoading(true);
    try {
      await loadPlans();
    } catch (_) { /* پلن‌ها جداگانه */ }
    try {
      await refreshEntitlements();
      const data = await fetchEntitlements();
      if (data) applyEntitlements(data);
    } catch (_) {
      // مسیر entitlements روی بک‌اند قدیمی 404 است؛ صفحه پلن‌ها باید باز بماند.
    }
    try {
      const trackRes = await api.get('/subscription/exam-tracking');
      if (trackRes.data?.success && trackRes.data?.data) {
        const t = trackRes.data.data;
        setUsage((prev) => ({
          ...prev,
          personal_exams_completed: Number(t.personal_exams_completed) || 0,
          personal_questions_answered: Number(t.personal_questions_answered) || 0,
          class_exams_taken: Number(t.class_exams_taken) || 0,
          class_questions_answered: Number(t.class_questions_answered) || 0,
        }));
        // ردیابی از API اختصاصی؛ سهمیه پلن (exams_used) را جایگزین نکن
        setUserLimits((prev) => prev ? {
          ...prev,
          usage: {
            ...(prev.usage || {}),
            personal_exams_completed: Number(t.personal_exams_completed) || 0,
            personal_questions_answered: Number(t.personal_questions_answered) || 0,
            class_exams_taken: Number(t.class_exams_taken) || 0,
            class_questions_answered: Number(t.class_questions_answered) || 0,
          },
        } : prev);
      }
    } catch (_) { /* ردیابی جدا از پلن است */ } finally {
      setLoading(false);
    }
  };

  const applyEntitlements = (data: any) => {
    const f = data.features || {};
    const lim = (key: string) => f[key]?.limit ?? null;
    const cap = (featKey: string, planKey: string) => {
      const fromFeat = lim(featKey);
      const fromPlan = data.plan?.[planKey];
      if (fromFeat != null && Number(fromFeat) > 0) return Number(fromFeat);
      if (fromPlan != null && Number(fromPlan) > 0) return Number(fromPlan);
      return fromFeat ?? (fromPlan == null ? null : Number(fromPlan));
    };
    const normalizedUsage = { ...emptyUsage, ...(data.usage || {}) };
    setCurrentPlan(data.plan || null);
    setCurrentSubscription(data.subscription || null);
    setUsage(normalizedUsage);
    setUserLimits({
      plan: {
        id: data.plan?.id,
        name: data.plan?.name,
        is_free: Boolean(data.plan?.is_free),
        max_exams_month: cap('exam_generation', 'max_exams_month'),
        max_questions_exam: cap('exam_questions_per_exam', 'max_questions_exam'),
        max_total_questions: cap('exam_generation', 'max_exams_month') == null || cap('exam_questions_per_exam', 'max_questions_exam') == null
          ? null
          : n(cap('exam_generation', 'max_exams_month')) * n(cap('exam_questions_per_exam', 'max_questions_exam')),
        max_file_chars: cap('file_upload_size', 'max_file_chars'),
        max_attempts_per_exam: data.plan?.max_attempts_per_exam ?? null,
        max_classes: cap('class_create', 'max_classes'),
        max_students_class: cap('class_students_per_class', 'max_students_class'),
        max_advisor_month: cap('advisor_chat', 'max_advisor_month'),
        max_advisor_chars: cap('advisor_message_chars', 'max_advisor_chars'),
      },
      usage: normalizedUsage,
      limits: {
        exams_remaining: f.exam_generation?.remaining ?? null,
        advisor_remaining: f.advisor_chat?.remaining ?? null,
        classes_remaining: f.class_create?.remaining ?? null,
      },
      features: f,
      subscription: data.subscription || null,
    });
  };

  const loadPlans = async () => {
    const panelType = user?.role || 'student';
    const response = await api.get(`/subscription/plans?panel=${panelType}`);
    if (response.data.success) setPlans(response.data.data.plans || []);
  };

  const formatPrice = (price: number) => new Intl.NumberFormat('fa-IR').format(n(price));
  const getDurationLabel = (duration: string) => durationLabels[duration as DurationKey] || duration;
  const getDuration = (planId: number): DurationKey => selectedDuration[planId] || '1m';
  const getPrice = (plan: Plan, duration: DurationKey) => duration === '1m' ? n(plan.price_1m) : duration === '3m' ? n(plan.price_3m) : n(plan.price_9m);

  const getPlanIcon = (planName: string) => {
    if (planName.includes('حرفه')) return <FiAward />;
    if (planName.includes('استاندارد')) return <FiStar />;
    if (planName.includes('رایگان') || planName.includes('پایه')) return <FiZap />;
    return <FiShoppingBag />;
  };

  const getPlanColor = (planName: string) => {
    if (planName.includes('حرفه')) return '#1e40af';
    if (planName.includes('استاندارد')) return '#2563eb';
    if (planName.includes('رایگان')) return '#64748b';
    return '#1e3a8a';
  };

  const isFreePlan = (plan: Plan) => n(plan.price_1m) <= 0 || String(plan.name || '').includes('رایگان') || Boolean(plan.is_free);
  const isCurrentPlan = (planId: number) => {
    if (currentSubscription?.plan_id === planId && currentSubscription?.status === 'active') return true;
    if (!currentSubscription && currentPlan?.id === planId) return true;
    if (currentPlan?.id === planId && Boolean(currentPlan?.is_free || n(currentPlan?.price_1m) <= 0)) return true;
    return false;
  };


  const getDaysRemaining = () => {
    if (!currentSubscription?.end_date) return 0;
    const end = new Date(currentSubscription.end_date).getTime();
    return Math.max(0, Math.ceil((end - Date.now()) / (1000 * 60 * 60 * 24)));
  };

  const displayUsage = useMemo(() => ({
    ...emptyUsage,
    ...usage,
    ...(userLimits?.usage || {}),
    exams_used: n(userLimits?.usage?.exams_used ?? usage.exams_used),
    questions_used: n(userLimits?.usage?.questions_used ?? usage.questions_used),
    advisor_used: n(userLimits?.usage?.advisor_used ?? usage.advisor_used),
    classes_used: n(userLimits?.usage?.classes_used ?? usage.classes_used),
    class_exams_taken: n(userLimits?.usage?.class_exams_taken ?? usage.class_exams_taken),
    class_questions_answered: n(userLimits?.usage?.class_questions_answered ?? usage.class_questions_answered),
    personal_exams_completed: n(userLimits?.usage?.personal_exams_completed ?? usage.personal_exams_completed),
    personal_questions_answered: n(userLimits?.usage?.personal_questions_answered ?? usage.personal_questions_answered),
  }), [usage, userLimits]);

  const handlePurchase = async (planId: number) => {
    const plan = plans.find(p => p.id === planId);
    if (!plan) return setMessage({ type: 'error', text: 'پلن انتخاب‌شده یافت نشد' });

    const duration = getDuration(planId);
    const selectedPrice = getPrice(plan, duration);
    if (selectedPrice <= 0 && user?.role !== 'admin') {
      setMessage({ type: 'error', text: 'پلن رایگان قابل خرید نیست و فقط برای حساب‌های واجد شرایط به صورت خودکار فعال می‌شود.' });
      return;
    }

    setPurchasing(planId);
    setMessage(null);
    try {
      const response = await api.post('/subscription/purchase', { planId, duration });
      if (!response.data?.success) {
        setMessage({ type: 'error', text: response.data?.message || 'خطا در خرید اشتراک' });
        return;
      }

      if (response.data?.data?.adminFree) {
        setMessage({ type: 'success', text: 'اشتراک برای حساب ادمین فعال شد.' });
        await Promise.all([loadAllData(), refreshEntitlements()]);
        return;
      }

      const paymentUrl = response.data?.payment_url || response.data?.data?.payment_url || response.data?.data?.paymentUrl;
      if (paymentUrl) {
        setMessage({ type: 'success', text: 'در حال انتقال به صفحه پرداخت...' });
        window.setTimeout(() => window.location.assign(paymentUrl), 250);
        return;
      }

      const serverMessage = response.data?.message || '';
      const simulated = response.data?.data?.simulated || response.data?.simulated || String(response.data?.data?.payment?.ref_id || '').startsWith('SIM-');
      setMessage({
        type: 'error',
        text: simulated || serverMessage.includes('فعال شد')
          ? 'بک‌اند هنوز نسخه شبیه‌سازی/قدیمی را اجرا می‌کند و لینک پرداخت واقعی برنمی‌گرداند. بک‌اند production باید با کد جدید و --update-env ری‌استارت شود.'
          : (serverMessage || 'لینک پرداخت از سرور دریافت نشد. تنظیمات پرداخت یا نسخه بک‌اند را بررسی کنید.')
      });
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'خطا در ارتباط با سرور' });
    } finally {
      setPurchasing(null);
      window.setTimeout(() => setMessage(null), 9000);
    }
  };

  const handleCancel = async () => {
    setCancelling(true);
    try {
      const response = await api.post('/subscription/cancel');
      if (response.data.success) {
        setMessage({ type: 'success', text: 'اشتراک شما لغو شد. پلن رایگان دوباره به صورت خودکار فعال نمی‌شود.' });
        setShowCancelConfirm(false);
        await Promise.all([loadAllData(), refreshEntitlements()]);
      }
    } catch (error: any) {
      setMessage({ type: 'error', text: error.response?.data?.message || 'خطا در لغو اشتراک' });
    } finally {
      setCancelling(false);
      window.setTimeout(() => setMessage(null), 6000);
    }
  };

  if (loading) {
    return (
      <div className="sub-loading" dir="rtl">
        <FiLoader className="sub-spin" />
        <p>در حال بارگذاری اطلاعات اشتراک...</p>
        <style>{styles}</style>
      </div>
    );
  }

  const listedCurrent = plans.find((p) => p.id === currentPlan?.id) || plans.find((p) => isCurrentPlan(p.id)) || null;
  const pickListedCap = (fromLimits: number | null | undefined, fromListed: number | null | undefined, fromPlan: number | null | undefined) => {
    if (fromLimits != null && n(fromLimits) > 0) return fromLimits;
    if (fromListed != null && n(fromListed) > 0) return fromListed;
    if (fromPlan != null && n(fromPlan) > 0) return fromPlan;
    return fromLimits ?? fromListed ?? fromPlan ?? 0;
  };
  const classCap = pickListedCap(userLimits?.plan?.max_classes, listedCurrent?.max_classes, currentPlan?.max_classes);
  const studentsCap = pickListedCap(userLimits?.plan?.max_students_class, listedCurrent?.max_students_class, currentPlan?.max_students_class);
  const currentColor = getPlanColor(currentPlan?.name || '');
  const daysRemaining = getDaysRemaining();

  return (
    <div className="sub-page" dir="rtl">
      {message && (
        <div className={`sub-toast ${message.type}`}>
          {message.type === 'success' ? <FiCheckCircle /> : <FiXCircle />}
          <span>{message.text}</span>
        </div>
      )}

      <section className="sub-hero">
        <div className="sub-hero-bg" />
        <div className="sub-hero-main">
          <span className="sub-kicker"><FiShield /> مدیریت اشتراک</span>
          <h1>پلن مناسب خود را انتخاب یا تمدید کنید</h1>
          <p>مصرف ماهانه، امکانات فعال، تمدید و خرید پلن‌ها در این بخش مدیریت می‌شود.</p>
        </div>
        <div className="sub-hero-card">
          <span>پلن فعلی</span>
          <strong>{currentPlan?.name || 'بدون اشتراک'}</strong>
          <small>{
            currentSubscription
              ? `${daysRemaining.toLocaleString('fa-IR')} روز باقی‌مانده`
              : (currentPlan?.is_free || n(currentPlan?.price_1m) <= 0)
                ? 'پلن رایگان ویژه کاربران جدید فعال است'
                : 'اشتراک فعالی وجود ندارد'
          }</small>
        </div>
      </section>

      <section className="sub-overview">
        <div className="sub-current-card" style={{ ['--accent' as any]: currentColor }}>
          <div className="sub-current-icon">{currentPlan ? getPlanIcon(currentPlan.name) : <FiShoppingBag />}</div>
          <div className="sub-current-info">
            <span>وضعیت فعلی</span>
            <h2>{currentPlan?.name || 'بدون اشتراک'}</h2>
            <p>{
              currentSubscription
                ? `${getDurationLabel(currentSubscription.duration)} · پایان در ${new Date(currentSubscription.end_date).toLocaleDateString('fa-IR')}`
                : (currentPlan?.is_free || n(currentPlan?.price_1m) <= 0)
                  ? 'برای آشنایی با پلتفرم فعال است. پس از اتمام یا خرید پلن دیگر، رایگان دوباره داده نمی‌شود.'
                  : 'برای ادامه استفاده، یکی از پلن‌ها را انتخاب کنید.'
            }</p>
          </div>
          {currentSubscription?.status === 'active' && !currentPlan?.is_free && n(currentPlan?.price_1m) > 0 && (
            <button className="sub-cancel" onClick={() => setShowCancelConfirm(true)}><FiX /> لغو اشتراک</button>
          )}
        </div>
      </section>

      <section className="sub-section">
        <div className="sub-section-head">
          <div>
            <span className="sub-eyebrow">مصرف ماهانه</span>
            <h2><FiTrendingUp /> سهمیه و مصرف فعلی</h2>
          </div>
          <p>با خرید، تمدید یا ارتقا، مصرف ماهانه پلن جدید از صفر شروع می‌شود.</p>
        </div>
        <div className="sub-usage-grid">
          <UsageCard icon={<FiFileText />} label="آزمون‌های ساخته‌شده" used={displayUsage.exams_used} max={userLimits?.plan?.max_exams_month ?? currentPlan?.max_exams_month ?? 0} color="#1e3a8a" />
          <UsageCard icon={<FiZap />} label="سوالات تولیدشده" used={displayUsage.questions_used} max={userLimits?.plan?.max_total_questions ?? ((currentPlan?.max_exams_month || 0) * (currentPlan?.max_questions_exam || 0))} color="#1e40af" />
          <UsageCard icon={<FiMessageSquare />} label="پیام‌های مشاور" used={displayUsage.advisor_used} max={userLimits?.plan?.max_advisor_month ?? currentPlan?.max_advisor_month ?? 0} color="#10b981" />
          {user?.role === 'teacher' && <UsageCard icon={<FiUsers />} label="کلاس‌های ساخته‌شده" used={displayUsage.classes_used} max={userLimits?.plan?.max_classes ?? currentPlan?.max_classes ?? 0} color="#f59e0b" />}
          <CapCard icon={<FiBookOpen />} label="سوال در هر آزمون" value={limitText(userLimits?.plan?.max_questions_exam ?? currentPlan?.max_questions_exam, 'سوال')} color="#0891b2" />
          <CapCard icon={<FiHardDrive />} label="حجم متن منبع" value={limitText(userLimits?.plan?.max_file_chars ?? currentPlan?.max_file_chars, 'کاراکتر')} color="#64748b" />
        </div>
      </section>

      <section className="sub-tracking">
        <TrackingCard icon={<FiBookOpen />} label="آزمون‌های شخصی" count={displayUsage.personal_exams_completed} questions={displayUsage.personal_questions_answered} color="#1e40af" />
        <TrackingCard icon={<FiUsers />} label="آزمون‌های کلاسی" count={displayUsage.class_exams_taken} questions={displayUsage.class_questions_answered} color="#0891b2" />
      </section>

      <section className="sub-section">
        <div className="sub-section-head plans-head">
          <div>
            <span className="sub-eyebrow">پلن‌ها</span>
            <h2><FiShoppingBag /> انتخاب، تمدید یا ارتقا</h2>
          </div>
          <span className="sub-count">{plans.length.toLocaleString('fa-IR')} پلن</span>
        </div>

        {plans.length === 0 ? (
          <div className="sub-empty"><FiAlertCircle /><h3>پلنی برای نقش شما تعریف نشده است</h3></div>
        ) : (
          <div className="sub-plans-grid">
            {plans.map(plan => {
              const selectedDur = getDuration(plan.id);
              const selectedPrice = getPrice(plan, selectedDur);
              const planColor = getPlanColor(plan.name);
              const current = isCurrentPlan(plan.id);
              const isAdmin = user?.role === 'admin';
              const isFree = selectedPrice <= 0;
              const canPurchase = (isAdmin || !isFree) && purchasing !== plan.id;
              return (
                <article key={plan.id} className={`sub-plan ${current ? 'current' : ''}`} style={{ ['--plan' as any]: planColor }}>
                  {current && <div className="sub-current-badge"><FiCheck /> پلن فعلی</div>}
                  <div className="sub-plan-top">
                    <div className="sub-plan-icon">{getPlanIcon(plan.name)}</div>
                    <div>
                      <h3>{plan.name}</h3>
                    </div>
                  </div>

                  <div className="sub-price">
                    <strong>{formatPrice(selectedPrice)}</strong>
                    <span>تومان / {getDurationLabel(selectedDur)}</span>
                  </div>

                  <div className="sub-duration-tabs">
                    {(['1m', '3m', '9m'] as DurationKey[]).map(dur => {
                      return (
                        <button key={dur} className={selectedDur === dur ? 'active' : ''} onClick={() => setSelectedDuration(prev => ({ ...prev, [plan.id]: dur }))}>
                          <span>{durationLabels[dur]}</span>
                        </button>
                      );
                    })}
                  </div>

                  <div className="sub-features">
                    <FeatureItem icon={<FiFileText />} text={`${n(plan.max_exams_month).toLocaleString('fa-IR')} آزمون در ماه`} />
                    <FeatureItem icon={<FiZap />} text={`${n(plan.max_questions_exam).toLocaleString('fa-IR')} سوال در هر آزمون`} />
                    <FeatureItem icon={<FiHardDrive />} text={`${n(plan.max_file_chars).toLocaleString('fa-IR')} کاراکتر متن منبع`} />
                    {user?.role === 'teacher' && <FeatureItem icon={<FiZap />} text={`${n(plan.max_attempts_per_exam).toLocaleString('fa-IR')} تلاش برای هر دانش‌آموز در آزمون کلاسی`} />}
                    {user?.role === 'teacher' && <FeatureItem icon={<FiUsers />} text={`${n(plan.max_classes).toLocaleString('fa-IR')} کلاس · ${n(plan.max_students_class).toLocaleString('fa-IR')} عضو در هر کلاس`} />}
                    {user?.role === 'student' && <FeatureItem icon={<FiUsers />} text="عضویت در کلاس‌های معلمان" />}
                    <FeatureItem icon={<FiMessageSquare />} text={`${n(plan.max_advisor_month).toLocaleString('fa-IR')} پیام مشاور · ${n(plan.max_advisor_chars).toLocaleString('fa-IR')} کاراکتر`} />
                    {isFree && current
                      ? <FeatureItem icon={<FiCheck />} text="پلن رایگان شما فعال است و نیاز به پرداخت ندارد" highlight />
                      : isFree
                        ? <FeatureItem icon={<FiInfo />} text="فقط یک‌بار برای کاربران جدید؛ پس از اتمام یا خرید، دوباره فعال نمی‌شود" highlight />
                        : current
                          ? <FeatureItem icon={<FiRefreshCw />} text="تمدید همین پلن همیشه امکان‌پذیر است" highlight />
                          : <FeatureItem icon={<FiCheck />} text="پس از پرداخت، سهمیه پلن جدید فعال می‌شود" highlight />}
                  </div>

                  <button className={`sub-buy ${isFree && !isAdmin ? 'disabled' : ''}`} disabled={!canPurchase} onClick={() => handlePurchase(plan.id)}>
                    {purchasing === plan.id ? <><FiLoader className="sub-spin" /> در حال ایجاد پرداخت...</> : isAdmin ? <><FiCheck /> فعال‌سازی تستی ادمین</> : isFree ? <><FiCheck /> پلن رایگان</> : current ? <><FiRefreshCw /> تمدید اشتراک</> : <><FiCreditCard /> خرید اشتراک</>}
                  </button>
                </article>
              );
            })}
          </div>
        )}
      </section>


      {showCancelConfirm && (
        <div className="sub-modal-overlay">
          <div className="sub-modal">
            <div className="sub-modal-icon"><FiAlertCircle /></div>
            <h3>لغو اشتراک</h3>
            <p>آیا مطمئن هستید؟ بعد از لغو، پلن رایگان دوباره به صورت خودکار فعال نمی‌شود و برای ادامه استفاده باید پلن جدید تهیه کنید.</p>
            <div className="sub-modal-actions">
              <button className="secondary" onClick={() => setShowCancelConfirm(false)}>انصراف</button>
              <button className="danger" onClick={handleCancel} disabled={cancelling}>{cancelling ? <><FiLoader className="sub-spin" /> در حال لغو...</> : 'بله، لغو کن'}</button>
            </div>
          </div>
        </div>
      )}

      <style>{styles}</style>
    </div>
  );
};


const UsageCard: React.FC<{ icon: React.ReactNode; label: string; used: number; max: number | null | undefined; color: string }> = ({ icon, label, used, max, color }) => {
  const unlimited = max == null;
  const percent = unlimited ? 0 : Math.min(100, Math.round((used / max) * 100));
  const danger = percent >= 90;
  const warn = percent >= 70 && percent < 90;
  const bar = danger ? '#ef4444' : warn ? '#f59e0b' : color;
  return (
    <div className="sub-usage-card" style={{ ['--usage' as any]: color, ['--bar' as any]: bar, ['--percent' as any]: `${percent}%` }}>
      <div className="sub-usage-top"><div>{icon}</div><span>{label}</span></div>
      <div className="sub-usage-num"><strong>{n(used).toLocaleString('fa-IR')}</strong><span>{unlimited ? '/ نامحدود' : `/ ${n(max).toLocaleString('fa-IR')}`}</span></div>
      <div className="sub-progress"><i /></div>
      <small>{unlimited ? 'بدون سقف مشخص' : `${percent.toLocaleString('fa-IR')}٪ مصرف شده`}</small>
    </div>
  );
};

const CapCard: React.FC<{ icon: React.ReactNode; label: string; value: string; color: string }> = ({ icon, label, value, color }) => (
  <div className="sub-usage-card cap" style={{ ['--usage' as any]: color }}>
    <div className="sub-usage-top"><div>{icon}</div><span>{label}</span></div>
    <div className="sub-usage-num"><strong>{value}</strong></div>
    <small>بر اساس پلن فعلی</small>
  </div>
);

const TrackingCard: React.FC<{ icon: React.ReactNode; label: string; hint?: string; count: number; questions: number; color: string }> = ({ icon, label, hint, count, questions, color }) => (
  <div className="sub-track-card" style={{ ['--track' as any]: color }}>
    <div className="sub-track-icon">{icon}</div>
    <div><span>{label}</span>{hint ? <em className="sub-track-hint">{hint}</em> : null}<strong>{n(count).toLocaleString('fa-IR')}</strong><small>آزمون</small></div>
    <div><strong>{n(questions).toLocaleString('fa-IR')}</strong><small>سوال</small></div>
  </div>
);

const FeatureItem: React.FC<{ icon: React.ReactNode; text: string; highlight?: boolean }> = ({ icon, text, highlight }) => (
  <div className={`sub-feature ${highlight ? 'highlight' : ''}`}>{icon}<span>{text}</span></div>
);

const styles = `
@keyframes subSpin{to{transform:rotate(360deg)}}
@keyframes subFade{from{opacity:0;transform:translateY(12px)}to{opacity:1;transform:translateY(0)}}
.sub-page{max-width:1220px;margin:0 auto;padding:20px;direction:rtl;font-family:'Vazirmatn','IRANSans',sans-serif;color:#0f172a;animation:subFade .35s ease}.sub-loading{min-height:420px;display:flex;align-items:center;justify-content:center;flex-direction:column;color:#64748b}.sub-spin{animation:subSpin .8s linear infinite}.sub-toast{position:sticky;top:10px;z-index:20;display:flex;align-items:center;gap:10px;margin-bottom:14px;padding:13px 16px;border-radius:18px;font-weight:800;box-shadow:0 14px 35px rgba(15,23,42,.12);line-height:1.8}.sub-toast.success{background:#dcfce7;color:#166534;border:1px solid #bbf7d0}.sub-toast.error{background:#fee2e2;color:#991b1b;border:1px solid #fecaca}.sub-hero{position:relative;overflow:hidden;border-radius:14px;padding:24px;background:#fff;border:1px solid #e2e8f0;color:#0f172a;display:grid;grid-template-columns:minmax(0,1fr) 280px;gap:22px;align-items:end;box-shadow:0 1px 2px rgba(15,23,42,.06);margin-bottom:18px}.sub-hero-bg{position:absolute;inset:0;opacity:.16;background:radial-gradient(circle at 12% 82%,#fff 0,transparent 34%),radial-gradient(circle at 86% 18%,#fff 0,transparent 32%)}.sub-hero-main,.sub-hero-card{position:relative;z-index:1}.sub-kicker{display:inline-flex;align-items:center;gap:8px;background:#eff6ff;border:1px solid #dbeafe;color:#1e40af;border-radius:999px;padding:7px 12px;font-size:.8rem;font-weight:700}.sub-hero h1{margin:14px 0 8px;font-size:2rem;font-weight:950;line-height:1.45}.sub-hero p{margin:0;color:#64748b;line-height:1.9}.sub-hero-card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:18px}.sub-hero-card span,.sub-hero-card small{display:block;opacity:.78}.sub-hero-card strong{display:block;margin:7px 0;font-size:1.35rem}.sub-overview{display:grid;grid-template-columns:1fr;gap:14px;margin-bottom:22px}.sub-current-card,.sub-section{background:#fff;border:1px solid #e2e8f0;border-radius:26px;box-shadow:0 12px 32px rgba(15,23,42,.06)}.sub-current-card{display:flex;align-items:center;gap:14px;padding:18px;border-right:5px solid var(--accent)}.sub-current-icon,.sub-plan-icon,.sub-usage-top div,.sub-track-icon,.sub-mini-stat div{display:flex;align-items:center;justify-content:center}.sub-current-icon{width:56px;height:56px;border-radius:18px;background:color-mix(in srgb,var(--accent) 13%,white);color:var(--accent);font-size:1.6rem;flex:0 0 auto}.sub-current-info{min-width:0;flex:1}.sub-current-info span,.sub-eyebrow{font-size:.76rem;color:#64748b;font-weight:900}.sub-current-info h2{margin:3px 0;font-size:1.18rem}.sub-current-info p{margin:0;color:#64748b;font-size:.82rem;line-height:1.8}.sub-cancel{border:0;background:#fff1f2;color:#e11d48;border-radius:14px;padding:10px 13px;font-family:inherit;font-weight:900;display:flex;align-items:center;gap:6px;cursor:pointer}.sub-section{padding:20px;margin-bottom:22px}.sub-section-head{display:flex;justify-content:space-between;align-items:flex-start;gap:14px;margin-bottom:16px}.sub-section-head h2{display:flex;align-items:center;gap:9px;margin:3px 0 0;font-size:1.15rem}.sub-section-head p{margin:0;color:#64748b;line-height:1.8;font-size:.82rem;max-width:430px}.sub-usage-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}.sub-usage-card{border:1px solid #e2e8f0;border-radius:22px;padding:16px;background:linear-gradient(180deg,#fff,#f8fafc)}.sub-usage-top{display:flex;align-items:center;gap:10px;margin-bottom:12px}.sub-usage-top div{width:42px;height:42px;border-radius:15px;background:color-mix(in srgb,var(--usage) 13%,white);color:var(--usage);font-size:1.15rem}.sub-usage-top span{font-size:.8rem;color:#64748b;font-weight:900}.sub-usage-num{display:flex;align-items:baseline;gap:5px;flex-wrap:wrap}.sub-usage-num strong{font-size:1.35rem;color:#0f172a}.sub-usage-num span{color:#94a3b8;font-size:.78rem}.sub-progress{height:8px;background:#e2e8f0;border-radius:999px;margin:10px 0 6px;overflow:hidden}.sub-progress i{display:block;width:var(--percent);height:100%;border-radius:inherit;background:var(--bar);transition:width .4s ease}.sub-usage-card small{color:#94a3b8;font-size:.72rem}.sub-usage-card.cap .sub-progress{display:none}.sub-tracking{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px;margin-bottom:22px}.sub-track-card{display:grid;grid-template-columns:54px 1fr 1fr;align-items:center;gap:12px;background:#fff;border:1px solid #e2e8f0;border-radius:24px;padding:16px;box-shadow:0 12px 32px rgba(15,23,42,.05)}.sub-track-icon{width:54px;height:54px;border-radius:18px;background:color-mix(in srgb,var(--track) 13%,white);color:var(--track);font-size:1.35rem}.sub-track-card span{display:block;color:#64748b;font-size:.78rem;font-weight:900}.sub-track-hint{display:block;font-style:normal;color:#94a3b8;font-size:.7rem;font-weight:700;margin:2px 0 4px;line-height:1.6}.sub-track-card strong{display:block;color:var(--track);font-size:1.45rem}.sub-track-card small{color:#94a3b8;font-size:.72rem}.sub-count{background:#f1f5f9;color:#64748b;border-radius:999px;padding:6px 12px;font-weight:900;font-size:.78rem}.sub-plans-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:18px;align-items:stretch}.sub-plan{position:relative;display:flex;flex-direction:column;border:1px solid #e2e8f0;border-radius:28px;padding:18px;background:#fff;box-shadow:0 10px 30px rgba(15,23,42,.06);transition:transform .2s ease,box-shadow .2s ease,border-color .2s ease}.sub-plan:hover{transform:translateY(-3px);box-shadow:0 18px 44px rgba(15,23,42,.11)}.sub-plan.current{border-color:var(--plan);box-shadow:0 0 0 3px color-mix(in srgb,var(--plan) 12%,transparent),0 18px 44px rgba(15,23,42,.08)}.sub-current-badge{position:absolute;top:-12px;right:20px;display:flex;align-items:center;gap:5px;background:var(--plan);color:white;border-radius:999px;padding:5px 12px;font-size:.72rem;font-weight:950}.sub-plan-top{display:flex;align-items:flex-start;gap:12px;min-height:74px}.sub-plan-icon{width:50px;height:50px;border-radius:17px;background:color-mix(in srgb,var(--plan) 13%,white);color:var(--plan);font-size:1.35rem;flex:0 0 auto}.sub-plan h3{margin:2px 0 4px;font-size:1.16rem}.sub-plan p{margin:0;color:#64748b;line-height:1.7;font-size:.78rem}.sub-price{text-align:center;background:linear-gradient(135deg,#f8fafc,#f5f3ff);border-radius:22px;padding:14px;margin:14px 0}.sub-price strong{display:block;color:#1e3a8a;font-size:1.7rem;font-weight:950}.sub-price span{color:#64748b;font-size:.78rem}.sub-duration-tabs{display:grid;grid-template-columns:repeat(3,1fr);gap:7px;margin-bottom:14px}.sub-duration-tabs button{border:0;border-radius:14px;background:#f1f5f9;color:#475569;padding:9px 6px;font-family:inherit;font-weight:900;cursor:pointer;min-width:0}.sub-duration-tabs button.active{background:var(--plan);color:white}.sub-duration-tabs span,.sub-duration-tabs small{display:block}.sub-duration-tabs small{font-size:.62rem;opacity:.82;margin-top:2px}.sub-features{display:flex;flex-direction:column;gap:8px;flex:1;margin-bottom:16px}.sub-feature{display:flex;align-items:center;gap:8px;color:#475569;font-size:.8rem;line-height:1.7}.sub-feature svg{color:#64748b;flex:0 0 auto}.sub-feature.highlight{font-weight:900;color:#166534}.sub-feature.highlight svg{color:#10b981}.sub-buy{border:0;border-radius:18px;background:linear-gradient(135deg,var(--plan),#1e40af);color:white;min-height:48px;font-family:inherit;font-weight:950;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer;box-shadow:0 12px 26px color-mix(in srgb,var(--plan) 24%,transparent)}.sub-buy.disabled,.sub-buy:disabled{background:#e2e8f0;color:#64748b;box-shadow:none;cursor:not-allowed}.sub-empty{padding:46px 20px;text-align:center;color:#94a3b8}.sub-empty svg{font-size:2.5rem}.sub-empty h3{color:#334155}.sub-empty.small{padding:26px}.sub-billing-card{margin-bottom:22px;overflow:hidden}.sub-billing-head{width:100%;border:0;background:#fff;padding:18px 20px;display:flex;align-items:center;justify-content:space-between;font-family:inherit;font-weight:950;color:#0f172a;cursor:pointer}.sub-billing-head span{display:flex;align-items:center;gap:9px}.sub-billing-body{border-top:1px solid #e2e8f0;padding:14px 18px}.sub-billing-row{display:flex;justify-content:space-between;gap:12px;align-items:center;padding:13px 0;border-bottom:1px solid #f1f5f9}.sub-billing-row:last-child{border-bottom:0}.sub-billing-row strong{display:block}.sub-billing-row span{display:block;color:#94a3b8;font-size:.74rem;margin-top:4px}.sub-billing-left{text-align:left}.sub-billing-left b{display:block}.sub-billing-left small{display:inline-block;margin-top:5px;border-radius:999px;padding:3px 9px;font-weight:900;font-size:.7rem}.sub-billing-left small.success{background:#dcfce7;color:#166534}.sub-billing-left small.pending{background:#fef3c7;color:#92400e}.sub-billing-left small.failed{background:#fee2e2;color:#991b1b}.sub-modal-overlay{position:fixed;inset:0;background:rgba(15,23,42,.58);z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(7px)}.sub-modal{background:#fff;border-radius:28px;padding:26px;width:min(430px,100%);text-align:center;box-shadow:0 24px 70px rgba(0,0,0,.22)}.sub-modal-icon{width:62px;height:62px;border-radius:22px;background:#fff1f2;color:#e11d48;display:flex;align-items:center;justify-content:center;margin:0 auto 12px;font-size:1.8rem}.sub-modal h3{margin:0 0 8px}.sub-modal p{margin:0;color:#64748b;line-height:1.9}.sub-modal-actions{display:grid;grid-template-columns:1fr 1fr;gap:10px;margin-top:20px}.sub-modal-actions button{border:0;border-radius:16px;padding:12px;font-family:inherit;font-weight:950;cursor:pointer}.sub-modal-actions .secondary{background:#f1f5f9;color:#475569}.sub-modal-actions .danger{background:#ef4444;color:#fff;display:flex;align-items:center;justify-content:center;gap:8px}
@media(max-width:1100px){.sub-overview{grid-template-columns:1fr 1fr}.sub-current-card{grid-column:1/-1}.sub-usage-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.sub-plans-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:760px){.sub-page{padding:10px}.sub-hero{grid-template-columns:1fr;border-radius:24px;padding:22px}.sub-hero h1{font-size:1.42rem}.sub-overview{grid-template-columns:1fr}.sub-current-card{align-items:flex-start;flex-wrap:wrap}.sub-cancel{width:100%;justify-content:center}.sub-section{padding:15px;border-radius:22px}.sub-section-head{flex-direction:column}.sub-section-head p{font-size:.78rem}.sub-usage-grid,.sub-tracking,.sub-plans-grid{grid-template-columns:1fr}.sub-plan{border-radius:24px;padding:15px}.sub-price strong{font-size:1.42rem}.sub-duration-tabs{gap:5px}.sub-duration-tabs button{font-size:.74rem;padding:8px 3px}.sub-track-card{grid-template-columns:46px 1fr 1fr}.sub-track-icon{width:46px;height:46px}.sub-billing-row{align-items:flex-start;flex-direction:column}.sub-billing-left{text-align:right}.sub-toast{position:relative;top:0;font-size:.82rem}.sub-modal-actions{grid-template-columns:1fr}}
@media(max-width:380px){.sub-hero{padding:18px}.sub-plan-top{flex-direction:column}.sub-current-card{padding:14px}.sub-usage-card{padding:13px}.sub-hero-card strong{font-size:1.12rem}}
`;

export default SubscriptionPage;
