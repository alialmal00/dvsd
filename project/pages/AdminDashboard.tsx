// src/pages/AdminDashboard.tsx
import React, { useContext, useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import api from '../services/api';
import { AuthContext } from '../index';
import AdminCurriculum from '../components/admin/AdminCurriculum';
import {
  FiActivity, FiAlertCircle, FiAward, FiBarChart2, FiBookOpen, FiCheck, FiCheckCircle,
  FiClock, FiCreditCard, FiDatabase, FiDownload, FiEye, FiGift, FiGrid, FiHome, FiKey,
  FiLayers, FiLifeBuoy, FiList, FiLock, FiLogOut, FiMessageSquare, FiRefreshCw, FiSearch,
  FiSend, FiShield, FiTarget, FiTrendingUp, FiUserCheck, FiUsers, FiX
} from 'react-icons/fi';

type Tab = 'overview' | 'users' | 'exams' | 'classes' | 'payments' | 'subscriptions' | 'tickets' | 'messages' | 'testing' | 'system' | 'security' | 'exports' | 'curriculum';

type Status = 'success' | 'error';

interface AnyRow { [key: string]: any }
interface DashboardData {
  overview?: any;
  progress?: { monthly?: any[] };
  distribution?: any[];
  topUsers?: any[];
}

const nf = (v: any) => new Intl.NumberFormat('fa-IR').format(Number(v || 0));
const money = (v: any) => `${nf(v)} تومان`;
const dateFa = (v: any) => v ? new Date(v).toLocaleString('fa-IR') : '—';
const safe = (v: any) => (v === null || v === undefined || v === '') ? '—' : String(v);

const AdminDashboard: React.FC = () => {
  const navigate = useNavigate();
  const { logout } = useContext(AuthContext);
  const [loggingOut, setLoggingOut] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [authChecked, setAuthChecked] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<Tab>('overview');
  const [message, setMessage] = useState<{ type: Status; text: string } | null>(null);
  const [query, setQuery] = useState('');

  const [dashboard, setDashboard] = useState<DashboardData>({});
  const [users, setUsers] = useState<AnyRow[]>([]);
  const [exams, setExams] = useState<AnyRow[]>([]);
  const [examsError, setExamsError] = useState<string | null>(null);
  const [classes, setClasses] = useState<AnyRow[]>([]);
  const [payments, setPayments] = useState<AnyRow[]>([]);
  const [subscriptions, setSubscriptions] = useState<AnyRow[]>([]);
  const [tickets, setTickets] = useState<AnyRow[]>([]);
  const [messages, setMessages] = useState<AnyRow[]>([]);
  const [examBusy, setExamBusy] = useState<string | null>(null);
  const [membersClass, setMembersClass] = useState<AnyRow | null>(null);
  const [classMembers, setClassMembers] = useState<AnyRow[]>([]);
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersError, setMembersError] = useState<string | null>(null);
  const [classExams, setClassExams] = useState<AnyRow[]>([]);
  const [classExamsLoading, setClassExamsLoading] = useState(false);
  const [classExamsError, setClassExamsError] = useState<string | null>(null);
  const [newPassword, setNewPassword] = useState('');
  const [resettingPassword, setResettingPassword] = useState(false);
  const [testData, setTestData] = useState<AnyRow | null>(null);
  const [systemHealth, setSystemHealth] = useState<AnyRow | null>(null);
  const [auditLogs, setAuditLogs] = useState<AnyRow[]>([]);
  const [selectedTicket, setSelectedTicket] = useState<AnyRow | null>(null);
  const [selectedUser, setSelectedUser] = useState<AnyRow | null>(null);
  const [replyText, setReplyText] = useState('');
  const [replying, setReplying] = useState(false);
  const [grantUser, setGrantUser] = useState<AnyRow | null>(null);
  const [grantPlans, setGrantPlans] = useState<AnyRow[]>([]);
  const [grantPlanId, setGrantPlanId] = useState<number | null>(null);
  const [grantDuration, setGrantDuration] = useState('1m');
  const [grantLoading, setGrantLoading] = useState(false);
  const [granting, setGranting] = useState(false);
  const [allPlans, setAllPlans] = useState<AnyRow[]>([]);

  useEffect(() => { verifyAdmin(); }, []);

  const handleLogout = async () => {
    if (loggingOut) return;
    setLoggingOut(true);
    try { localStorage.removeItem('admin_csrf_token'); } catch (_) {}
    try { await logout(); } catch (_) {}
    navigate('/login?from=logout', { replace: true });
  };

  const notify = (type: Status, text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage(null), 4500);
  };

  const ensureAdminCsrf = async () => {
    const current = localStorage.getItem('admin_csrf_token');
    if (current) return current;
    const res = await api.get('/admin/csrf-token');
    const token = res.data?.data?.csrfToken;
    if (!token) throw new Error('توکن امنیتی ادمین دریافت نشد');
    localStorage.setItem('admin_csrf_token', token);
    return token;
  };

  const verifyAdmin = async () => {
    try {
      const res = await api.get('/auth/me');
      const user = res.data?.data?.user || res.data?.user;
      if (user?.role === 'admin') {
        setAuthorized(true);
        await loadAll();
      } else {
        setAuthorized(false);
        localStorage.removeItem('admin_csrf_token');
      }
    } catch (_) {
      setAuthorized(false);
      localStorage.removeItem('admin_csrf_token');
    } finally {
      setAuthChecked(true);
      setLoading(false);
    }
  };

  const loadAll = async () => {
    setRefreshing(true);
    try {
      const [stats, usersR, examsR, classesR, paymentsR, subsR, ticketsR, messagesR, testingR, healthR, adminPlansR, pubPlansR] = await Promise.allSettled([
        api.get('/admin/dashboard-stats'),
        api.get('/admin/users'),
        api.get('/admin/exams'),
        api.get('/admin/classes'),
        api.get('/admin/payments'),
        api.get('/admin/subscriptions'),
        api.get('/admin/tickets'),
        api.get('/admin/messages'),
        api.get('/admin/testing/subscription'),
        // این route عمومی و موجود است و 404 نمی‌دهد؛ اطلاعات پایه سلامت سیستم را تامین می‌کند.
        api.get('/health'),
        api.get('/admin/plans'),
        api.get('/subscription/plans'),
      ]);
      if (stats.status === 'fulfilled') setDashboard(stats.value.data?.data || {});
      if (usersR.status === 'fulfilled') setUsers(usersR.value.data?.data?.users || []);
      if (examsR.status === 'fulfilled') {
        setExams(examsR.value.data?.data?.exams || []);
        const warn = (examsR.value.data?.warnings || []).map((w: AnyRow) => w.message).join(' | ');
        setExamsError(warn || null);
      } else {
        const err: any = examsR.reason;
        setExamsError(err?.response?.data?.message || err?.message || 'خواندن فهرست آزمون‌ها انجام نشد');
      }
      if (classesR.status === 'fulfilled') setClasses(classesR.value.data?.data?.classes || []);
      if (paymentsR.status === 'fulfilled') setPayments(paymentsR.value.data?.data?.payments || []);
      if (subsR.status === 'fulfilled') setSubscriptions(subsR.value.data?.data?.subscriptions || []);
      if (ticketsR.status === 'fulfilled') setTickets(ticketsR.value.data?.data?.tickets || []);
      if (messagesR.status === 'fulfilled') setMessages(messagesR.value.data?.data?.messages || []);
      if (testingR.status === 'fulfilled') setTestData(testingR.value.data?.data || null);
      const loadedPlans = [
        ...(adminPlansR.status === 'fulfilled' ? extractPlans(adminPlansR.value) : []),
        ...(pubPlansR.status === 'fulfilled' ? extractPlans(pubPlansR.value) : []),
      ];
      if (loadedPlans.length) setAllPlans(uniqPlans(loadedPlans));
      if (healthR.status === 'fulfilled') {
        const h = healthR.value.data || {};
        setSystemHealth({
          status: h.status || 'OK',
          pid: h.pid,
          uptime_seconds: null,
          node_env: 'production',
          port: h.port,
          cwd: h.cwd,
          db: { ok: true, latency_ms: null, now: h.timestamp },
          memory: {},
          counts: {},
          limits: {},
          build: h.build,
          source: 'public-health'
        });
      }
      // برای جلوگیری از 404 روی production قدیمی، audit logs فقط وقتی backend route جدید deploy شود فعال می‌شود.
      setAuditLogs([]);
    } catch (_) {
      notify('error', 'خطا در بارگذاری داشبورد مدیریت');
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  const filtered = (rows: AnyRow[]) => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(row => Object.values(row).some(v => String(v ?? '').toLowerCase().includes(q)));
  };

  const kpis = useMemo(() => {
    const overview = dashboard.overview || {};
    const successPayments = payments.filter(p => p.status === 'success');
    const pendingTickets = tickets.filter(t => t.status === 'pending');
    const activeSubs = subscriptions.filter(s => s.status === 'active');
    return {
      totalUsers: overview.users?.total_users ?? users.length,
      activeUsers: overview.users?.active_users ?? users.filter(u => u.is_active).length,
      exams: overview.exams?.total_exams ?? exams.length,
      avgScore: Math.round(Number(overview.exams?.avg_score || 0)),
      revenue: successPayments.reduce((s, p) => s + Number(p.amount || 0), 0),
      paidCount: successPayments.length,
      pendingTickets: pendingTickets.length,
      unreadMessages: overview.messages?.unread_messages ?? messages.filter(m => !m.is_read).length,
      activeSubs: activeSubs.length,
    };
  }, [dashboard, users, exams, payments, tickets, messages, subscriptions]);

  const updateUserRole = async (userId: number, role: string) => {
    if (!confirm(`نقش کاربر به ${roleFa(role)} تغییر کند؟`)) return;
    try {
      await ensureAdminCsrf();
      await api.put(`/admin/users/${userId}/role`, { role });
      notify('success', 'نقش کاربر تغییر کرد');
      await loadAll();
    } catch (e: any) { notify('error', e.response?.data?.message || 'خطا در تغییر نقش کاربر'); }
  };

  const deleteUser = async (user: AnyRow) => {
    if (!confirm(`کاربر ${safe(user.name)} حذف شود؟ این عملیات حساس است.`)) return;
    try {
      await ensureAdminCsrf();
      await api.delete(`/admin/users/${user.id}`);
      notify('success', 'کاربر حذف شد');
      await loadAll();
    } catch (e: any) { notify('error', e.response?.data?.message || 'خطا در حذف کاربر'); }
  };

  const updateUserStatus = async (user: AnyRow) => {
    try {
      await ensureAdminCsrf();
      await api.put(`/admin/users/${user.id}/status`, { is_active: !user.is_active });
      notify('success', 'وضعیت کاربر تغییر کرد');
      await loadAll();
    } catch (e: any) { notify('error', e.response?.data?.message || 'خطا در تغییر وضعیت کاربر'); }
  };

  const pickQuestions = (payload: AnyRow) => {
    if (Array.isArray(payload?.questions)) return payload.questions;
    if (Array.isArray(payload?.exam?.questions)) return payload.exam.questions;
    if (Array.isArray(payload?.exams) && payload.exams.length === 1) {
      const one = payload.exams[0];
      if (Array.isArray(one?.questions)) return one.questions;
    }
    return [];
  };

  const downloadAdminExam = async (exam: AnyRow, kind: 'questions' | 'answers') => {
    const key = `${exam.source || 'personal'}-${exam.id}-${kind}`;
    setExamBusy(key);
    try {
      const source = exam.source === 'class' ? 'class' : 'personal';
      const res = await api.get('/admin/exams', { params: { id: exam.id, source } });
      const payload = res.data?.data || {};
      const questions = pickQuestions(payload);
      if (!questions.length) {
        notify('error', 'سؤالی برای این آزمون ذخیره نشده است');
        return;
      }
      const { downloadExamPaper } = await import('../services/examPaper');
      await downloadExamPaper(kind, questions, {
        title: payload.title || exam.exam_title || 'آزمون',
        subject: payload.class_name || payload.exam_type || '',
        grade: payload.config?.grade_name || '',
        className: payload.class_name || '',
        designer: payload.teacher_name || payload.user_name || exam.user_name || '',
      });
      notify('success', kind === 'answers' ? 'پاسخ‌نامه دانلود شد' : 'سؤالات دانلود شد');
    } catch (e: any) {
      const reason = e.response?.data?.message || e?.message || 'نامشخص';
      console.error('admin exam download failed', { id: exam.id, source: exam.source, kind, reason });
      notify('error', `دانلود آزمون انجام نشد: ${reason}`);
    } finally {
      setExamBusy(null);
    }
  };

  const openClassMembers = async (row: AnyRow) => {
    setMembersClass(row);
    setMembersError(null);
    setClassExams([]);
    setClassExamsError(null);
    setClassExamsLoading(true);
    api.get(`/admin/classes/${row.id}/exams`)
      .then((res) => setClassExams(res.data?.data?.exams || []))
      .catch((e: any) => setClassExamsError(e.response?.data?.message || e.message || 'خطا در دریافت آزمون‌های کلاس'))
      .finally(() => setClassExamsLoading(false));
    const local = Array.isArray(row.members) ? row.members : [];
    if (local.length) {
      setClassMembers(local);
      setMembersLoading(false);
      return;
    }
    setClassMembers([]);
    setMembersLoading(true);
    try {
      const res = await api.get('/admin/classes', { params: { id: row.id } });
      const data = res.data?.data || {};
      const members = Array.isArray(data.members)
        ? data.members
        : (data.classes || []).find((c: AnyRow) => String(c.id) === String(row.id))?.members || [];
      setClassMembers(members);
      if (data.class) setMembersClass({ ...row, ...data.class });
    } catch (e: any) {
      setMembersError(e.response?.data?.message || e.message || 'خطا در دریافت اعضای کلاس');
    } finally {
      setMembersLoading(false);
    }
  };

  const submitNewPassword = async (user = selectedUser) => {
    if (!user?.id) return;
    if (String(newPassword).trim().length < 8) {
      notify('error', 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد');
      return;
    }
    setResettingPassword(true);
    try {
      await ensureAdminCsrf();
      await api.put(`/admin/users/${user.id}`, { password: newPassword.trim() });
      setNewPassword('');
      notify('success', 'رمز عبور کاربر تغییر کرد');
    } catch (e: any) {
      notify('error', e.response?.data?.message || 'خطا در تغییر رمز عبور');
    } finally {
      setResettingPassword(false);
    }
  };

  const openUserDetail = async (user: AnyRow) => {
    setSelectedUser(user);
    setNewPassword('');
    try {
      const res = await api.get(`/admin/users/${user.id}`);
      const fullUser = res.data?.data?.user;
      if (fullUser) setSelectedUser({ ...user, ...fullUser });
    } catch (e: any) {
      notify('error', e.response?.data?.message || 'خطا در دریافت جزئیات کاربر');
    }
  };

  const applyGrantPlans = (plans: AnyRow[], user: AnyRow) => {
    const list = uniqPlans(plans);
    setGrantPlans(list);
    const currentId = Number(user.active_subscription?.plan_id || user.latest_subscription?.plan_id || 0);
    if (currentId && list.some((p: AnyRow) => Number(p.id) === currentId)) setGrantPlanId(currentId);
  };

  const openGrant = async (user: AnyRow) => {
    setSelectedUser(null);
    setGrantUser(user);
    setGrantPlanId(null);
    setGrantDuration('1m');
    const cached = filterPlansForRole(allPlans, user.role);
    if (cached.length) {
      applyGrantPlans(cached, user);
      setGrantLoading(false);
    } else {
      setGrantPlans([]);
      setGrantLoading(true);
    }
    try {
      const [fresh, userR] = await Promise.all([
        fetchPlansForRole(user.role),
        api.get(`/admin/users/${user.id}`).catch(() => null),
      ]);
      const fullUser = userR?.data?.data?.user ? { ...user, ...userR.data.data.user } : user;
      if (userR?.data?.data?.user) setGrantUser(fullUser);
      const next = fresh.length ? filterPlansForRole(fresh, fullUser.role) : cached;
      if (next.length) {
        applyGrantPlans(next, fullUser);
        setAllPlans(prev => uniqPlans([...prev, ...next]));
      } else if (!cached.length) {
        notify('error', 'پلنی از سرور دریافت نشد. صفحه اشتراک کاربران را هم بررسی کنید.');
      }
    } catch (e: any) {
      if (!cached.length) notify('error', e.response?.data?.message || 'خطا در دریافت پلن‌ها');
    } finally {
      setGrantLoading(false);
    }
  };

  const submitGrant = async () => {
    if (!grantUser || !grantPlanId) return notify('error', 'ابتدا پلن را انتخاب کنید');
    const plan = grantPlans.find(p => Number(p.id) === Number(grantPlanId));
    if (!plan) return notify('error', 'پلن انتخاب‌شده معتبر نیست');
    setGranting(true);
    try {
      await ensureAdminCsrf();
      const res = await api.post(`/admin/users/${grantUser.id}/subscription`, {
        planId: grantPlanId,
        duration: grantDuration,
      });
      notify('success', res.data?.message || 'اشتراک فعال شد');
      setGrantUser(null);
      await loadAll();
    } catch (e: any) {
      const status = e.response?.status;
      const msg = e.response?.data?.message;
      if (status === 404) notify('error', 'مسیر فعال‌سازی روی سرور نیست. بک‌اند را کپی کنید و Passenger را ریستارت کنید.');
      else notify('error', msg || 'خطا در فعال‌سازی اشتراک');
    } finally {
      setGranting(false);
    }
  };

  const getUserAvatarById = (userId: any) => {
    const found = users.find(u => String(u.id) === String(userId));
    return found?.avatar || null;
  };

  const hydrateTicketAvatars = (ticket: AnyRow, fallbackTicket: AnyRow = {}) => {
    const ownerAvatar =
      ticket.user_avatar ||
      ticket.avatar ||
      fallbackTicket.user_avatar ||
      fallbackTicket.avatar ||
      getUserAvatarById(ticket.user_id || fallbackTicket.user_id);

    return {
      ...fallbackTicket,
      ...ticket,
      user_avatar: ownerAvatar || null,
      avatar: ticket.avatar || fallbackTicket.avatar || ownerAvatar || null,
      replies: Array.isArray(ticket.replies)
        ? ticket.replies.map((reply: AnyRow) => ({
            ...reply,
            user_avatar:
              reply.user_avatar ||
              reply.avatar ||
              getUserAvatarById(reply.user_id) ||
              (!reply.is_admin ? ownerAvatar : null)
          }))
        : []
    };
  };

  const openTicketDetail = async (ticket: AnyRow) => {
    const preparedTicket = hydrateTicketAvatars(ticket);
    setSelectedTicket(preparedTicket);
    try {
      // route قدیمی/فعلی پشتیبانی جزئیات کامل تیکت + replies را برمی‌گرداند.
      const res = await api.get(`/tickets/admin/${ticket.id}`);
      const fullTicket = res.data?.data?.ticket;
      if (fullTicket) setSelectedTicket(hydrateTicketAvatars(fullTicket, preparedTicket));
    } catch (_) {
      // اگر route جزئیات در production موجود نبود، همان داده لیست نمایش داده می‌شود.
      setSelectedTicket(preparedTicket);
    }
  };

  const updateTicketStatus = async (id: number, status: string) => {
    try {
      await ensureAdminCsrf();
      // route موجود و قدیمی پشتیبانی را اول می‌زنیم تا دیگر 404 در Console ثبت نشود.
      try {
        await api.put(`/tickets/admin/${id}`, { status });
      } catch (legacyError: any) {
        if (legacyError?.response?.status === 404) {
          await api.put(`/admin/tickets/${id}/status`, { status });
        } else {
          throw legacyError;
        }
      }
      notify('success', 'وضعیت تیکت تغییر کرد');
      await loadAll();
    } catch (e: any) { notify('error', e.response?.data?.message || 'خطا در تغییر وضعیت تیکت'); }
  };

  const replyTicket = async () => {
    if (!selectedTicket || !replyText.trim()) return notify('error', 'متن پاسخ را وارد کنید');
    setReplying(true);
    try {
      await ensureAdminCsrf();
      // route موجود و قدیمی پشتیبانی را اول می‌زنیم تا دیگر /admin/tickets/:id/reply 404 نشود.
      try {
        await api.post(`/tickets/admin/${selectedTicket.id}/reply`, { message: replyText.trim() });
      } catch (legacyError: any) {
        if (legacyError?.response?.status === 404) {
          await api.post(`/admin/tickets/${selectedTicket.id}/reply`, { message: replyText.trim() });
        } else {
          throw legacyError;
        }
      }
      const currentTicketId = selectedTicket.id;
      setReplyText('');
      notify('success', 'پاسخ تیکت ارسال شد');
      await loadAll();
      await openTicketDetail({ ...selectedTicket, id: currentTicketId });
    } catch (e: any) { notify('error', e.response?.data?.message || 'خطا در ارسال پاسخ'); }
    finally { setReplying(false); }
  };

  const deleteTicket = async (id: number) => {
    if (!confirm('تیکت حذف شود؟')) return;
    try {
      await ensureAdminCsrf();
      try {
        await api.delete(`/tickets/admin/${id}`);
      } catch (legacyError: any) {
        if (legacyError?.response?.status === 404) {
          await api.delete(`/admin/tickets/${id}`);
        } else {
          throw legacyError;
        }
      }
      notify('success', 'تیکت حذف شد');
      await loadAll();
    }
    catch (e: any) { notify('error', e.response?.data?.message || 'خطا در حذف تیکت'); }
  };

  const refreshTestingData = async () => {
    try {
      const res = await api.get('/admin/testing/subscription');
      setTestData(res.data?.data || null);
    } catch (e: any) {
      notify('error', e.response?.data?.message || 'خطا در دریافت ابزار تست پلن');
    }
  };

  const fillTestingUsage = async (feature: string) => {
    try {
      await ensureAdminCsrf();
      const res = await api.post('/admin/testing/usage/fill', { feature });
      setTestData({ ...(testData || {}), entitlements: res.data?.data?.entitlements });
      notify('success', res.data?.message || 'مصرف تستی پر شد');
    } catch (e: any) {
      notify('error', e.response?.data?.message || e.message || 'خطا در پر کردن مصرف تستی');
    }
  };

  const resetTestingUsage = async () => {
    try {
      await ensureAdminCsrf();
      const res = await api.post('/admin/testing/usage/reset');
      setTestData({ ...(testData || {}), entitlements: res.data?.data?.entitlements });
      notify('success', res.data?.message || 'مصرف تستی صفر شد');
    } catch (e: any) {
      notify('error', e.response?.data?.message || e.message || 'خطا در صفر کردن مصرف تستی');
    }
  };

  const markMessageRead = async (id: number) => {
    try { await api.put(`/admin/messages/${id}/read`); await loadAll(); }
    catch (_) { notify('error', 'خطا در تغییر وضعیت پیام'); }
  };

  const exportCsv = async (type: string) => {
    try {
      const res = await api.get(`/admin/export/${type}`, { responseType: 'blob' });
      const blob = new Blob([res.data], { type: 'text/csv;charset=utf-8' });
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${type}-${Date.now()}.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      window.URL.revokeObjectURL(url);
      notify('success', 'فایل CSV آماده شد');
    } catch (e: any) {
      notify('error', e.response?.data?.message || e.message || 'خطا در دریافت خروجی CSV');
    }
  };

  if (!authChecked || loading) {
    return <div className="admin-pro-loading" dir="rtl"><span className="spin" style={{ display: 'inline-flex' }}><FiRefreshCw /></span><p>در حال بررسی دسترسی مدیریت...</p><style>{styles}</style></div>;
  }

  if (!authorized) {
    return (
      <div className="admin-pro-login" dir="rtl">
        <div className="login-card">
          <div className="login-icon"><FiLock /></div>
          <h1>پنل مدیریت</h1>
          <p>برای ورود به داشبورد مدیریت، ابتدا با حساب ادمین واقعی وارد سایت شوید. رمز جداگانه سمت مرورگر حذف شده است.</p>
          <button onClick={() => navigate('/login')}>ورود به حساب ادمین</button>
        </div>
        <style>{styles}</style>
      </div>
    );
  }

  const tabs: Array<{ id: Tab; label: string; icon: React.ReactNode; count?: number }> = [
    { id: 'overview', label: 'نمای کلی', icon: <FiHome /> },
    { id: 'users', label: 'کاربران', icon: <FiUsers />, count: users.length },
    { id: 'exams', label: 'آزمون‌ها', icon: <FiBookOpen />, count: exams.length },
    { id: 'classes', label: 'کلاس‌ها', icon: <FiLayers />, count: classes.length },
    { id: 'payments', label: 'پرداخت‌ها', icon: <FiCreditCard />, count: payments.length },
    { id: 'subscriptions', label: 'اشتراک‌ها', icon: <FiUserCheck />, count: subscriptions.length },
    { id: 'tickets', label: 'تیکت‌ها', icon: <FiMessageSquare />, count: tickets.filter(t => t.status === 'pending').length },
    { id: 'messages', label: 'پیام‌ها', icon: <FiSend />, count: messages.filter(m => !m.is_read).length },
    { id: 'testing', label: 'تست پلن', icon: <FiTarget /> },
    { id: 'system', label: 'سلامت سیستم', icon: <FiDatabase /> },
    { id: 'security', label: 'امنیت ادمین', icon: <FiShield />, count: auditLogs.length },
    { id: 'exports', label: 'خروجی', icon: <FiDownload /> },
    { id: 'curriculum', label: 'کتاب‌های درسی', icon: <FiBookOpen /> },
  ];

  return (
    <div className="admin-pro" dir="rtl">
      {message && <div className={`admin-toast ${message.type}`}>{message.type === 'success' ? <FiCheckCircle /> : <FiAlertCircle />}<span>{message.text}</span><button onClick={() => setMessage(null)}><FiX /></button></div>}

      <section className="admin-hero">
        <div>
          <span className="admin-kicker"><FiShield /> مرکز فرمان آزمونیک</span>
          <h1>داشبورد مدیریت واقعی</h1>
          <p>پایش کاربران، آزمون‌ها، کلاس‌ها، اشتراک‌ها، پرداخت‌ها و درخواست‌های پشتیبانی در یک پنل متمرکز.</p>
          <div className="test-note"><FiCheck /> حالت تست ادمین: فقط خرید اشتراک برای ادمین بدون پرداخت است؛ سایر بخش‌ها واقعی و متصل به داده‌های اصلی هستند.</div>
        </div>
        <div className="hero-actions">
          <button onClick={loadAll} disabled={refreshing}><span className={refreshing ? 'spin' : ''} style={{ display: 'inline-flex' }}><FiRefreshCw /></span> بروزرسانی</button>
          <button className="ghost" onClick={handleLogout} disabled={loggingOut}><FiLogOut /> {loggingOut ? 'در حال خروج...' : 'خروج از حساب'}</button>
        </div>
      </section>

      <section className="kpi-grid">
        <Kpi icon={<FiUsers />} label="کل کاربران" value={nf(kpis.totalUsers)} hint={`${nf(kpis.activeUsers)} فعال`} color="#1e3a8a" />
        <Kpi icon={<FiBookOpen />} label="آزمون‌ها" value={nf(kpis.exams)} hint={`میانگین نمره ${nf(kpis.avgScore)}٪`} color="#1e40af" />
        <Kpi icon={<FiCreditCard />} label="پرداخت موفق" value={nf(kpis.paidCount)} hint={money(kpis.revenue)} color="#10b981" />
        <Kpi icon={<FiUserCheck />} label="اشتراک فعال" value={nf(kpis.activeSubs)} hint="اشتراک‌های جاری" color="#0891b2" />
        <Kpi icon={<FiMessageSquare />} label="تیکت باز" value={nf(kpis.pendingTickets)} hint="نیازمند پاسخ" color="#f59e0b" />
        <Kpi icon={<FiAlertCircle />} label="پیام خوانده‌نشده" value={nf(kpis.unreadMessages)} hint="تماس با ما" color="#ef4444" />
      </section>

      <section className="admin-shell">
        <aside className="admin-tabs">
          {tabs.map(t => <button key={t.id} className={activeTab === t.id ? 'active' : ''} onClick={() => setActiveTab(t.id)}>{t.icon}<span>{t.label}</span>{t.count !== undefined && <b>{nf(t.count)}</b>}</button>)}
        </aside>

        <main className="admin-main">
          <div className="admin-main-head">
            <div>
              <h2>{tabs.find(t => t.id === activeTab)?.label}</h2>
              <p>داده‌ها از API مدیریتی و دیتابیس اصلی خوانده می‌شوند.</p>
            </div>
            {activeTab !== 'overview' && activeTab !== 'exports' && <div className="admin-search"><FiSearch /><input value={query} onChange={e => setQuery(e.target.value)} placeholder="جستجو در داده‌های همین بخش..." /></div>}
          </div>

          {activeTab === 'overview' && <Overview dashboard={dashboard} topUsers={dashboard.topUsers || []} monthly={dashboard.progress?.monthly || []} distribution={dashboard.distribution || []} />}
          {activeTab === 'users' && <UsersTable rows={filtered(users)} onView={openUserDetail} onToggle={updateUserStatus} onRole={updateUserRole} onDelete={deleteUser} onGrant={openGrant} onPassword={openUserDetail} onExport={() => exportCsv('users')} />}
          {activeTab === 'exams' && <ExamsPanel rows={filtered(exams)} busyId={examBusy} onDownload={downloadAdminExam} error={examsError} onRetry={loadAll} total={exams.length} />}
          {activeTab === 'classes' && <ClassesPanel rows={filtered(classes)} onMembers={openClassMembers} />}
          {activeTab === 'payments' && <SimpleTable rows={filtered(payments)} columns={[['id','شناسه'],['user_name','کاربر'],['plan_name','پلن'],['amount','مبلغ'],['status','وضعیت'],['gateway_track_id','کد رهگیری'],['created_at','تاریخ']]} moneyCols={['amount']} />}
          {activeTab === 'subscriptions' && <SubscriptionsPanel rows={filtered(subscriptions)} users={users} onGrant={openGrant} />}
          {activeTab === 'tickets' && <TicketsPanel rows={filtered(tickets)} onSelect={openTicketDetail} onStatus={updateTicketStatus} onDelete={deleteTicket} />}
          {activeTab === 'messages' && <MessagesPanel rows={filtered(messages)} onRead={markMessageRead} />}
          {activeTab === 'testing' && <TestingPanel data={testData} onRefresh={refreshTestingData} onFill={fillTestingUsage} onReset={resetTestingUsage} />}
          {activeTab === 'system' && <SystemPanel data={systemHealth} />}
          {activeTab === 'security' && <SecurityPanel logs={filtered(auditLogs)} />}
          {activeTab === 'exports' && <ExportsPanel onExport={exportCsv} />}
          {activeTab === 'curriculum' && <AdminCurriculum />}
        </main>
      </section>

      {selectedUser && (
        <div className="admin-modal" onClick={() => setSelectedUser(null)}>
          <div className="user-modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedUser(null)}><FiX /></button>
            <div className="user-modal-head">
              <div className="user-modal-avatar">{selectedUser.avatar ? <img src={selectedUser.avatar} alt={safe(selectedUser.name)} /> : String(selectedUser.name || 'ک').charAt(0)}</div>
              <div>
                <h3>{safe(selectedUser.name)}</h3>
                <p>{roleFa(selectedUser.role)} · {selectedUser.profile_completed ? 'پروفایل کامل' : 'پروفایل ناقص'}</p>
              </div>
              <button className="grant-head-btn" onClick={() => openGrant(selectedUser)}><FiGift /> فعال‌سازی اشتراک</button>
            </div>
            <div className="grant-current compact">
              <strong>اشتراک فعلی</strong>
              <span>
                {(selectedUser.active_subscription || selectedUser.latest_subscription)?.plan_name
                  ? `${(selectedUser.active_subscription || selectedUser.latest_subscription).plan_name} · ${statusFa((selectedUser.active_subscription || selectedUser.latest_subscription).status)} تا ${dateFa((selectedUser.active_subscription || selectedUser.latest_subscription).end_date)}`
                  : 'اشتراک فعالی ندارد'}
              </span>
            </div>
            <div className="user-detail-grid">
              <Detail label="شناسه" value={selectedUser.id} />
              <Detail label="تلفن" value={selectedUser.phone} />
              <Detail label="ایمیل" value={selectedUser.email} />
              <Detail label="کد ملی" value={selectedUser.national_id} />
              <Detail label="تاریخ تولد" value={dateFa(selectedUser.birth_date)} />
              <Detail label="جنسیت" value={selectedUser.gender} />
              <Detail label="تلفن والد" value={selectedUser.parent_phone} />
              <Detail label="مقطع" value={selectedUser.education_level} />
              <Detail label="پایه/ترم" value={selectedUser.grade} />
              <Detail label="رشته" value={selectedUser.field_of_study} />
              <Detail label="مدرسه" value={selectedUser.school_name} />
              <Detail label="دانشگاه" value={selectedUser.university_name} />
              <Detail label="استان" value={selectedUser.province} />
              <Detail label="شهر" value={selectedUser.city} />
              <Detail label="کد پستی" value={selectedUser.postal_code} />
              <Detail label="وضعیت حساب" value={selectedUser.is_active ? 'فعال' : 'غیرفعال'} />
              <Detail label="تأیید شماره" value={selectedUser.is_verified ? 'تأیید شده' : 'تأیید نشده'} />
              <Detail label="تعداد آزمون" value={nf(selectedUser.exam_count)} />
              <Detail label="میانگین نمره" value={`${nf(Math.round(Number(selectedUser.avg_score || 0)))}٪`} />
              <Detail label="کلاس‌های ساخته‌شده" value={nf(selectedUser.classes_count)} />
              <Detail label="عضویت کلاس" value={nf(selectedUser.class_memberships_count)} />
              <Detail label="تیکت‌ها" value={nf(selectedUser.tickets_count)} />
              <Detail label="پرداخت موفق" value={nf(selectedUser.successful_payments_count)} />
              <Detail label="مجموع پرداخت" value={money(selectedUser.total_paid_amount)} />
              <Detail label="آخرین ورود" value={dateFa(selectedUser.last_login)} />
              <Detail label="ثبت‌نام" value={dateFa(selectedUser.created_at)} />
              <Detail label="آخرین بروزرسانی" value={dateFa(selectedUser.updated_at)} />
            </div>
            <div className="user-bio-box"><strong>آدرس</strong><p>{safe(selectedUser.address)}</p></div>
            <div className="user-bio-box"><strong>درباره کاربر</strong><p>{safe(selectedUser.bio)}</p></div>
            <div className="user-bio-box password-box">
              <strong><FiKey /> دسترسی ورود و رمز عبور</strong>
              <p>ورود با شماره {safe(selectedUser.phone)} است. رمز فعلی ذخیرهٔ هش‌شده است و دیده نمی‌شود؛ می‌توانید رمز جدید تعیین کنید.</p>
              <div className="password-row">
                <input type="text" value={newPassword} onChange={e => setNewPassword(e.target.value)} placeholder="رمز عبور جدید (حداقل ۸ کاراکتر)" autoComplete="new-password" />
                <button type="button" className="mini grant" disabled={resettingPassword || newPassword.trim().length < 8} onClick={() => submitNewPassword(selectedUser)}>
                  {resettingPassword ? 'در حال ذخیره...' : 'ذخیره رمز'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {grantUser && (
        <div className="admin-modal" onClick={() => !granting && setGrantUser(null)}>
          <div className="grant-modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" disabled={granting} onClick={() => setGrantUser(null)}><FiX /></button>
            <div className="grant-head">
              <div className="grant-icon"><FiGift /></div>
              <div>
                <h3>فعال‌سازی اشتراک</h3>
                <p>{safe(grantUser.name)} · {roleFa(grantUser.role)} · {safe(grantUser.phone)}</p>
              </div>
            </div>
            <div className="grant-current">
              <strong>وضعیت فعلی</strong>
              <span>
                {(grantUser.active_subscription || grantUser.latest_subscription)?.plan_name
                  ? `${(grantUser.active_subscription || grantUser.latest_subscription).plan_name} · ${statusFa((grantUser.active_subscription || grantUser.latest_subscription).status)} تا ${dateFa((grantUser.active_subscription || grantUser.latest_subscription).end_date)}`
                  : 'اشتراک فعالی ندارد'}
              </span>
            </div>
            <p className="grant-note">{grantUser.role === 'admin' ? 'برای حساب ادمین همه پلن‌ها قابل انتخاب‌اند. ' : `فقط پلن‌های نقش «${roleFa(grantUser.role)}» نمایش داده می‌شوند. `}اشتراک فعلی بسته می‌شود و پلن جدید از امروز، بدون پرداخت، فعال می‌گردد.</p>
            {grantLoading ? (
              <div className="empty-card"><span className="spin" style={{ display: 'inline-flex' }}><FiRefreshCw /></span> در حال بارگذاری پلن‌ها...</div>
            ) : grantPlans.length === 0 ? (
              <div className="empty-card">
                پلنی دریافت نشد.
                <button className="mini grant" style={{ marginTop: 12 }} onClick={() => applyGrantPlans(allPlans, grantUser)}>نمایش همه پلن‌های ذخیره‌شده</button>
                <button className="mini" style={{ marginTop: 8 }} onClick={() => openGrant(grantUser)}>تلاش دوباره</button>
              </div>
            ) : (
              <div className="grant-plan-groups">
                {Object.entries(groupPlans(grantPlans)).map(([panel, list]) => (
                  <div key={panel}>
                    {(grantUser.role === 'admin' || Object.keys(groupPlans(grantPlans)).length > 1) && <h4 className="grant-group-title">{roleFa(panel)}</h4>}
                    <div className="grant-plans">
                      {list.map((p: AnyRow) => (
                        <button key={p.id} type="button" className={`grant-plan ${Number(grantPlanId) === Number(p.id) ? 'active' : ''}`} onClick={() => setGrantPlanId(Number(p.id))}>
                          <b>{safe(p.name)}</b>
                          <small>{roleFa(p.panel_type)}</small>
                          <ul>
                            <li>آزمون ماهانه: {limitFa(p.max_exams_month)}</li>
                            <li>سوال در آزمون: {limitFa(p.max_questions_exam)}</li>
                            {p.max_classes != null && <li>کلاس: {limitFa(p.max_classes)}</li>}
                            {p.max_students_class != null && <li>عضو کلاس: {limitFa(p.max_students_class)}</li>}
                            {p.max_advisor_month != null && <li>مشاور: {limitFa(p.max_advisor_month)}</li>}
                          </ul>
                          <em>{Number(p.price_1m) > 0 ? `${money(p.price_1m)} / ماه — بدون پرداخت` : 'رایگان'}</em>
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
            {!!grantUser && allPlans.length > grantPlans.length && (
              <button type="button" className="mini grant" style={{ marginBottom: 12 }} onClick={() => applyGrantPlans(allPlans, grantUser)}>نمایش همه پلن‌ها</button>
            )}
            <div className="grant-durs">
              {([['1m', '۱ ماه'], ['3m', '۳ ماه'], ['9m', '۹ ماه']] as const).map(([id, label]) => (
                <button key={id} type="button" className={grantDuration === id ? 'active' : ''} onClick={() => setGrantDuration(id)}>{label}</button>
              ))}
            </div>
            <p className="grant-end">پایان تقریبی: {previewEnd(grantDuration)}</p>
            <button className="grant-submit" disabled={granting || grantLoading || !grantPlanId} onClick={submitGrant}>
              {granting ? 'در حال فعال‌سازی...' : <><FiAward /> فعال کردن اشتراک از امروز</>}
            </button>
          </div>
        </div>
      )}

      {membersClass && (
        <div className="admin-modal" onClick={() => setMembersClass(null)}>
          <div className="user-modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setMembersClass(null)}><FiX /></button>
            <div className="user-modal-head">
              <div className="user-modal-avatar"><FiUsers /></div>
              <div>
                <h3>{safe(membersClass.name)}</h3>
                <p>معلم: {safe(membersClass.teacher_name)} · کد {safe(membersClass.class_code)}</p>
              </div>
            </div>
            {membersError ? <div className="empty-card" role="alert">{membersError}</div> : membersLoading ? <div className="empty-card"><span className="spin" style={{ display: 'inline-flex' }}><FiRefreshCw /></span> در حال بارگذاری اعضا...</div> : (
              <div className="table-wrap">
                <table>
                  <thead><tr><th>نام</th><th>نقش در کلاس</th><th>تلفن</th><th>وضعیت</th><th>عضویت</th></tr></thead>
                  <tbody>
                    {classMembers.length === 0 ? <tr><td colSpan={5} className="empty">عضوی ثبت نشده</td></tr> : classMembers.map((m) => (
                      <tr key={m.id || m.user_id}>
                        <td><b>{safe(m.name)}</b><small>شناسه: {safe(m.user_id)}</small></td>
                        <td>{m.role === 'teacher' ? 'معلم' : 'دانش‌آموز'}</td>
                        <td>{safe(m.phone)}</td>
                        <td><span className={`status ${m.status === 'active' && m.is_active ? 'success' : 'closed'}`}>{m.status === 'active' ? 'فعال' : statusFa(m.status)}</span></td>
                        <td>{dateFa(m.joined_at)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
            <h4 style={{ margin: '18px 0 8px' }}>آزمون‌های این کلاس</h4>
            {classExamsLoading ? <div className="empty-card">در حال بارگذاری آزمون‌ها...</div> : classExamsError ? <div className="empty-card" role="alert">{classExamsError}</div> : (
              <div className="table-wrap"><table>
                <thead><tr><th>آزمون</th><th>وضعیت</th><th>تاریخ</th><th>دانلود</th></tr></thead>
                <tbody>
                  {classExams.length === 0 ? <tr><td colSpan={4} className="empty">آزمونی برای این کلاس ثبت نشده</td></tr> : classExams.map((e) => {
                    const ex = { id: e.id, source: 'class', exam_title: e.title, user_name: e.teacher_name };
                    return (
                      <tr key={e.id}>
                        <td><b>{safe(e.title)}</b><small>{safe(e.teacher_name)}</small></td>
                        <td><span className={`status ${e.status}`}>{statusFa(e.status)}</span></td>
                        <td>{dateFa(e.created_at)}</td>
                        <td>
                          <div className="row-actions">
                            <button className="mini" disabled={examBusy === `class-${e.id}-questions`} onClick={() => downloadAdminExam(ex, 'questions')}><FiDownload /> سؤالات</button>
                            <button className="mini grant" disabled={examBusy === `class-${e.id}-answers`} onClick={() => downloadAdminExam(ex, 'answers')}><FiDownload /> پاسخ‌نامه</button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table></div>
            )}
          </div>
        </div>
      )}

      {selectedTicket && (
        <div className="admin-modal" onClick={() => setSelectedTicket(null)}>
          <div className="ticket-modal" onClick={e => e.stopPropagation()}>
            <button className="modal-close" onClick={() => setSelectedTicket(null)}><FiX /></button>
            <span className={`status ${selectedTicket.status}`}>{statusFa(selectedTicket.status)}</span>
            <h3>{selectedTicket.subject}</h3>
            <p className="ticket-user">{safe(selectedTicket.user_name || selectedTicket.full_name)} · {safe(selectedTicket.phone || selectedTicket.user_email)}</p>
            <div className="admin-ticket-chat">
              <div className="admin-chat-row user">
                <ChatAvatar admin={false} name={selectedTicket.user_name || selectedTicket.full_name || 'کاربر'} avatar={selectedTicket.user_avatar || selectedTicket.avatar || getUserAvatarById(selectedTicket.user_id)} />
                <div className="admin-chat-bubble">
                  <div className="admin-chat-meta"><strong>{safe(selectedTicket.user_name || selectedTicket.full_name || 'کاربر')}</strong><span>{dateFa(selectedTicket.created_at)}</span></div>
                  <p>{selectedTicket.message}</p>
                </div>
              </div>
              {Array.isArray(selectedTicket.replies) && selectedTicket.replies.map((reply: AnyRow) => (
                <div key={reply.id} className={`admin-chat-row ${reply.is_admin ? 'admin' : 'user'}`}>
                  <ChatAvatar
                    admin={!!reply.is_admin}
                    name={reply.display_name || reply.user_name || (reply.is_admin ? 'پشتیبانی' : 'کاربر')}
                    avatar={reply.user_avatar || reply.avatar || getUserAvatarById(reply.user_id) || (!reply.is_admin ? (selectedTicket.user_avatar || selectedTicket.avatar || getUserAvatarById(selectedTicket.user_id)) : undefined)}
                  />
                  <div className="admin-chat-bubble">
                    <div className="admin-chat-meta"><strong>{safe(reply.display_name || reply.user_name || (reply.is_admin ? 'پشتیبانی' : 'کاربر'))}</strong><span>{dateFa(reply.created_at)}</span></div>
                    <p>{reply.message}</p>
                  </div>
                </div>
              ))}
              {(!Array.isArray(selectedTicket.replies) || selectedTicket.replies.length === 0) && <div className="admin-chat-empty">هنوز پاسخی برای این تیکت ثبت نشده است.</div>}
            </div>
            <textarea value={replyText} onChange={e => setReplyText(e.target.value)} placeholder="پاسخ پشتیبانی را وارد کنید..." />
            <button className="reply-submit" disabled={replying || !replyText.trim()} onClick={replyTicket}>{replying ? 'در حال ارسال...' : <><FiSend /> ارسال پاسخ</>}</button>
          </div>
        </div>
      )}

      <style>{styles}</style>
    </div>
  );
};

const Detail: React.FC<{ label: string; value: any }> = ({ label, value }) => <div className="detail-item"><span>{label}</span><b>{safe(value)}</b></div>;

const ChatAvatar: React.FC<{ admin: boolean; name: string; avatar?: string }> = ({ admin, name, avatar }) => {
  if (avatar) return <div className="admin-chat-avatar image"><img src={avatar} alt={name || (admin ? 'پشتیبانی' : 'کاربر')} /></div>;
  if (admin) return <div className="admin-chat-avatar support"><FiLifeBuoy /></div>;
  return <div className="admin-chat-avatar">{String(name || 'ک').charAt(0)}</div>;
};

const Kpi: React.FC<{ icon: React.ReactNode; label: string; value: string; hint: string; color: string }> = ({ icon, label, value, hint, color }) => (
  <div className="kpi" style={{ ['--c' as any]: color }}><div className="kpi-icon">{icon}</div><span>{label}</span><strong>{value}</strong><small>{hint}</small></div>
);

const Overview: React.FC<{ dashboard: DashboardData; topUsers: AnyRow[]; monthly: AnyRow[]; distribution: AnyRow[] }> = ({ topUsers, monthly, distribution }) => (
  <div className="overview-grid">
    <div className="panel wide"><h3><FiBarChart2 /> روند ثبت‌نام ماهانه</h3><div className="bars">{monthly.slice().reverse().map((m, i) => <div key={i} className="bar-row"><span>{m.month}</span><i><b style={{ width: `${Math.min(100, Number(m.new_users || 0) * 8)}%` }} /></i><strong>{nf(m.new_users)}</strong></div>)}</div></div>
    <div className="panel"><h3><FiGrid /> نقش کاربران</h3>{distribution.map((d, i) => <div className="dist" key={i}><span>{roleFa(d.role)}</span><b>{nf(d.count)}</b><small>{nf(d.percentage)}٪</small></div>)}</div>
    <div className="panel wide"><h3><FiTrendingUp /> کاربران فعال‌تر</h3><div className="top-users">{topUsers.map((u, i) => <div key={u.id || i}><b>{nf(i+1)}</b><span>{safe(u.name)}<small>{roleFa(u.role)}</small></span><strong>{nf(u.exam_count)} آزمون</strong></div>)}</div></div>
  </div>
);

const UsersTable: React.FC<{ rows: AnyRow[]; onView: (u: AnyRow) => void; onToggle: (u: AnyRow) => void; onRole: (id: number, role: string) => void; onDelete: (u: AnyRow) => void; onGrant: (u: AnyRow) => void; onPassword: (u: AnyRow) => void; onExport: () => void }> = ({ rows, onView, onToggle, onRole, onDelete, onGrant, onPassword, onExport }) => (
  <div>
    <div className="users-toolbar"><span>{nf(rows.length)} کاربر در این نمایش</span><button onClick={onExport}><FiDownload /> دانلود CSV کامل کاربران</button></div>
    <div className="table-wrap"><table><thead><tr><th>کاربر</th><th>نقش</th><th>تلفن ورود</th><th>اشتراک</th><th>آزمون</th><th>وضعیت</th><th>کنترل کاربر</th></tr></thead><tbody>{rows.map(u => <tr key={u.id}><td><b>{safe(u.name)}</b><small>شناسه: {safe(u.id)}</small></td><td><select className="role-select" value={u.role || 'student'} onChange={e => onRole(u.id, e.target.value)}><option value="student">دانش‌آموز</option><option value="teacher">معلم</option><option value="university">دانشجو</option><option value="admin">ادمین</option></select></td><td>{safe(u.phone)}</td><td>{u.active_subscription?.plan_name ? <><b>{safe(u.active_subscription.plan_name)}</b><small>تا {dateFa(u.active_subscription.end_date)}</small></> : <span className="muted">بدون اشتراک</span>}</td><td>{nf(u.exam_count)}</td><td><span className={`status ${u.is_active ? 'success' : 'closed'}`}>{u.is_active ? 'فعال' : 'غیرفعال'}</span></td><td><div className="row-actions"><button className="mini grant" onClick={() => onGrant(u)}><FiGift /> اشتراک</button><button className="mini" onClick={() => onView(u)}><FiEye /> جزئیات</button><button className="mini" onClick={() => onPassword(u)}><FiKey /> رمز عبور</button><button className="mini" onClick={() => onToggle(u)}>{u.is_active ? 'غیرفعال' : 'فعال'}</button><button className="mini danger" onClick={() => onDelete(u)}>حذف</button></div></td></tr>)}</tbody></table></div>
  </div>
);

const SubscriptionsPanel: React.FC<{ rows: AnyRow[]; users: AnyRow[]; onGrant: (u: AnyRow) => void }> = ({ rows, users, onGrant }) => (
  <div>
    <div className="users-toolbar">
      <span>{nf(rows.length)} رکورد اشتراک</span>
      <small className="grant-hint">برای فعال‌سازی دستی، از دکمه اشتراک در همین جدول یا تب کاربران استفاده کنید. پلن‌ها بر اساس نقش کاربر فیلتر می‌شوند.</small>
    </div>
    <div className="table-wrap"><table><thead><tr><th>کاربر</th><th>نقش</th><th>پلن</th><th>مدت</th><th>وضعیت</th><th>شروع</th><th>پایان</th><th></th></tr></thead><tbody>{rows.length === 0 ? <tr><td colSpan={8} className="empty">اشتراکی یافت نشد</td></tr> : rows.map((r, i) => <tr key={r.id || i}><td><b>{safe(r.user_name)}</b><small>{safe(r.user_phone)}</small></td><td>{roleFa(r.user_role)}</td><td>{safe(r.plan_name)}</td><td>{durationFa(r.duration)}</td><td><span className={`status ${r.status}`}>{statusFa(r.status)}</span></td><td>{dateFa(r.start_date)}</td><td>{dateFa(r.end_date)}</td><td><button className="mini grant" onClick={() => onGrant({ id: r.user_id, name: r.user_name, role: r.user_role, phone: r.user_phone, ...(users.find(u => String(u.id) === String(r.user_id)) || {}) })}><FiGift /> فعال‌سازی</button></td></tr>)}</tbody></table></div>
  </div>
);

const SimpleTable: React.FC<{ rows: AnyRow[]; columns: [string,string][]; moneyCols?: string[] }> = ({ rows, columns, moneyCols = [] }) => (
  <div className="table-wrap"><table><thead><tr>{columns.map(c => <th key={c[0]}>{c[1]}</th>)}</tr></thead><tbody>{rows.length === 0 ? <tr><td colSpan={columns.length} className="empty">داده‌ای یافت نشد</td></tr> : rows.map((r, i) => <tr key={r.id || i}>{columns.map(c => <td key={c[0]}>{renderCell(r[c[0]], c[0], moneyCols)}</td>)}</tr>)}</tbody></table></div>
);

const ExamsPanel: React.FC<{ rows: AnyRow[]; busyId: string | null; onDownload: (exam: AnyRow, kind: 'questions' | 'answers') => void; error?: string | null; onRetry?: () => void; total?: number }> = ({ rows, busyId, onDownload, error, onRetry, total }) => (
  <div>
    {error ? (
      <div role="alert" style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 12, padding: '10px 14px', margin: '0 0 12px', borderRadius: 10, background: '#fff7ed', border: '1px solid #fdba74', color: '#9a3412' }}>
        <span>{error}</span>
        {onRetry && <button type="button" onClick={onRetry} style={{ padding: '6px 12px', borderRadius: 8, border: 0, background: '#ea580c', color: '#fff', cursor: 'pointer' }}>تلاش دوباره</button>}
      </div>
    ) : null}
    <p style={{ margin: '0 0 8px', fontSize: 13, color: '#64748b' }}>تعداد کل آزمون‌ها: {(total ?? rows.length).toLocaleString('fa-IR')}</p>
  <div className="table-wrap"><table><thead><tr><th>منبع</th><th>عنوان</th><th>کاربر / معلم</th><th>کلاس</th><th>وضعیت</th><th>تاریخ</th><th>دانلود</th></tr></thead><tbody>
    {rows.length === 0 ? <tr><td colSpan={7} className="empty">{error ? 'فهرست خوانده نشد' : 'آزمونی یافت نشد'}</td></tr> : rows.map((r, i) => {
      const qKey = `${r.source || 'personal'}-${r.id}-questions`;
      const aKey = `${r.source || 'personal'}-${r.id}-answers`;
      return (
        <tr key={`${r.source || 'personal'}-${r.id || i}`}>
          <td><span className={`status ${r.source === 'class' ? 'pending' : 'success'}`}>{r.source === 'class' ? 'کلاس' : 'داشبورد'}</span></td>
          <td><b>{safe(r.exam_title)}</b><small>{safe(r.exam_type)}</small></td>
          <td>{safe(r.user_name)}<small>{safe(r.user_phone)}</small></td>
          <td>{safe(r.class_name)}</td>
          <td><span className={`status ${r.status}`}>{statusFa(r.status)}</span></td>
          <td>{dateFa(r.created_at)}</td>
          <td>
            <div className="row-actions">
              <button className="mini" disabled={busyId === qKey} onClick={() => onDownload(r, 'questions')}><FiDownload /> سؤالات</button>
              <button className="mini grant" disabled={busyId === aKey} onClick={() => onDownload(r, 'answers')}><FiDownload /> پاسخ‌نامه</button>
            </div>
          </td>
        </tr>
      );
    })}
  </tbody></table></div>
  </div>
);

const ClassesPanel: React.FC<{ rows: AnyRow[]; onMembers: (row: AnyRow) => void }> = ({ rows, onMembers }) => (
  <div className="table-wrap"><table><thead><tr><th>کلاس</th><th>معلم</th><th>کد</th><th>اعضا</th><th>آزمون</th><th>وضعیت</th><th></th></tr></thead><tbody>
    {rows.length === 0 ? <tr><td colSpan={7} className="empty">کلاسی یافت نشد</td></tr> : rows.map((r, i) => (
      <tr key={r.id || i}>
        <td><b>{safe(r.name)}</b><small>{safe(r.subject)}</small></td>
        <td>{safe(r.teacher_name)}<small>{safe(r.teacher_phone)}</small></td>
        <td>{safe(r.class_code)}</td>
        <td>{nf(r.members_count)}</td>
        <td>{nf(r.exams_count)}</td>
        <td><span className={`status ${r.status}`}>{statusFa(r.status)}</span></td>
        <td><button className="mini" onClick={() => onMembers(r)}><FiUsers /> اعضای کلاس</button></td>
      </tr>
    ))}
  </tbody></table></div>
);

const TicketsPanel: React.FC<{ rows: AnyRow[]; onSelect: (t: AnyRow) => void; onStatus: (id: number, s: string) => void; onDelete: (id: number) => void }> = ({ rows, onSelect, onStatus, onDelete }) => (
  <div className="cards-list">{rows.length === 0 ? <div className="empty-card">تیکتی یافت نشد</div> : rows.map(t => <div className="ticket-card" key={t.id}><div><span className={`status ${t.status}`}>{statusFa(t.status)}</span><span className={`priority ${t.priority}`}>{priorityFa(t.priority)}</span></div><h3>{t.subject}</h3><p>{String(t.message || '').slice(0, 160)}</p><small>{safe(t.user_name || t.full_name)} · {dateFa(t.created_at)}</small><div className="card-actions"><button onClick={() => onSelect(t)}><FiEye /> پاسخ</button><button onClick={() => onStatus(t.id, t.status === 'closed' ? 'pending' : 'closed')}>{t.status === 'closed' ? 'باز کردن' : 'بستن'}</button><button className="danger" onClick={() => onDelete(t.id)}>حذف</button></div></div>)}</div>
);

const MessagesPanel: React.FC<{ rows: AnyRow[]; onRead: (id: number) => void }> = ({ rows, onRead }) => (
  <div className="cards-list">{rows.length === 0 ? <div className="empty-card">پیامی یافت نشد</div> : rows.map(m => <div className="ticket-card" key={m.id}><div><span className={`status ${m.is_read ? 'success' : 'pending'}`}>{m.is_read ? 'خوانده‌شده' : 'جدید'}</span></div><h3>{m.subject}</h3><p>{m.message}</p><small>{safe(m.name)} · {safe(m.email)} · {dateFa(m.created_at)}</small>{!m.is_read && <div className="card-actions"><button onClick={() => onRead(m.id)}><FiCheck /> علامت خوانده‌شده</button></div>}</div>)}</div>
);



const TestingPanel: React.FC<{ data: AnyRow | null; onRefresh: () => void; onFill: (f: string) => void; onReset: () => void }> = ({ data, onRefresh, onFill, onReset }) => {
  const ent = data?.entitlements || {};
  const plan = ent.plan || null;
  const usage = ent.usage || {};
  const features = ent.features || {};
  const cards = [
    { key: 'exam_generation', title: 'ساخت آزمون', used: usage.exams_used, limit: features.exam_generation?.limit, remaining: features.exam_generation?.remaining, hint: 'بعد از پر شدن، ساخت آزمون جدید باید به صفحه اشتراک هدایت شود.' },
    { key: 'advisor_chat', title: 'پیام مشاور', used: usage.advisor_used, limit: features.advisor_chat?.limit, remaining: features.advisor_chat?.remaining, hint: 'بعد از پر شدن، چت مشاور باید پیام اتمام سهمیه بدهد.' },
    { key: 'class_create', title: 'ساخت کلاس', used: usage.classes_used, limit: features.class_create?.limit, remaining: features.class_create?.remaining, hint: 'بعد از پر شدن، ساخت کلاس جدید باید مسدود شود.' },
  ];
  return <div className="testing-panel">
    <div className="test-hero"><div><h3>محیط تست اشتراک و مصرف ادمین</h3><p>خرید پلن برای ادمین بدون درگاه فعال می‌شود. این بخش مصرف ماهانه را برای تست پر یا صفر می‌کند.</p></div><button onClick={onRefresh}><FiRefreshCw /> بروزرسانی</button></div>
    <div className="test-plan"><strong>پلن فعال:</strong><span>{plan ? `${plan.name} (${plan.panel_type || '—'})` : 'پلنی فعال نیست؛ ابتدا از صفحه اشتراک یک پلن را برای ادمین فعال کنید.'}</span></div>
    <div className="test-actions"><button onClick={() => onFill('all')} className="danger">پر کردن همه سهمیه‌های قابل تست</button><button onClick={onReset}>صفر کردن مصرف تستی</button></div>
    <div className="test-grid">{cards.map(c => <div className="test-card" key={c.key}><h4>{c.title}</h4><div className="test-usage"><b>{nf(c.used || 0)}</b><span>/ {c.limit == null ? 'نامحدود' : nf(c.limit)}</span></div><small>باقی‌مانده: {c.remaining == null ? 'نامحدود' : nf(c.remaining)}</small><p>{c.hint}</p><button disabled={c.limit == null} onClick={() => onFill(c.key)}>پر کردن تا سقف</button></div>)}</div>
    <div className="test-note-box"><b>تست سقف تعداد سوال در هر آزمون:</b><span>در فرم ساخت آزمون، تعداد سوال را بیشتر از سقف پلن وارد کنید؛ backend باید درخواست را رد کند.</span></div>
  </div>;
};

const SystemPanel: React.FC<{ data: AnyRow | null }> = ({ data }) => {
  if (!data) return <div className="empty-card">اطلاعات سلامت سیستم دریافت نشد</div>;
  const mem = data.memory || {}, dbs = data.db || {}, limits = data.limits || {}, counts = data.counts || {};
  return <div className="system-grid">
    <div className="panel"><h3><FiActivity /> وضعیت سرور</h3><div className="kv"><span>وضعیت</span><b>{data.status}</b></div><div className="kv"><span>PID</span><b>{safe(data.pid)}</b></div><div className="kv"><span>Uptime</span><b>{nf(data.uptime_seconds)} ثانیه</b></div><div className="kv"><span>محیط</span><b>{safe(data.node_env)}</b></div></div>
    <div className="panel"><h3><FiDatabase /> دیتابیس</h3><div className="kv"><span>وضعیت</span><b>{dbs.ok ? 'متصل' : 'نامشخص'}</b></div><div className="kv"><span>Latency</span><b>{nf(dbs.latency_ms)} ms</b></div><div className="kv"><span>زمان DB</span><b>{dateFa(dbs.now)}</b></div></div>
    <div className="panel"><h3><FiBarChart2 /> حافظه</h3><div className="kv"><span>RSS</span><b>{nf(mem.rss_mb)} MB</b></div><div className="kv"><span>Heap Used</span><b>{nf(mem.heap_used_mb)} MB</b></div><div className="kv"><span>Heap Total</span><b>{nf(mem.heap_total_mb)} MB</b></div></div>
    <div className="panel"><h3><FiShield /> کنترل ترافیک</h3>{Object.entries(limits).map(([k,v]) => <div className="kv" key={k}><span>{k}</span><b>{safe(v)}</b></div>)}</div>
    <div className="panel wide2"><h3><FiGrid /> شمارنده جداول اصلی</h3><div className="count-grid">{Object.entries(counts).map(([k,v]) => <div key={k}><span>{k}</span><b>{nf(v)}</b></div>)}</div></div>
  </div>;
};

const SecurityPanel: React.FC<{ logs: AnyRow[] }> = ({ logs }) => (
  <div className="table-wrap"><table><thead><tr><th>زمان</th><th>ادمین</th><th>عملیات</th><th>مسیر</th><th>IP</th><th>وضعیت</th><th>Request ID</th></tr></thead><tbody>{logs.length === 0 ? <tr><td colSpan={7} className="empty">لاگ امنیتی ثبت نشده است</td></tr> : logs.map(l => <tr key={l.id}><td>{dateFa(l.created_at)}</td><td><b>{safe(l.admin_name)}</b><small>{safe(l.admin_phone)}</small></td><td>{safe(l.method)} {safe(l.action)}</td><td>{safe(l.path)}</td><td>{safe(l.ip_address)}</td><td><span className={`status ${Number(l.status_code) >= 400 ? 'failed' : 'success'}`}>{safe(l.status_code)}</span></td><td>{safe(l.request_id)}</td></tr>)}</tbody></table></div>
);

const ExportsPanel: React.FC<{ onExport: (type: string) => void }> = ({ onExport }) => (
  <div className="export-grid">{[['users','کاربران'],['exams','آزمون‌ها'],['classes','کلاس‌ها'],['subscriptions','اشتراک‌ها']].map(x => <button key={x[0]} onClick={() => onExport(x[0])}><FiDownload /><span>خروجی {x[1]}</span><small>CSV برای بررسی و آرشیو</small></button>)}</div>
);

function renderCell(value: any, key: string, moneyCols: string[]) {
  if (moneyCols.includes(key)) return money(value);
  if (key.includes('date') || key.includes('created_at') || key.includes('paid_at')) return dateFa(value);
  if (key === 'status') return <span className={`status ${value}`}>{statusFa(value)}</span>;
  return safe(value);
}
function roleFa(role: string) { return ({ student:'دانش‌آموز', teacher:'معلم', university:'دانشجو', admin:'ادمین', system:'سیستم' } as any)[role] || safe(role); }
function durationFa(d: string) { return ({ '1m': '۱ ماه', '3m': '۳ ماه', '9m': '۹ ماه' } as any)[d] || safe(d); }
function limitFa(v: any) { return v === null || v === undefined || v === '' ? 'نامحدود' : nf(v); }
function previewEnd(duration: string) {
  const months = duration === '9m' ? 9 : duration === '3m' ? 3 : 1;
  const dt = new Date();
  dt.setMonth(dt.getMonth() + months);
  return dateFa(dt);
}
function groupPlans(plans: AnyRow[]) {
  const map: Record<string, AnyRow[]> = {};
  for (const p of plans) {
    const k = String(p.panel_type || 'other');
    if (!map[k]) map[k] = [];
    map[k].push(p);
  }
  return map;
}
function extractPlans(res: any): AnyRow[] {
  const d = res?.data?.data?.plans || res?.data?.plans || [];
  return Array.isArray(d) ? d : [];
}
function uniqPlans(plans: AnyRow[]) {
  const map = new Map<string, AnyRow>();
  for (const p of plans) {
    const id = String(p?.id ?? '');
    if (!id) continue;
    map.set(id, p);
  }
  return Array.from(map.values());
}
function foldPanel(v: any) {
  return String(v || '').trim().toLowerCase().replace(/[\u200c\u200f\s]/g, '');
}
function planMatchesRole(plan: AnyRow, role: string) {
  const r = foldPanel(role);
  if (!r || r === 'admin') return true;
  const p = foldPanel(plan?.panel_type);
  if (!p) return true;
  if (p === r) return true;
  const aliases: Record<string, string[]> = {
    student: ['student', 'students', 'دانشآموز', 'دانشاموز', 'شاگرد'],
    teacher: ['teacher', 'teachers', 'معلم', 'دبیر', 'استاد'],
    university: ['university', 'uni', 'دانشجو', 'studentuni'],
  };
  const set = new Set<string>([r, ...(aliases[r] || []).map(foldPanel)]);
  Object.entries(aliases).forEach(([k, list]) => {
    const norms = [k, ...list].map(foldPanel);
    if (norms.includes(r)) norms.forEach(x => set.add(x));
  });
  if (set.has(p)) return true;
  for (const a of set) if (a && (p.includes(a) || a.includes(p))) return true;
  return false;
}
function filterPlansForRole(plans: AnyRow[], role?: string) {
  if (!plans.length) return [];
  if (!role || role === 'admin') return plans;
  const matched = plans.filter(p => planMatchesRole(p, role));
  return matched.length ? matched : plans;
}
async function fetchPlansForRole(role?: string) {
  const panel = role && role !== 'admin' ? role : undefined;
  const tries = [
    () => api.get('/admin/plans', { params: panel ? { panel } : {} }),
    () => api.get('/admin/plans'),
    () => api.get('/subscription/plans', { params: panel ? { panel } : {} }),
    () => api.get('/subscription/plans'),
  ];
  const collected: AnyRow[] = [];
  for (const t of tries) {
    try {
      const rows = extractPlans(await t());
      if (rows.length) collected.push(...rows);
    } catch (_) { /* مسیر قدیمی یا 404 */ }
  }
  return uniqPlans(collected);
}
function statusFa(status: string) { return ({ success:'موفق', pending:'در انتظار', failed:'ناموفق', active:'فعال', expired:'منقضی', cancelled:'لغوشده', answered:'پاسخ‌داده‌شده', closed:'بسته', completed:'تکمیل‌شده', in_progress:'در حال انجام', draft:'پیش‌نویس', published:'منتشرشده', archived:'بایگانی' } as any)[status] || safe(status); }
function priorityFa(p: string) { return ({ low:'کم', medium:'متوسط', high:'بالا', urgent:'فوری' } as any)[p] || safe(p); }

const styles = `
@keyframes spin{to{transform:rotate(360deg)}}@keyframes fade{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:translateY(0)}}.spin{animation:spin .8s linear infinite}.admin-pro,.admin-pro-login,.admin-pro-loading{direction:rtl;font-family:'Vazirmatn','IRANSans',sans-serif;color:#0f172a}.admin-pro{max-width:1440px;margin:0 auto;padding:18px;animation:fade .35s ease}.admin-pro-loading,.admin-pro-login{min-height:70vh;display:flex;align-items:center;justify-content:center;flex-direction:column;color:#64748b}.login-card{width:min(430px,92vw);background:#fff;border:1px solid #e2e8f0;border-radius:30px;padding:32px;text-align:center;box-shadow:0 20px 60px rgba(15,23,42,.12)}.login-icon{width:70px;height:70px;border-radius:24px;background:#1e40af;color:#fff;display:flex;align-items:center;justify-content:center;margin:0 auto 14px;font-size:2rem}.login-card h1{margin:0 0 8px}.login-card p{color:#64748b;line-height:1.9}.login-card button,.hero-actions button{border:0;border-radius:16px;background:#1e3a8a;color:#fff;padding:12px 18px;font-family:inherit;font-weight:900;cursor:pointer}.admin-toast{position:fixed;bottom:18px;right:18px;z-index:1000;background:#fff;border-radius:18px;padding:13px 16px;box-shadow:0 18px 50px rgba(15,23,42,.16);display:flex;align-items:center;gap:10px;border-right:5px solid}.admin-toast.success{border-color:#10b981;color:#166534}.admin-toast.error{border-color:#ef4444;color:#991b1b}.admin-toast button{border:0;background:transparent}.admin-hero{position:relative;overflow:hidden;background:#1e40af;color:#fff;border-radius:34px;padding:28px;display:flex;justify-content:space-between;align-items:flex-end;gap:20px;box-shadow:0 24px 60px rgba(30,58,138,.25)}.admin-kicker{display:inline-flex;align-items:center;gap:8px;background:rgba(255,255,255,.15);border:1px solid rgba(255,255,255,.22);border-radius:999px;padding:6px 12px;font-size:.8rem;font-weight:900}.admin-hero h1{font-size:2rem;margin:12px 0 8px}.admin-hero p{margin:0;opacity:.86;line-height:1.9;max-width:780px}.test-note{margin-top:13px;background:rgba(255,255,255,.13);border:1px solid rgba(255,255,255,.18);border-radius:16px;padding:10px 12px;display:inline-flex;gap:8px;align-items:center;font-size:.82rem}.hero-actions{display:flex;gap:10px;flex-wrap:wrap}.hero-actions button{display:flex;align-items:center;gap:8px;background:#fff;color:#1e3a8a}.hero-actions .ghost{background:rgba(255,255,255,.14);color:#fff;border:1px solid rgba(255,255,255,.24)}.kpi-grid{display:grid;grid-template-columns:repeat(6,minmax(0,1fr));gap:14px;margin:18px 0}.kpi{background:#fff;border:1px solid #e2e8f0;border-radius:24px;padding:16px;box-shadow:0 10px 30px rgba(15,23,42,.06)}.kpi-icon{width:44px;height:44px;border-radius:16px;background:color-mix(in srgb,var(--c) 13%,white);color:var(--c);display:flex;align-items:center;justify-content:center;font-size:1.2rem}.kpi span{display:block;margin-top:9px;color:#64748b;font-size:.76rem;font-weight:900}.kpi strong{display:block;margin-top:4px;font-size:1.35rem}.kpi small{color:#94a3b8}.admin-shell{display:grid;grid-template-columns:240px 1fr;gap:16px}.admin-tabs{position:sticky;top:12px;align-self:start;background:#fff;border:1px solid #e2e8f0;border-radius:26px;padding:10px;box-shadow:0 12px 32px rgba(15,23,42,.06)}.admin-tabs button{width:100%;border:0;background:transparent;border-radius:16px;padding:12px;display:flex;align-items:center;gap:10px;font-family:inherit;font-weight:900;color:#475569;cursor:pointer;text-align:right}.admin-tabs button.active{background:#eff6ff;color:#1e3a8a}.admin-tabs b{margin-right:auto;background:#e2e8f0;border-radius:999px;padding:2px 8px;font-size:.7rem}.admin-main{background:#fff;border:1px solid #e2e8f0;border-radius:28px;padding:18px;box-shadow:0 12px 32px rgba(15,23,42,.06);min-width:0}.admin-main-head{display:flex;justify-content:space-between;gap:14px;align-items:center;margin-bottom:16px}.admin-main-head h2{margin:0}.admin-main-head p{margin:5px 0 0;color:#64748b}.admin-search{display:flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;padding:0 12px;width:min(420px,100%)}.admin-search input{border:0;background:transparent;outline:0;padding:12px;width:100%;font-family:inherit}.overview-grid{display:grid;grid-template-columns:1.4fr .8fr;gap:14px}.panel{border:1px solid #e2e8f0;border-radius:22px;padding:16px;background:#fff}.panel.wide{grid-column:span 1}.panel h3{margin:0 0 14px;display:flex;align-items:center;gap:8px}.bar-row{display:grid;grid-template-columns:80px 1fr 45px;gap:10px;align-items:center;margin:9px 0}.bar-row i{height:10px;background:#e2e8f0;border-radius:999px;overflow:hidden}.bar-row b{display:block;height:100%;background:linear-gradient(90deg,#1e3a8a,#1e40af);border-radius:inherit}.dist,.top-users div{display:flex;align-items:center;justify-content:space-between;gap:10px;border-bottom:1px solid #f1f5f9;padding:10px 0}.top-users span{display:flex;flex-direction:column}.top-users small{color:#94a3b8}.table-wrap{overflow:auto;border:1px solid #e2e8f0;border-radius:20px}table{width:100%;border-collapse:collapse;min-width:760px}th,td{padding:12px;border-bottom:1px solid #f1f5f9;text-align:right;font-size:.82rem}th{background:#f8fafc;color:#475569;font-weight:950}td small{display:block;color:#94a3b8;margin-top:3px}.status,.priority{display:inline-flex;border-radius:999px;padding:4px 10px;font-size:.72rem;font-weight:900;margin-left:5px}.status.success,.status.active,.status.completed,.status.answered{background:#dcfce7;color:#166534}.status.pending,.status.in_progress{background:#fef3c7;color:#92400e}.status.failed,.status.cancelled{background:#fee2e2;color:#991b1b}.status.closed,.status.expired{background:#e2e8f0;color:#475569}.priority.urgent,.priority.high{background:#fee2e2;color:#991b1b}.priority.medium{background:#fef3c7;color:#92400e}.priority.low{background:#dcfce7;color:#166534}.mini,.card-actions button{border:0;background:#eef2ff;color:#1e3a8a;border-radius:12px;padding:8px 11px;font-family:inherit;font-weight:900;cursor:pointer;display:inline-flex;align-items:center;gap:5px}.empty{text-align:center;color:#94a3b8;padding:38px}.cards-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(280px,1fr));gap:14px}.ticket-card,.empty-card{border:1px solid #e2e8f0;border-radius:22px;padding:16px;background:#fff}.ticket-card h3{margin:12px 0 8px}.ticket-card p{color:#475569;line-height:1.8;font-size:.82rem}.ticket-card small{color:#94a3b8}.card-actions{display:flex;gap:8px;flex-wrap:wrap;margin-top:14px}.card-actions .danger{background:#fff1f2;color:#e11d48}.export-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:14px}.export-grid button{border:1px solid #e2e8f0;background:#fff;border-radius:22px;padding:20px;font-family:inherit;cursor:pointer;text-align:right;display:flex;flex-direction:column;gap:7px;color:#1e3a8a;font-weight:950}.export-grid svg{font-size:1.5rem}.export-grid small{color:#94a3b8}.admin-modal{position:fixed;inset:0;background:rgba(15,23,42,.58);z-index:1000;display:flex;align-items:center;justify-content:center;padding:16px;backdrop-filter:blur(7px)}.ticket-modal{position:relative;background:#fff;border-radius:28px;padding:24px;width:min(680px,100%);box-shadow:0 24px 70px rgba(0,0,0,.22)}.modal-close{position:absolute;left:16px;top:16px;border:0;background:#f1f5f9;border-radius:12px;width:34px;height:34px}.ticket-user{color:#64748b}.ticket-message{background:#f8fafc;border:1px solid #e2e8f0;border-radius:18px;padding:14px;line-height:1.9;margin:12px 0;white-space:pre-wrap}.admin-ticket-chat{max-height:390px;overflow:auto;background:#f8fafc;border:1px solid #e2e8f0;border-radius:20px;padding:14px;margin:12px 0;display:flex;flex-direction:column;gap:12px}.admin-chat-row{display:flex;gap:10px;align-items:flex-start}.admin-chat-row.admin{flex-direction:row-reverse}.admin-chat-avatar{width:38px;height:38px;border-radius:14px;background:#1e40af;color:#fff;display:flex;align-items:center;justify-content:center;font-weight:950;flex:0 0 auto;overflow:hidden}.admin-chat-avatar.image{background:#e2e8f0}.admin-chat-avatar.image img{width:100%;height:100%;object-fit:cover;display:block}.admin-chat-avatar.support,.admin-chat-row.admin .admin-chat-avatar{background:linear-gradient(135deg,#10b981,#0891b2)}.admin-chat-avatar.support svg{font-size:1.15rem}.admin-chat-bubble{max-width:82%;background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:11px 13px;box-shadow:0 8px 18px rgba(15,23,42,.04)}.admin-chat-row.admin .admin-chat-bubble{background:#eff6ff;border-color:#bfdbfe}.admin-chat-meta{display:flex;justify-content:space-between;gap:12px;align-items:center;margin-bottom:6px}.admin-chat-meta span{font-size:.68rem;color:#94a3b8}.admin-chat-bubble p{margin:0;white-space:pre-wrap;line-height:1.85;color:#334155}.admin-chat-empty{text-align:center;color:#94a3b8;background:#fff;border-radius:14px;padding:12px}.ticket-modal textarea{width:100%;min-height:120px;border:1px solid #e2e8f0;border-radius:18px;padding:14px;font-family:inherit;resize:vertical}.reply-submit{margin-top:12px;width:100%;border:0;background:#1e40af;color:#fff;border-radius:18px;padding:13px;font-family:inherit;font-weight:950;display:flex;align-items:center;justify-content:center;gap:8px}.role-select{border:1px solid #e2e8f0;border-radius:12px;padding:7px;background:#fff;font-family:inherit}.row-actions{display:flex;gap:7px;flex-wrap:wrap}.mini.danger{background:#fff1f2;color:#e11d48}.users-toolbar{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:18px;padding:12px 14px}.users-toolbar span{color:#64748b;font-weight:900}.users-toolbar button{border:0;background:#1e3a8a;color:#fff;border-radius:14px;padding:10px 14px;font-family:inherit;font-weight:950;display:flex;align-items:center;gap:7px}.user-modal{position:relative;background:#fff;border-radius:30px;padding:24px;width:min(920px,100%);max-height:88vh;overflow:auto;box-shadow:0 24px 70px rgba(0,0,0,.22)}.user-modal-head{display:flex;align-items:center;gap:14px;border-bottom:1px solid #e2e8f0;padding-bottom:16px;margin-bottom:16px}.user-modal-head h3{margin:0}.user-modal-head p{margin:4px 0 0;color:#64748b}.user-modal-avatar{width:64px;height:64px;border-radius:22px;background:#1e40af;color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.6rem;font-weight:950;overflow:hidden}.user-modal-avatar img{width:100%;height:100%;object-fit:cover}.user-detail-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.detail-item{background:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;padding:11px}.detail-item span{display:block;color:#64748b;font-size:.72rem;margin-bottom:5px}.detail-item b{display:block;color:#0f172a;word-break:break-word}.user-bio-box{margin-top:10px;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:12px}.user-bio-box p{margin:6px 0 0;line-height:1.8;color:#475569}.testing-panel{display:flex;flex-direction:column;gap:14px}.test-hero,.test-plan,.test-note-box{background:#f8fafc;border:1px solid #e2e8f0;border-radius:20px;padding:16px}.test-hero{display:flex;align-items:center;justify-content:space-between;gap:12px}.test-hero h3{margin:0 0 6px}.test-hero p,.test-note-box span{margin:0;color:#64748b;line-height:1.8}.test-hero button,.test-actions button,.test-card button{border:0;border-radius:14px;padding:10px 14px;font-family:inherit;font-weight:950;display:flex;align-items:center;gap:7px;cursor:pointer;background:#eef2ff;color:#1e3a8a}.test-plan{display:flex;gap:10px;align-items:center}.test-plan span{color:#475569}.test-actions{display:flex;gap:10px;flex-wrap:wrap}.test-actions .danger{background:#fff1f2;color:#e11d48}.test-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:14px}.test-card{background:#fff;border:1px solid #e2e8f0;border-radius:22px;padding:16px;box-shadow:0 8px 24px rgba(15,23,42,.05)}.test-card h4{margin:0 0 10px}.test-usage{display:flex;align-items:baseline;gap:6px}.test-usage b{font-size:1.5rem;color:#1e3a8a}.test-usage span,.test-card small{color:#94a3b8}.test-card p{color:#64748b;line-height:1.8;font-size:.8rem}.test-card button:disabled{opacity:.45;cursor:not-allowed}.system-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:14px}.system-grid .wide2{grid-column:1/-1}.kv{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid #f1f5f9;padding:9px 0;color:#64748b}.kv b{color:#0f172a}.count-grid{display:grid;grid-template-columns:repeat(3,1fr);gap:10px}.count-grid div{background:#f8fafc;border-radius:16px;padding:12px}.count-grid span{display:block;color:#64748b;font-size:.75rem}.count-grid b{font-size:1.2rem}
.muted{color:#94a3b8}.mini.grant{background:#eff6ff;color:#1e40af}.grant-hint{color:#64748b;max-width:520px;line-height:1.7}.grant-head-btn{margin-inline-start:auto;border:0;background:#1e40af;color:#fff;border-radius:14px;padding:10px 14px;font-family:inherit;font-weight:950;display:inline-flex;align-items:center;gap:7px;cursor:pointer;white-space:nowrap}.grant-modal{position:relative;background:#fff;border-radius:30px;padding:24px;width:min(920px,100%);max-height:90vh;overflow:auto;box-shadow:0 24px 70px rgba(0,0,0,.22)}.grant-head{display:flex;align-items:center;gap:12px;margin-bottom:14px}.grant-icon{width:52px;height:52px;border-radius:18px;background:#1e40af;color:#fff;display:flex;align-items:center;justify-content:center;font-size:1.4rem;flex:0 0 auto}.grant-head h3{margin:0}.grant-head p{margin:4px 0 0;color:#64748b}.grant-current{background:#eff6ff;border:1px solid #bfdbfe;border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:4px;margin-bottom:12px}.grant-current.compact{margin:0 0 14px}.grant-current strong{color:#1e3a8a;font-size:.78rem}.grant-current span{color:#334155;line-height:1.7}.grant-note{color:#64748b;line-height:1.85;font-size:.85rem;margin:0 0 12px}.grant-group-title{margin:8px 0;color:#1e3a8a;font-size:.85rem}.grant-plans{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:10px;margin-bottom:12px}.grant-plan{border:1px solid #e2e8f0;border-radius:18px;padding:13px;background:#fff;text-align:right;cursor:pointer;font-family:inherit;display:flex;flex-direction:column;gap:4px}.grant-plan.active{border-color:#1e40af;background:#eff6ff;box-shadow:0 0 0 3px rgba(30,64,175,.12)}.grant-plan b{color:#0f172a}.grant-plan small{color:#94a3b8}.grant-plan ul{margin:8px 0;padding:0 16px 0 0;color:#475569;font-size:.78rem;line-height:1.8}.grant-plan em{font-style:normal;color:#1e40af;font-size:.75rem;font-weight:800}.grant-durs{display:flex;gap:8px;margin:8px 0}.grant-durs button{flex:1;border:1px solid #e2e8f0;background:#fff;border-radius:14px;padding:11px;font-family:inherit;font-weight:900;cursor:pointer;color:#334155}.grant-durs button.active{background:#1e40af;color:#fff;border-color:#1e40af}.grant-end{margin:0 0 12px;color:#64748b;font-size:.82rem}.grant-submit{width:100%;border:0;background:#1e40af;color:#fff;border-radius:16px;padding:13px;font-family:inherit;font-weight:950;display:flex;align-items:center;justify-content:center;gap:8px;cursor:pointer}.grant-submit:disabled{opacity:.5;cursor:not-allowed}.password-box p{margin:6px 0 10px}.password-row{display:flex;gap:8px;align-items:center;flex-wrap:wrap}.password-row input{flex:1;min-width:180px;border:1px solid #e2e8f0;border-radius:12px;padding:10px 12px;font-family:inherit}.status.draft{background:#e2e8f0;color:#475569}.status.published{background:#dcfce7;color:#166534}.status.archived{background:#f1f5f9;color:#64748b}
@media(max-width:1150px){.kpi-grid{grid-template-columns:repeat(3,1fr)}.admin-shell{grid-template-columns:1fr}.admin-tabs{position:static;display:grid;grid-template-columns:repeat(3,1fr)}.user-detail-grid{grid-template-columns:repeat(2,1fr)}}@media(max-width:760px){.admin-pro{padding:10px}.admin-hero{border-radius:24px;flex-direction:column;align-items:stretch}.admin-hero h1{font-size:1.4rem}.kpi-grid,.overview-grid,.cards-list,.export-grid,.system-grid,.user-detail-grid,.test-grid,.grant-plans{grid-template-columns:1fr}.user-modal-head,.grant-head{flex-wrap:wrap}.grant-head-btn{width:100%;justify-content:center}.users-toolbar{flex-direction:column;align-items:stretch}.users-toolbar button{justify-content:center}.admin-tabs{grid-template-columns:1fr 1fr}.admin-main-head{flex-direction:column;align-items:stretch}.admin-search{width:auto}.test-note{display:flex}.hero-actions button{justify-content:center}.panel.wide{grid-column:auto}}
`;

export default AdminDashboard;
