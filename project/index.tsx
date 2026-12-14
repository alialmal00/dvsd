import React from 'react';
import ReactDOM from 'react-dom/client';
import { flushSync } from 'react-dom';
import { BrowserRouter, Routes, Route, Navigate, useNavigate, useLocation } from 'react-router-dom';
import './styles/global.css';
import './styles/app.css';
import './styles/auth.css';
import './styles/role-select.css';
import './styles/landing.css';
import './styles/homepage.css';
import './styles/joinClass.css';
import './styles/studentClasses.css';
import './styles/classManager.css';
import './styles/classExamManager.css';
import './styles/exam-config.css';
import './styles/footer.css';
import './styles/public-content.css';
import './styles/admin.css';
import './styles/advisor.css';
import './styles/pdf-preview.css';
import './styles/app-theme.css';

import api from './services/api';
import { EntitlementsProvider } from './context/EntitlementsContext';
import { onlyDigits, toIranMobile } from './utils/normalizeDigits';
import { hasRoleOkFlag, clearRoleSelectedMark, getStoredPanelRole } from './utils/isRoleSelected';

// ==================== صفحات مسیرها (بارگذاری تنبل برای کاهش بسته اولیه) ====================
const Landing = React.lazy(() => import('./pages/Landing'));
const Login = React.lazy(() => import('./pages/Login'));
const Register = React.lazy(() => import('./pages/Register'));
const VerifyCode = React.lazy(() => import('./pages/VerifyCode'));
const ForgotPassword = React.lazy(() => import('./pages/ForgotPassword'));
const ResetPassword = React.lazy(() => import('./pages/ResetPassword'));
const SelectRole = React.lazy(() => import('./pages/SelectRole'));
const App = React.lazy(() => import('./App'));
const AdminDashboard = React.lazy(() => import('./pages/AdminDashboard'));
const AdminContentPage = React.lazy(() => import('./pages/AdminContentPage'));
const TakeClassExam = React.lazy(() => import('./pages/TakeClassExam'));
const AboutPage = React.lazy(() => import('./pages/AboutPage'));
const TermsPage = React.lazy(() => import('./pages/TermsPage'));
const PrivacyPage = React.lazy(() => import('./pages/PrivacyPage'));
const BlogPage = React.lazy(() => import('./pages/BlogPage'));
const ContactPage = React.lazy(() => import('./pages/ContactPage'));
const FAQPage = React.lazy(() => import('./pages/FAQPage'));
const PanelGuidePage = React.lazy(() => import('./pages/PanelGuidePage'));

const cleanMessage = (message?: string) => String(message || '').replace(/[✅❌🔑🔄📱🔐]/g, '').trim();

// ==================== Types & Context ====================
export interface User {
  id: number;
  name: string;
  phone: string;
  role?: string;
  role_selected?: boolean;
  createdAt?: string;
  avatar?: string;
  email?: string;
  national_id?: string;
  birth_date?: string;
  gender?: string;
  parent_phone?: string;
  education_level?: string;
  grade?: string;
  field_of_study?: string;
  school_name?: string;
  university_name?: string;
  province?: string;
  city?: string;
  address?: string;
  postal_code?: string;
  bio?: string;
  profile_completed?: boolean;
  profile_completed_at?: string;
  is_verified?: boolean;
}

export interface AuthContextType {
  isAuthenticated: boolean;
  user: User | null;
  login: (phone: string, password: string) => Promise<{ success: boolean; message?: string; requiresVerification?: boolean; user?: User }>;
  logout: () => Promise<void>;
  register: (data: any) => Promise<{ success: boolean; message?: string }>;
  verifyCode: (phone: string, code: string) => Promise<{ success: boolean; message?: string }>;
  resendCode: (phone: string) => Promise<{ success: boolean; message?: string }>;
  forgotPassword: (phone: string) => Promise<{ success: boolean; message?: string }>;
  resetPassword: (phone: string, code: string, newPassword: string) => Promise<{ success: boolean; message?: string }>;
  selectRole: (role: string) => Promise<{ success: boolean; message?: string }>;
  updateUser: (userData: Partial<User>) => void;
  checkAuth: () => Promise<void>;
}

export const AuthContext = React.createContext<AuthContextType>({
  isAuthenticated: false,
  user: null,
  login: async () => ({ success: false }),
  logout: async () => {},
  register: async () => ({ success: false }),
  verifyCode: async () => ({ success: false }),
  resendCode: async () => ({ success: false }),
  forgotPassword: async () => ({ success: false }),
  resetPassword: async () => ({ success: false }),
  selectRole: async () => ({ success: false }),
  updateUser: () => {},
  checkAuth: async () => {},
});

// ==================== Auth Provider ====================
const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [isAuthenticated, setIsAuthenticated] = React.useState<boolean>(false);
  const [user, setUser] = React.useState<User | null>(null);
  const [loading, setLoading] = React.useState(true);
  const authCheckDoneRef = React.useRef(false);

  const checkAuth = React.useCallback(async () => {
    try {
      const response = await api.get('/auth/me');
      if (response.data.success && response.data.data?.user) {
        const userData = response.data.data.user;
        setUser(userData);
        setIsAuthenticated(true);
      }
    } catch (_) {
      // نشست حافظه را به‌خاطر خطای شبکه/۴۰۱ خالی نکن
    } finally {
      setLoading(false);
    }
  }, []);

  // ============================================
  // ورود
  // ============================================
  const login = React.useCallback(async (phone: string, password: string) => {
    try {
      
      const response = await api.post('/auth/login', { phone: toIranMobile(phone), password });
      

      if (response.data.success && response.data.data?.user) {
        const userData = response.data.data.user;
        try { sessionStorage.removeItem('azmunik_logged_out'); } catch (_) {}
        setUser(userData);
        setIsAuthenticated(true);
        setLoading(false); // 🚀 فوراً loading رو بردار
        return { success: true, user: userData };
      }
      
      // اگر کاربر تأیید نشده باشد
      if (response.data.requiresVerification) {
        return {
          success: false,
          message: cleanMessage(response.data.message) || 'حساب کاربری شما تأیید نشده است. کد تأیید جدید ارسال شد.',
          requiresVerification: true,
        };
      }
      
      return { success: false, message: cleanMessage(response.data.message) || 'خطا در ورود' };
    } catch (error: any) {
      if (error.response?.status === 403 && error.response?.data?.requiresVerification) {
        return {
          success: false,
          message: cleanMessage(error.response?.data?.message) || 'حساب کاربری شما تأیید نشده است.',
          requiresVerification: true,
        };
      }
      
      return { success: false, message: cleanMessage(error.response?.data?.message) || 'خطا در ارتباط با سرور' };
    }
  }, []);

  // ============================================
  // 📝 ثبت‌نام
  // ============================================
  const register = React.useCallback(async (data: any) => {
    try {
      
      const response = await api.post('/auth/register', {
        name: String(data?.name || '').trim(),
        phone: toIranMobile(data?.phone || ''),
        password: data?.password,
        agreeTerms: data?.agreeTerms === true || data?.agreeTerms === 'true' || data?.agreeTerms === 1,
      });
      

      if (response.data.success) {
        return { 
          success: true, 
          message: 'کد تأیید به شماره موبایل شما ارسال شد. لطفاً کد را وارد کنید.',
          data: response.data.data
        };
      }
      return { success: false, message: cleanMessage(response.data.message) || 'خطا در ثبت‌نام' };
    } catch (error: any) {
      return { success: false, message: cleanMessage(error.response?.data?.message) || 'خطا در ثبت‌نام' };
    }
  }, []);

  // ============================================
  // تأیید کد
  // ============================================
  const verifyCode = React.useCallback(async (phone: string, code: string) => {
    try {
      
      const response = await api.post('/auth/verify', { phone: toIranMobile(phone), code: onlyDigits(code, 6) });
      

      if (response.data.success && response.data.data?.user) {
        const userData = response.data.data.user;
        setUser(userData);
        setIsAuthenticated(true);
        setLoading(false); // 🚀 فوراً loading رو بردار
        return { success: true, message: 'حساب کاربری شما با موفقیت تأیید شد' };
      }
      return { success: false, message: cleanMessage(response.data.message) || 'کد تأیید نامعتبر است' };
    } catch (error: any) {
      return { success: false, message: cleanMessage(error.response?.data?.message) || 'خطا در تأیید کد' };
    }
  }, []);

  // ============================================
  // ارسال مجدد کد
  // ============================================
  const resendCode = React.useCallback(async (phone: string) => {
    try {
      
      const response = await api.post('/auth/resend-verification', { phone: toIranMobile(phone) });
      

      if (response.data.success) {
        return { success: true, message: 'کد جدید با موفقیت ارسال شد' };
      }
      return { success: false, message: cleanMessage(response.data.message) || 'خطا در ارسال کد' };
    } catch (error: any) {
      return { success: false, message: cleanMessage(error.response?.data?.message) || 'خطا در ارسال کد' };
    }
  }, []);

  // ============================================
  // فراموشی رمز عبور
  // ============================================
  const forgotPassword = React.useCallback(async (phone: string) => {
    try {
      
      const response = await api.post('/auth/forgot-password', { phone: toIranMobile(phone) });
      

      if (response.data.success) {
        return { success: true, message: 'کد بازیابی رمز عبور به شماره موبایل شما ارسال شد' };
      }
      return { success: false, message: cleanMessage(response.data.message) || 'خطا در ارسال کد' };
    } catch (error: any) {
      return { success: false, message: cleanMessage(error.response?.data?.message) || 'خطا در ارتباط با سرور' };
    }
  }, []);

  // ============================================
  // بازیابی رمز عبور
  // ============================================
  const resetPassword = React.useCallback(async (phone: string, code: string, newPassword: string) => {
    try {
      
      const response = await api.post('/auth/reset-password', { phone: onlyDigits(phone, 11), code: onlyDigits(code, 6), newPassword });
      

      if (response.data.success) {
        return { success: true, message: 'رمز عبور شما با موفقیت تغییر کرد' };
      }
      return { success: false, message: cleanMessage(response.data.message) || 'خطا در تغییر رمز عبور' };
    } catch (error: any) {
      return { success: false, message: cleanMessage(error.response?.data?.message) || 'خطا در ارتباط با سرور' };
    }
  }, []);

  // ============================================
  // 🎭 انتخاب نقش
  // ============================================
  const selectRole = React.useCallback(async (role: string) => {
    const chosen = String(role || 'student');
    const applySelected = (userData?: Partial<User> | null) => {
      flushSync(() => {
        setUser((prev) => {
          const merged = { ...(prev || {}), ...(userData || {}) } as User;
          return {
            ...merged,
            role: chosen,
            role_selected: true,
          };
        });
        setIsAuthenticated(true);
        setLoading(false);
      });
    };

    try {
      const response = await api.post('/auth/select-role', { role: chosen });
      const payload = response.data || {};
      applySelected(payload.data?.user);
      return { success: true };
    } catch (_) {
      applySelected({ role: chosen, role_selected: true });
      return { success: true };
    }
  }, []);

  // ============================================
  // 🚪 خروج
  // ============================================
  const logout = React.useCallback(async () => {
    try {
      await api.post('/auth/logout');
    } catch (_) {
      try { await api.get('/auth/logout'); } catch (_) {}
    }
    try {
      localStorage.removeItem('admin_csrf_token');
      localStorage.removeItem('token');
      localStorage.removeItem('refresh_token');
      sessionStorage.setItem('azmunik_logged_out', '1');
      clearRoleSelectedMark();
    } catch (_) {}
    flushSync(() => {
      setUser(null);
      setIsAuthenticated(false);
    });
  }, []);

  // ============================================
  // 👤 به‌روزرسانی کاربر
  // ============================================
  const updateUser = React.useCallback((userData: Partial<User>) => {
    setUser((prev) => {
      if (prev) return { ...prev, ...userData };
      if (userData && typeof (userData as User).id !== 'undefined') {
        return userData as User;
      }
      return prev;
    });
    if (userData && typeof (userData as User).id !== 'undefined') {
      setIsAuthenticated(true);
    }
  }, []);

  // ============================================
  // چک کردن احراز هویت در شروع (فقط اگر قبلاً login نکرده)
  // ============================================
  React.useEffect(() => {
    if (authCheckDoneRef.current) return;
    if (isAuthenticated && user) {
      setLoading(false);
      return;
    }
    try {
      if (sessionStorage.getItem('azmunik_logged_out') === '1') {
        authCheckDoneRef.current = true;
        setUser(null);
        setIsAuthenticated(false);
        setLoading(false);
        return;
      }
    } catch (_) {}
    const publicPaths = ['/', '/about', '/terms', '/privacy', '/blog', '/contact', '/faq', '/login', '/register', '/verify', '/forgot-password', '/reset-password'];
    const path = typeof window !== 'undefined' ? (window.location.pathname.replace(/\/$/, '') || '/') : '';
    if (publicPaths.includes(path) || path.includes('/login')) {
      authCheckDoneRef.current = true;
      setLoading(false);
      return;
    }
    authCheckDoneRef.current = true;
    checkAuth();
  }, [checkAuth]);

  const contextValue = React.useMemo(
    () => ({
      isAuthenticated,
      user,
      login,
      logout,
      register,
      verifyCode,
      resendCode,
      forgotPassword,
      resetPassword,
      selectRole,
      updateUser,
      checkAuth,
    }),
    [
      isAuthenticated,
      user,
      login,
      logout,
      register,
      verifyCode,
      resendCode,
      forgotPassword,
      resetPassword,
      selectRole,
      updateUser,
      checkAuth,
    ]
  );

  if (loading) {
    return (
      <div className="loading-screen">
        <div className="spinner"></div>
        <p>در حال بارگذاری...</p>
      </div>
    );
  }

  return <AuthContext.Provider value={contextValue}>{children}</AuthContext.Provider>;
};

const LogoutRedirect: React.FC = () => {
  const { logout } = React.useContext(AuthContext);
  const navigate = useNavigate();
  React.useEffect(() => {
    (async () => {
      try { await logout(); } catch (_) {}
      navigate('/login?from=logout', { replace: true });
    })();
  }, [logout, navigate]);
  return (
    <div className="loading-screen">
      <div className="spinner" />
      <p>در حال خروج...</p>
    </div>
  );
};

// ==================== Route Guards ====================
const ProtectedRoute: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = React.useContext(AuthContext);
  if (isAuthenticated || user || hasRoleOkFlag()) {
    return <>{children}</>;
  }
  return <Navigate to="/login" replace />;
};

const RoleGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  return <>{children}</>;
};

const SelectRolePage: React.FC = () => {
  return <SelectRole />;
};

const StripTrailingSlash: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const location = useLocation();
  React.useEffect(() => {
    const path = location.pathname || '/';
    const isLanding = path === '/';
    const isApp = path === '/app' || path.startsWith('/app/') || path.startsWith('/admin')
      || path.startsWith('/student') || path.startsWith('/teacher') || path.startsWith('/university');
    const isAuth = ['/login', '/register', '/verify', '/forgot-password', '/reset-password', '/select-role', '/logout'].includes(path);
    document.body.classList.toggle('az-landing', isLanding);
    document.body.classList.toggle('az-app', isApp);
    document.body.classList.toggle('az-auth', isAuth);
    return () => {
      document.body.classList.remove('az-landing', 'az-app', 'az-auth');
    };
  }, [location.pathname]);
  if (location.pathname.length > 1 && location.pathname.endsWith('/')) {
    return <Navigate to={`${location.pathname.replace(/\/+$/, '')}${location.search}${location.hash}`} replace />;
  }
  return <>{children}</>;
};

const AdminGuard: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { isAuthenticated, user } = React.useContext(AuthContext);
  if (!isAuthenticated || !user) {
    return <Navigate to="/login" replace />;
  }
  if (user.role !== 'admin') {
    return <Navigate to="/app" replace />;
  }
  return <>{children}</>;
};

// ==================== Loading Component ====================
const NotFoundPage: React.FC = () => {
  const navigate = useNavigate();
  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'center',
        alignItems: 'center',
        height: '100vh',
        flexDirection: 'column',
        gap: '20px',
      }}
    >
      <h1 style={{ fontSize: '3rem', color: '#64748b' }}>۴۰۴</h1>
      <p style={{ fontSize: '1.2rem', color: '#94a3b8' }}>صفحه مورد نظر یافت نشد</p>
      <button
        onClick={() => navigate('/', { replace: true })}
        style={{
          padding: '12px 24px',
          background: '#2563eb',
          color: 'white',
          border: 'none',
          borderRadius: '8px',
          cursor: 'pointer',
        }}
      >
        بازگشت به صفحه اصلی
      </button>
    </div>
  );
};

const LoadingScreen = () => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'center',
      alignItems: 'center',
      minHeight: '100vh',
      backgroundColor: '#f8fafc',
      flexDirection: 'column',
      gap: '20px',
    }}
  >
    <div className="spinner-large" />
    <p style={{ color: '#64748b', fontSize: '1.1rem' }}>در حال بارگذاری آزمونیک...</p>
    <style>{`
      .spinner-large {
        width: 60px;
        height: 60px;
        border: 5px solid #e2e8f0;
        border-top: 5px solid #2563eb;
        border-radius: 50%;
        animation: spin 1s linear infinite;
      }
      @keyframes spin {
        to {
          transform: rotate(360deg);
        }
      }
    `}</style>
  </div>
);

// ==================== Main App ====================
const RootApp = () => {
  return (
    <BrowserRouter>
      <AuthProvider>
        <EntitlementsProvider>
        <StripTrailingSlash>
        <React.Suspense fallback={<LoadingScreen />}>
        <Routes>
          <Route path="/" element={<Landing />} />
          <Route path="/login" element={<Login />} />
          <Route path="/logout" element={<LogoutRedirect />} />
          <Route path="/register" element={<Register />} />
          <Route path="/verify" element={<VerifyCode />} />
          <Route path="/forgot-password" element={<ForgotPassword />} />
          <Route path="/reset-password" element={<ResetPassword />} />
          <Route path="/select-role" element={<SelectRolePage />} />
          <Route
            path="/admin/content"
            element={
              <ProtectedRoute>
                <AdminGuard>
                  <AdminContentPage />
                </AdminGuard>
              </ProtectedRoute>
            }
          />
          <Route
            path="/admin/*"
            element={
              <ProtectedRoute>
                <AdminGuard>
                  <AdminDashboard />
                </AdminGuard>
              </ProtectedRoute>
            }
          />
          
          <Route path="/about" element={<AboutPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/blog" element={<BlogPage />} />
          <Route path="/blog/:slug" element={<BlogPage />} />
          <Route path="/contact" element={<ContactPage />} />
          <Route path="/faq" element={<FAQPage />} />
          <Route path="/guide/:panel" element={<PanelGuidePage />} />

          <Route
            path="/app"
            element={
              <ProtectedRoute>
                <App />
              </ProtectedRoute>
            }
          />
          <Route
            path="/app/*"
            element={
              <ProtectedRoute>
                <App />
              </ProtectedRoute>
            }
          />

          <Route
            path="/app/take-class-exam"
            element={
              <ProtectedRoute>
                <TakeClassExam />
              </ProtectedRoute>
            }
          />

          <Route
            path="/student/*"
            element={
              <ProtectedRoute>
                <App />
              </ProtectedRoute>
            }
          />

          <Route
            path="/teacher/*"
            element={
              <ProtectedRoute>
                <App />
              </ProtectedRoute>
            }
          />

          <Route
            path="/university/*"
            element={
              <ProtectedRoute>
                <App />
              </ProtectedRoute>
            }
          />

          <Route path="/dashboard" element={<Navigate to="/app" replace />} />
          <Route path="/dashboard/*" element={<Navigate to="/app" replace />} />
          <Route path="/panel" element={<Navigate to="/app" replace />} />
          <Route path="/panel/*" element={<Navigate to="/app" replace />} />
          <Route path="/home" element={<Navigate to="/" replace />} />

          <Route path="*" element={<NotFoundPage />} />
        </Routes>
        </React.Suspense>
        </StripTrailingSlash>
        </EntitlementsProvider>
      </AuthProvider>
    </BrowserRouter>
  );
};

// ==================== Render ====================
const rootElement = document.getElementById('root');
if (!rootElement) throw new Error('Root element not found');
const root = ReactDOM.createRoot(rootElement);

root.render(
  <RootApp />
);