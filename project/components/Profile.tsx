// src/components/Profile.tsx
import React, { useMemo, useState } from 'react';
import {
  FiUser, FiMail, FiLock, FiSave, FiX, FiCamera, FiCheckCircle,
  FiAlertCircle, FiPhone, FiMapPin, FiBookOpen, FiBriefcase,
  FiEdit3, FiShield, FiAward
} from 'react-icons/fi';
import api from '../services/api';


// تبدیل تاریخ میلادی و شمسی بدون وابستگی خارجی
const div = (a: number, b: number) => Math.floor(a / b);

const gregorianToJalali = (gy: number, gm: number, gd: number) => {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  gy -= gy <= 1600 ? 621 : 1600;
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 365 * gy + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) - 80 + gd + gdm[gm - 1];
  jy += 33 * div(days, 12053);
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { jy, jm, jd };
};

const jalaliToGregorian = (jy: number, jm: number, jd: number) => {
  jy -= jy > 979 ? 979 : 0;
  let days = 365 * jy + div(jy, 33) * 8 + div((jy % 33) + 3, 4) + 78 + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 1600 + 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    gy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const sal_a = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  for (; gm <= 12 && gd > sal_a[gm]; gm++) gd -= sal_a[gm];
  return { gy, gm, gd };
};

const pad2 = (n: number) => String(n).padStart(2, '0');
const jalaliToIso = (jy: string, jm: string, jd: string) => {
  if (!jy || !jm || !jd) return '';
  const g = jalaliToGregorian(Number(jy), Number(jm), Number(jd));
  return `${g.gy}-${pad2(g.gm)}-${pad2(g.gd)}`;
};
const isoToJalaliParts = (value?: string) => {
  if (!value) return { jy: '', jm: '', jd: '' };
  const [y, m, d] = String(value).slice(0, 10).split('-').map(Number);
  if (!y || !m || !d) return { jy: '', jm: '', jd: '' };
  const j = gregorianToJalali(y, m, d);
  return { jy: String(j.jy), jm: String(j.jm), jd: String(j.jd) };
};

const jalaliMonths = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];
const currentJalaliYear = gregorianToJalali(new Date().getFullYear(), new Date().getMonth() + 1, new Date().getDate()).jy;

interface ProfileProps {
  user: any;
  onUpdate: (updatedUser: any) => void;
}

type Tab = 'profile' | 'education' | 'security';

const toDateInput = (value?: string) => {
  if (!value) return '';
  try { return new Date(value).toISOString().slice(0, 10); } catch { return String(value).slice(0, 10); }
};

const roleLabel = (role?: string) => {
  if (role === 'teacher') return 'معلم';
  if (role === 'university') return 'دانشجو';
  if (role === 'student') return 'دانش‌آموز';
  return 'کاربر';
};

const educationOptions = [
  { value: '', label: 'انتخاب کنید' },
  { value: 'elementary', label: 'ابتدایی' },
  { value: 'middle', label: 'متوسطه اول' },
  { value: 'high_school', label: 'متوسطه دوم / دبیرستان' },
  { value: 'university', label: 'دانشگاه' },
];

const gradeOptions = [
  '', 'اول', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم',
  'هفتم', 'هشتم', 'نهم', 'دهم', 'یازدهم', 'دوازدهم',
  'کاردانی', 'کارشناسی', 'کارشناسی ارشد', 'دکتری'
];

const Profile: React.FC<ProfileProps> = ({ user, onUpdate }) => {
  const [activeTab, setActiveTab] = useState<Tab>('profile');
  const [form, setForm] = useState({
    name: user?.name || '',
    email: user?.email || '',
    avatar: user?.avatar || user?.avatar_url || '',
    national_id: user?.national_id || '',
    birth_date: user?.birth_date ? String(user.birth_date).slice(0, 10) : '',
    gender: user?.gender || '',
    parent_phone: user?.parent_phone || '',
    education_level: user?.education_level || '',
    grade: user?.grade || '',
    field_of_study: user?.field_of_study || '',
    school_name: user?.school_name || '',
    university_name: user?.university_name || '',
    province: user?.province || '',
    city: user?.city || '',
    address: user?.address || '',
    postal_code: user?.postal_code || '',
    bio: user?.bio || '',
  });
  const initialBirthJalali = isoToJalaliParts(user?.birth_date);
  const [birthJalali, setBirthJalali] = useState(initialBirthJalali);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  const [loading, setLoading] = useState(false);

  const completion = useMemo(() => {
    const required = ['name', 'national_id', 'birth_date', 'gender', 'province', 'city'];
    if (user?.role === 'student') required.push('education_level', 'grade', 'school_name');
    if (form.education_level === 'high_school') required.push('field_of_study');
    if (user?.role === 'university') required.push('grade', 'field_of_study', 'university_name');
    if (user?.role === 'teacher') required.push('field_of_study', 'school_name');
    const keys = required;
    const filled = keys.filter(k => String((form as any)[k] || '').trim()).length;
    return Math.round((filled / keys.length) * 100);
  }, [form, user?.role]);

  const setField = (key: string, value: string) => setForm(prev => ({ ...prev, [key]: value }));
  const setBirthPart = (key: 'jy' | 'jm' | 'jd', value: string) => {
    const next = { ...birthJalali, [key]: value };
    setBirthJalali(next);
    setField('birth_date', jalaliToIso(next.jy, next.jm, next.jd));
  };

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 4000);
  };

  const handleUpdateProfile = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setLoading(true);
    setMessage(null);
    try {
      const payload = { ...form, role: user?.role || 'student' };
      const response = await api.post('/auth/profile', payload);
      if (!response.data.success) {
        showMessage('error', response.data.message || 'خطا در به‌روزرسانی');
        return;
      }

      // پاسخ همین endpoint باید user کامل را از دیتابیس برگرداند؛ به /auth/me وابسته نمی‌شویم
      // چون ممکن است نسخه قدیمی /auth/me روی سرور هنوز فیلدهای جدید را برنگرداند.
      const dbUser = response.data?.data?.user;
      if (!dbUser) {
        showMessage('error', 'ذخیره پروفایل پاسخ معتبر برنگرداند. لطفاً بک‌اند را بررسی کنید.');
        return;
      }

      const mustMatch = ['name', 'national_id', 'birth_date', 'gender', 'education_level', 'grade', 'field_of_study', 'school_name', 'university_name', 'province', 'city'];
      const mismatch = mustMatch.some((key) => {
        const submitted = String((payload as any)[key] || '').slice(0, 10).trim();
        const stored = String((dbUser as any)[key] || '').slice(0, 10).trim();
        return submitted && submitted !== stored;
      });

      // اگر سرور success داده و user برگشته، ذخیره را موفق در نظر می‌گیریم.
      // بعضی مسیرهای سازگار قدیمی profile_saved برنمی‌گردانند، پس نبودن آن نباید خطای قرمز بسازد.
      if (mismatch && response.data?.data?.profile_saved === false) {
        showMessage('error', response.data.message || 'اطلاعات پروفایل ذخیره نشد');
        return;
      }

      const updatedUser = { ...user, ...dbUser };
      localStorage.setItem('user', JSON.stringify(updatedUser));
      onUpdate(updatedUser);
      showMessage('success', response.data.message || (dbUser.profile_completed ? 'پروفایل شما کامل و ذخیره شد' : 'اطلاعات ذخیره شد؛ برای تکمیل پروفایل موارد ضروری را کامل کنید'));
    } catch (error: any) {
      showMessage('error', error.response?.data?.message || 'خطا در ارتباط با سرور');
    } finally {
      setLoading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPassword !== confirmPassword) return showMessage('error', 'رمز عبور جدید و تکرار آن مطابقت ندارند');
    if (newPassword.length < 8) return showMessage('error', 'رمز عبور جدید باید حداقل ۸ کاراکتر باشد');
    setLoading(true);
    try {
      const response = await api.post('/auth/profile/password', { currentPassword, newPassword });
      if (response.data.success && !response.data.message?.includes('نقش کاربری')) {
        showMessage('success', response.data.message || 'رمز عبور با موفقیت تغییر کرد');
        setCurrentPassword(''); setNewPassword(''); setConfirmPassword('');
      } else {
        showMessage('error', 'رمز عبور تغییر نکرد. بک‌اند هنوز نسخه جدید تغییر رمز را اجرا نمی‌کند.');
      }
    } catch (error: any) {
      showMessage('error', error.response?.data?.message || 'خطا در ارتباط با سرور');
    } finally { setLoading(false); }
  };

  const handleAvatarChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 80 * 1024) return showMessage('error', 'حجم تصویر پروفایل باید کمتر از ۸۰ کیلوبایت باشد');
    const reader = new FileReader();
    reader.onloadend = () => setField('avatar', reader.result as string);
    reader.readAsDataURL(file);
  };

  const isStudent = user?.role === 'student';
  const isUniversity = user?.role === 'university';
  const isTeacher = user?.role === 'teacher';

  return (
    <div className="profile-page" dir="rtl">
      <div className="profile-hero">
        <div className="hero-pattern" />
        <div className="hero-main">
          <div className="avatar-wrap">
            {form.avatar ? <img src={form.avatar} alt="avatar" /> : <div className="avatar-fallback">{form.name?.charAt(0) || 'آ'}</div>}
            <label className="avatar-btn" title="تغییر تصویر پروفایل">
              <FiCamera />
              <input type="file" accept="image/*" onChange={handleAvatarChange} hidden />
            </label>
          </div>
          <div className="hero-info">
            <h1>{form.name || 'تکمیل پروفایل'}</h1>
            <p>{roleLabel(user?.role)} آزمونیک</p>
            <div className="hero-badges">
              <span><FiPhone /> {user?.phone || 'شماره ثبت نشده'}</span>
              {form.email && <span><FiMail /> {form.email}</span>}
            </div>
          </div>
        </div>
        <div className="complete-card">
          <div className="complete-num">{completion}%</div>
          <div className="complete-text">تکمیل پروفایل</div>
          <div className="complete-bar"><span style={{ width: `${completion}%` }} /></div>
        </div>
      </div>

      {message && <div className={`profile-message ${message.type}`}>{message.type === 'success' ? <FiCheckCircle /> : <FiAlertCircle />} {message.text}</div>}

      <div className="profile-shell">
        <aside className="profile-tabs">
          <button className={activeTab === 'profile' ? 'active' : ''} onClick={() => setActiveTab('profile')}><FiUser /> اطلاعات پایه</button>
          <button className={activeTab === 'education' ? 'active' : ''} onClick={() => setActiveTab('education')}><FiBookOpen /> اطلاعات تحصیلی</button>
          <button className={activeTab === 'security' ? 'active' : ''} onClick={() => setActiveTab('security')}><FiShield /> امنیت حساب</button>
        </aside>

        <main className="profile-panel">
          {completion < 100 && <div className="incomplete-alert"><FiAlertCircle /> برای تکمیل پروفایل، فیلدهای ضروری مثل کد ملی، تاریخ تولد، شهر و اطلاعات تحصیلی را کامل کنید.</div>}
          {activeTab !== 'security' ? (
            <form onSubmit={handleUpdateProfile}>
              {activeTab === 'profile' && (
                <div className="form-grid">
                  <div className="section-title"><FiEdit3 /> اطلاعات شخصی</div>
                  <label>نام و نام خانوادگی<input value={form.name} onChange={e => setField('name', e.target.value)} required /></label>
                  <label>شماره موبایل<input value={user?.phone || ''} disabled /></label>
                  <label>ایمیل<input type="email" value={form.email} onChange={e => setField('email', e.target.value)} placeholder="مثلاً name@example.com" /></label>
                  <label>کد ملی<input value={form.national_id} onChange={e => setField('national_id', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="۱۰ رقم" maxLength={10} /></label>
                  <label className="birth-date-field">تاریخ تولد شمسی
                    <div className="jalali-date-grid">
                      <select value={birthJalali.jd} onChange={e => setBirthPart('jd', e.target.value)}>
                        <option value="">روز</option>
                        {Array.from({ length: 31 }, (_, i) => i + 1).map(d => <option key={d} value={d}>{d.toLocaleString('fa-IR')}</option>)}
                      </select>
                      <select value={birthJalali.jm} onChange={e => setBirthPart('jm', e.target.value)}>
                        <option value="">ماه</option>
                        {jalaliMonths.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
                      </select>
                      <select value={birthJalali.jy} onChange={e => setBirthPart('jy', e.target.value)}>
                        <option value="">سال</option>
                        {Array.from({ length: 90 }, (_, i) => currentJalaliYear - 6 - i).map(y => <option key={y} value={y}>{y.toLocaleString('fa-IR')}</option>)}
                      </select>
                    </div>
                  </label>
                  <label>جنسیت<select value={form.gender} onChange={e => setField('gender', e.target.value)}><option value="">انتخاب کنید</option><option value="male">آقا</option><option value="female">خانم</option><option value="other">ترجیح می‌دهم نگویم</option></select></label>
                  {isStudent && <label>شماره ولی / همراه اضطراری<input value={form.parent_phone} onChange={e => setField('parent_phone', e.target.value.replace(/\D/g, '').slice(0, 11))} placeholder="09xxxxxxxxx" maxLength={11} /></label>}
                  <label>استان<input value={form.province} onChange={e => setField('province', e.target.value)} placeholder="مثلاً یزد" /></label>
                  <label>شهر<input value={form.city} onChange={e => setField('city', e.target.value)} placeholder="مثلاً یزد" /></label>
                  <label>کد پستی<input value={form.postal_code} onChange={e => setField('postal_code', e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder="اختیاری" maxLength={10} /></label>
                  <label className="full">آدرس<textarea value={form.address} onChange={e => setField('address', e.target.value)} rows={2} placeholder="آدرس محل سکونت یا محل تحصیل..." /></label>
                  <label className="full">درباره من<textarea value={form.bio} onChange={e => setField('bio', e.target.value)} rows={4} placeholder="چند خط درباره هدف تحصیلی یا کاری خود بنویسید..." /></label>
                </div>
              )}

              {activeTab === 'education' && (
                <div className="form-grid">
                  <div className="section-title"><FiAward /> تکمیل اطلاعات متناسب با نقش: {roleLabel(user?.role)}</div>

                  {isStudent && <>
                    <label>مقطع تحصیلی<select value={form.education_level} onChange={e => setField('education_level', e.target.value)}>{educationOptions.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}</select></label>
                    <label>پایه / کلاس<select value={form.grade} onChange={e => setField('grade', e.target.value)}>{gradeOptions.map(g => <option key={g} value={g}>{g || 'انتخاب کنید'}</option>)}</select></label>
                    {form.education_level === 'high_school' && <label>رشته دبیرستان<input value={form.field_of_study} onChange={e => setField('field_of_study', e.target.value)} placeholder="مثلاً تجربی، ریاضی، انسانی" /></label>}
                    <label>نام مدرسه<input value={form.school_name} onChange={e => setField('school_name', e.target.value)} placeholder="اختیاری" /></label>
                  </>}

                  {isUniversity && <>
                    <label>رشته تحصیلی<input value={form.field_of_study} onChange={e => setField('field_of_study', e.target.value)} placeholder="مثلاً مهندسی کامپیوتر" /></label>
                    <label>مقطع<select value={form.grade} onChange={e => setField('grade', e.target.value)}>{gradeOptions.slice(13).map(g => <option key={g} value={g}>{g || 'انتخاب کنید'}</option>)}</select></label>
                    <label>نام دانشگاه<input value={form.university_name} onChange={e => setField('university_name', e.target.value)} placeholder="نام دانشگاه" /></label>
                  </>}

                  {isTeacher && <>
                    <label>حوزه تدریس / تخصص<input value={form.field_of_study} onChange={e => setField('field_of_study', e.target.value)} placeholder="مثلاً ریاضی، فیزیک، زبان" /></label>
                    <label>مدرسه / مرکز آموزشی<input value={form.school_name} onChange={e => setField('school_name', e.target.value)} placeholder="اختیاری" /></label>
                    <label>مقطع‌های تدریس<input value={form.grade} onChange={e => setField('grade', e.target.value)} placeholder="مثلاً دهم تا دوازدهم" /></label>
                  </>}
                </div>
              )}

              <div className="form-actions"><button type="submit" disabled={loading}><FiSave /> {loading ? 'در حال ذخیره...' : 'ذخیره اطلاعات'}</button></div>
            </form>
          ) : (
            <form onSubmit={handleChangePassword} className="security-form">
              <div className="section-title"><FiLock /> تغییر رمز عبور</div>
              <label>رمز عبور فعلی<input type="password" value={currentPassword} onChange={e => setCurrentPassword(e.target.value)} required /></label>
              <label>رمز عبور جدید<input type="password" value={newPassword} onChange={e => setNewPassword(e.target.value)} required minLength={8} /></label>
              <label>تکرار رمز عبور جدید<input type="password" value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} required minLength={8} /></label>
              <div className="form-actions"><button type="submit" disabled={loading}><FiLock /> {loading ? 'در حال تغییر...' : 'تغییر رمز عبور'}</button></div>
            </form>
          )}
        </main>
      </div>

      <style>{`
        .profile-page{max-width:1100px;margin:0 auto;padding:8px 0 24px;direction:rtl}
        .profile-hero{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:18px;color:#0f172a;display:flex;justify-content:space-between;gap:16px;align-items:center;flex-wrap:wrap}
        .hero-pattern{display:none}
        .hero-main{display:flex;gap:14px;align-items:center;min-width:0}
        .avatar-wrap{position:relative;flex-shrink:0}
        .avatar-wrap img,.avatar-fallback{width:72px;height:72px;border-radius:16px;object-fit:cover;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;font-size:1.6rem;font-weight:800}
        .avatar-btn{position:absolute;bottom:-4px;right:-4px;width:32px;height:32px;border-radius:10px;background:#1e40af;color:#fff;display:flex;align-items:center;justify-content:center;cursor:pointer}
        .hero-info h1{margin:0 0 4px;font-size:1.25rem}
        .hero-info p{margin:0 0 8px;color:#64748b}
        .hero-badges{display:flex;gap:6px;flex-wrap:wrap}
        .hero-badges span{display:inline-flex;align-items:center;gap:6px;background:#eff6ff;color:#1e40af;padding:4px 10px;border-radius:999px;font-size:.78rem}
        .complete-card{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:14px;min-width:150px}
        .complete-num{font-size:1.6rem;font-weight:800;color:#1e40af}
        .complete-text{font-size:.8rem;color:#64748b}
        .complete-bar{height:8px;background:#e2e8f0;border-radius:8px;margin-top:10px;overflow:hidden}
        .complete-bar span{display:block;height:100%;background:#1e40af;border-radius:8px}
        .profile-message{display:flex;align-items:center;gap:8px;margin:14px 0;padding:12px 14px;border-radius:12px;font-weight:700}
        .profile-message.success{background:#ecfdf5;color:#047857}
        .profile-message.error{background:#fef2f2;color:#b91c1c}
        .profile-shell{display:grid;grid-template-columns:220px minmax(0,1fr);gap:14px;margin-top:14px}
        .profile-tabs{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:8px;height:max-content}
        .profile-tabs button{width:100%;display:flex;align-items:center;gap:8px;border:0;background:transparent;padding:10px 12px;border-radius:10px;cursor:pointer;font-family:inherit;font-weight:700;color:#64748b}
        .profile-tabs button.active{background:#eff6ff;color:#1e40af}
        .profile-panel{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:18px;min-width:0}
        .incomplete-alert{display:flex;align-items:flex-start;gap:8px;background:#fffbeb;color:#92400e;border:1px solid #fde68a;border-radius:12px;padding:10px 12px;margin-bottom:14px;font-size:.84rem;line-height:1.7}
        .form-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
        .section-title{grid-column:1/-1;display:flex;align-items:center;gap:8px;font-weight:800;margin-bottom:4px}
        .profile-panel label{display:flex;flex-direction:column;gap:6px;font-size:.85rem;font-weight:700;color:#334155}
        .profile-panel input,.profile-panel select,.profile-panel textarea{border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;font-family:inherit;background:#f8fafc}
        .profile-panel input:focus,.profile-panel select:focus,.profile-panel textarea:focus{outline:none;border-color:#1e40af;background:#fff}
        .jalali-date-grid{display:grid;grid-template-columns:1fr 1.2fr 1fr;gap:6px}
        .full{grid-column:1/-1}
        .form-actions{display:flex;justify-content:flex-end;margin-top:16px}
        .form-actions button{display:flex;align-items:center;gap:8px;border:0;border-radius:12px;background:#1e40af;color:#fff;padding:11px 18px;font-family:inherit;font-weight:700;cursor:pointer}
        .security-form{display:grid;gap:12px;max-width:480px}
        @media(max-width:860px){
          .profile-shell{grid-template-columns:1fr}
          .profile-tabs{display:flex;gap:4px;position:sticky;top:60px;z-index:5}
          .profile-tabs button{justify-content:center;font-size:.78rem;padding:9px 6px}
          .form-grid{grid-template-columns:1fr}
          .complete-card{width:100%}
        }
        @media(max-width:560px){
          .hero-main{width:100%}
          .form-actions button{width:100%;justify-content:center}
          .jalali-date-grid{grid-template-columns:1fr}
        }
      
      `}</style>
    </div>
  );
};

export default Profile;