// src/components/teacher/ClassManager.tsx
import React, { useEffect, useMemo, useState } from 'react';
import {
  FiPlus, FiUsers, FiCopy, FiTrash2, FiCheck, FiX,
  FiBookOpen, FiBarChart2, FiLink, FiCalendar, FiSearch, FiRefreshCw,
  FiFileText, FiTrendingUp, FiShield, FiGrid, FiAlertCircle
} from 'react-icons/fi';
import { classService, Class, ClassMember } from '../../services/classService';
import ClassExamManager from './ClassExamManager';
import ClassProgress from './ClassProgress';

interface ClassManagerProps {
  teacherId: number;
  teacherName: string;
  userRole?: string;
  limits?: {
    maxClasses: number;
    maxStudentsPerClass: number;
    classesCount: number;
    requiresSubscription?: boolean;
  };
}

type TabKey = 'students' | 'exams' | 'stats';

const roleText = (role: string) => role === 'university' ? 'استاد / دانشجو' : role === 'teacher' ? 'معلم' : 'کاربر';
const fa = (v: any) => String(v ?? 0).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);

const ClassManager: React.FC<ClassManagerProps> = ({ teacherId, teacherName, userRole = 'teacher', limits }) => {
  const [classes, setClasses] = useState<Class[]>([]);
  const [selectedClass, setSelectedClass] = useState<Class | null>(null);
  const [members, setMembers] = useState<ClassMember[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [activeTab, setActiveTab] = useState<TabKey>('students');
  const [search, setSearch] = useState('');
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  const [showCreate, setShowCreate] = useState(false);
  const [showInvite, setShowInvite] = useState(false);
  const [creating, setCreating] = useState(false);
  const [deleteState, setDeleteState] = useState<'idle' | 'confirm' | 'loading' | 'success' | 'error'>('idle');
  const [deleteError, setDeleteError] = useState('');
  const [newClass, setNewClass] = useState({ name: '', subject: '', grade_level: '', description: '' });

  const maxClasses = Number(limits?.maxClasses ?? 0);
  const maxStudents = Number(limits?.maxStudentsPerClass ?? 0);
  const needsSubscription = Boolean(limits?.requiresSubscription);
  const unlimitedClasses = !needsSubscription && maxClasses >= 99999;
  const canCreate = !needsSubscription && (unlimitedClasses || classes.length < maxClasses);
  const maxClassesLabel = unlimitedClasses ? 'نامحدود' : fa(maxClasses);

  const students = members.filter(m => m.role === 'student');
  const teachers = members.filter(m => m.role === 'teacher');

  const filteredClasses = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return classes;
    return classes.filter(cls => [cls.name, cls.subject, cls.grade_level, cls.class_code].some(v => String(v || '').toLowerCase().includes(q)));
  }, [classes, search]);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3500);
  };

  useEffect(() => { loadClasses(); }, []);

  const loadClasses = async () => {
    setRefreshing(true);
    try {
      const result = await classService.getMyClasses();
      if (result.success && result.classes) {
        setClasses(result.classes);
        const current = selectedClass && result.classes.find(c => c.id === selectedClass.id) ? selectedClass : result.classes[0] || null;
        setSelectedClass(current);
        if (current) await loadMembers(current.id);
      } else {
        showMessage('error', result.message || 'خطا در دریافت کلاس‌ها');
      }
    } catch (_) {
      showMessage('error', 'خطا در ارتباط با سرور');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const loadMembers = async (classId: number) => {
    const result = await classService.getClassMembers(classId);
    if (result.success && result.members) setMembers(result.members);
  };

  const selectClass = async (cls: Class, tab: TabKey = 'students') => {
    setSelectedClass(cls);
    setActiveTab(tab);
    await loadMembers(cls.id);
  };

  const copyCode = async (code: string) => {
    await navigator.clipboard.writeText(code);
    showMessage('success', 'کد کلاس کپی شد');
  };

  const createClass = async () => {
    if (!canCreate) return showMessage('error', `سقف ${fa(maxClasses)} کلاس در پلن شما کامل شده است`);
    if (!newClass.name.trim()) return showMessage('error', 'نام کلاس الزامی است');
    setCreating(true);
    try {
      const result = await classService.createClass(newClass);
      if (result.success) {
        setShowCreate(false);
        setNewClass({ name: '', subject: '', grade_level: '', description: '' });
        showMessage('success', 'کلاس با موفقیت ایجاد شد');
        await loadClasses();
      } else showMessage('error', result.message || 'خطا در ایجاد کلاس');
    } finally { setCreating(false); }
  };

  const removeMember = async (member: ClassMember) => {
    if (!selectedClass) return;
    if (!confirm(`آیا از حذف ${member.name || 'این کاربر'} از کلاس مطمئن هستید؟`)) return;
    const result = await classService.removeMember(selectedClass.id, member.user_id);
    if (result.success) {
      showMessage('success', 'عضو از کلاس حذف شد');
      await loadMembers(selectedClass.id);
    } else showMessage('error', result.message || 'خطا در حذف عضو');
  };


  const openDeleteModal = () => {
    if (!selectedClass) return;
    setDeleteError('');
    setDeleteState('confirm');
  };

  const closeDeleteModal = () => {
    if (deleteState === 'loading') return;
    const wasSuccess = deleteState === 'success';
    setDeleteState('idle');
    setDeleteError('');
    if (wasSuccess) {
      setSelectedClass(null);
      loadClasses();
    }
  };

  const confirmDeleteClass = async () => {
    if (!selectedClass) return;
    const deleting = selectedClass;
    setDeleteState('loading');
    setDeleteError('');
    const result = await classService.deleteClass(deleting.id);
    if (result?.success) {
      setClasses(prev => prev.filter(c => c.id !== deleting.id));
      setDeleteState('success');
      showMessage('success', result.message || 'کلاس با موفقیت حذف شد');
      setTimeout(async () => {
        setDeleteState('idle');
        setSelectedClass(null);
        await loadClasses();
      }, 1200);
    } else {
      setDeleteState('error');
      setDeleteError(result?.message || 'خطا در حذف کلاس. لطفاً دوباره تلاش کنید.');
    }
  };

  if (loading) {
    return <div className="cm-loading" dir="rtl"><div className="cm-spinner" /><p>در حال بارگذاری کلاس‌ها...</p><style>{styles}</style></div>;
  }

  return (
    <div className="class-manager-pro" dir="rtl">
      {message && <div className={`cm-toast ${message.type}`}>{message.type === 'success' ? <FiCheck /> : <FiX />}<span>{message.text}</span></div>}

      <section className="cm-hero">
        <div className="cm-hero-bg" />
        <div className="cm-hero-content">
          <div>
            <span className="cm-kicker"><FiShield /> پنل {roleText(userRole)}</span>
            <h1>مدیریت کلاس‌ها</h1>
            <p>{teacherName} عزیز، کلاس‌ها، دانش‌آموزان، آزمون‌ها و گزارش پیشرفت را یکجا مدیریت کنید.</p>
          </div>
          <button className="cm-create" onClick={() => { if (needsSubscription) return showMessage('error', 'برای ساخت کلاس باید اشتراک فعال داشته باشید.'); setShowCreate(true); }} disabled={!canCreate}><FiPlus /> {needsSubscription ? 'نیاز به اشتراک' : (canCreate ? 'کلاس جدید' : 'سقف کلاس‌ها کامل است')}</button>
        </div>
      </section>

      {needsSubscription && (
        <div className="cm-help" style={{ margin: '0 0 16px' }}>
          <FiAlertCircle />
          اشتراک فعالی ندارید. کلاس‌های قبلی را می‌بینید، اما ساخت کلاس جدید و گذاشتن آزمون در کلاس تا خرید اشتراک بسته است.
        </div>
      )}

      <section className="cm-stats">
        {[
          { icon: <FiGrid />, label: 'کلاس‌ها', value: `${fa(classes.length)} / ${maxClassesLabel}`, color: '#1e40af' },
          { icon: <FiUsers />, label: 'دانش‌آموزان کلاس', value: fa(students.length), color: '#3b82f6' },
          { icon: <FiFileText />, label: 'تب فعال', value: activeTab === 'students' ? 'اعضا' : activeTab === 'exams' ? 'آزمون‌ها' : 'آمار', color: '#10b981' },
          { icon: <FiTrendingUp />, label: 'ظرفیت', value: `${fa(students.length)} / ${fa(maxStudents)}`, color: '#f59e0b' }
        ].map((item, i) => <div className="cm-stat" key={i} style={{ '--c': item.color } as React.CSSProperties}><div>{item.icon}</div><strong>{item.value}</strong><span>{item.label}</span></div>)}
      </section>

      <section className="cm-layout">
        <aside className="cm-sidebar">
          <div className="cm-side-head"><h3>کلاس‌های من</h3><button onClick={loadClasses}><FiRefreshCw className={refreshing ? 'spin' : ''} /></button></div>
          <div className="cm-search"><FiSearch /><input value={search} onChange={e => setSearch(e.target.value)} placeholder="جستجوی کلاس یا کد..." /></div>
          <div className="cm-class-list">
            {filteredClasses.length === 0 ? <div className="cm-empty-mini"><FiBookOpen /><p>کلاسی پیدا نشد</p></div> : filteredClasses.map(cls => (
              <button key={cls.id} className={`cm-class-item ${selectedClass?.id === cls.id ? 'active' : ''}`} onClick={() => selectClass(cls)}>
                <div className="cm-class-icon"><FiBookOpen /></div>
                <div className="cm-class-info"><strong>{cls.name}</strong><span>{cls.subject || 'بدون درس'} · {cls.grade_level || 'بدون پایه'}</span><small><FiLink /> {cls.class_code}</small></div>
                <span className="cm-copy" onClick={(e) => { e.stopPropagation(); copyCode(cls.class_code); }}><FiCopy /></span>
              </button>
            ))}
          </div>
        </aside>

        <main className="cm-detail">
          {!selectedClass ? (
            <div className="cm-empty"><FiBookOpen /><h3>کلاسی انتخاب نشده</h3><p>از ستون سمت راست یک کلاس را انتخاب کنید یا کلاس جدید بسازید.</p></div>
          ) : (
            <>
              <div className="cm-detail-head">
                <div><h2>{selectedClass.name}</h2><p>{selectedClass.description || 'توضیحی برای این کلاس ثبت نشده است'}</p><div className="cm-tags"><span>{selectedClass.subject || 'درس نامشخص'}</span><span>{selectedClass.grade_level || 'پایه نامشخص'}</span><span><FiLink /> {selectedClass.class_code}</span></div></div>
                <div className="cm-head-actions"><button onClick={() => copyCode(selectedClass.class_code)}><FiCopy /> کپی کد</button><button className="danger" onClick={openDeleteModal}><FiTrash2 /> حذف کلاس</button></div>
              </div>

              <div className="cm-tabs">
                <button className={activeTab === 'students' ? 'active' : ''} onClick={() => setActiveTab('students')}><FiUsers /> اعضا ({fa(students.length)})</button>
                <button className={activeTab === 'exams' ? 'active' : ''} onClick={() => setActiveTab('exams')}><FiFileText /> آزمون‌ها</button>
                <button className={activeTab === 'stats' ? 'active' : ''} onClick={() => setActiveTab('stats')}><FiBarChart2 /> آمار</button>
              </div>

              {activeTab === 'students' && (
                <div className="cm-panel">
                  <div className="cm-panel-head"><h3>دانش‌آموزان و معلمان</h3><button onClick={() => setShowInvite(true)}><FiLink /> دعوت با کد کلاس</button></div>
                  <div className="cm-code-banner">
                    <div>
                      <small>عضویت فقط با کد کلاس</small>
                      <strong>{selectedClass.class_code}</strong>
                    </div>
                    <button type="button" onClick={() => copyCode(selectedClass.class_code)}><FiCopy /> کپی کد</button>
                  </div>
                  {students.length === 0 ? <div className="cm-empty small"><FiUsers /><p>هنوز دانش‌آموزی عضو نشده. کد کلاس را برای دانش‌آموز بفرستید تا از بخش «کلاس‌های من» با همین کد وارد شود.</p></div> : <div className="cm-member-list">{students.map(m => <div className="cm-member" key={m.id}><div className="cm-avatar">{m.avatar || m.avatar_url ? <img src={m.avatar || m.avatar_url} alt={m.name} /> : (m.name?.charAt(0) || '؟')}</div><div><strong>{m.name}</strong><span>{m.email || m.phone || 'اطلاعات تماس ثبت نشده'}</span><small><FiCalendar /> {m.joined_at ? new Date(m.joined_at).toLocaleDateString('fa-IR') : '—'}</small></div><button onClick={() => removeMember(m)}><FiTrash2 /> حذف</button></div>)}</div>}
                  {teachers.length > 0 && <div className="cm-teachers"><h4>معلمان کلاس</h4>{teachers.map(t => <div className="cm-member teacher" key={t.id}><div className="cm-avatar purple">{t.avatar || t.avatar_url ? <img src={t.avatar || t.avatar_url} alt={t.name} /> : (t.name?.charAt(0) || '؟')}</div><div><strong>{t.name}</strong><span>{t.email || t.phone || 'معلم کلاس'}</span></div></div>)}</div>}
                </div>
              )}

              {activeTab === 'exams' && <div className="cm-embed"><ClassExamManager classId={selectedClass.id} className={selectedClass.name} teacherId={teacherId} teacherName={teacherName} /></div>}
              {activeTab === 'stats' && <div className="cm-embed"><ClassProgress classId={selectedClass.id} className={selectedClass.name} teacherId={teacherId} /></div>}
            </>
          )}
        </main>
      </section>

      {showCreate && <div className="cm-modal" onClick={() => setShowCreate(false)}><div className="cm-modal-card" onClick={e => e.stopPropagation()}><div className="cm-modal-head"><h3>ایجاد کلاس جدید</h3><button onClick={() => setShowCreate(false)}><FiX /></button></div><div className="cm-form"><label>نام کلاس<input value={newClass.name} onChange={e => setNewClass(v => ({ ...v, name: e.target.value }))} placeholder="مثلاً ریاضی دوازدهم" /></label><label>درس<input value={newClass.subject} onChange={e => setNewClass(v => ({ ...v, subject: e.target.value }))} placeholder="ریاضی، فیزیک، زبان..." /></label><label>پایه<input value={newClass.grade_level} onChange={e => setNewClass(v => ({ ...v, grade_level: e.target.value }))} placeholder="دهم، یازدهم، دوازدهم..." /></label><label className="full">توضیحات<textarea value={newClass.description} onChange={e => setNewClass(v => ({ ...v, description: e.target.value }))} rows={3} /></label></div><div className="cm-modal-actions"><button onClick={() => setShowCreate(false)}>انصراف</button><button className="primary" onClick={createClass} disabled={creating}>{creating ? 'در حال ایجاد...' : 'ایجاد کلاس'}</button></div></div></div>}
      {showInvite && selectedClass && <div className="cm-modal" onClick={() => setShowInvite(false)}><div className="cm-modal-card sm" onClick={e => e.stopPropagation()}><div className="cm-modal-head"><h3>دعوت دانش‌آموز با کد</h3><button onClick={() => setShowInvite(false)}><FiX /></button></div><div className="cm-invite-body"><p>افزودن با ایمیل یا شماره وجود ندارد. دانش‌آموز فقط با کد کلاس عضو می‌شود.</p><div className="cm-code-box"><span>{selectedClass.class_code}</span><button type="button" onClick={() => copyCode(selectedClass.class_code)}><FiCopy /> کپی</button></div><ol><li>کد کلاس را کپی کنید و برای دانش‌آموز بفرستید.</li><li>دانش‌آموز با حساب خودش وارد آزمونیک شود.</li><li>در «کلاس‌های من» همین کد را وارد کند تا به کلاس بپیوندد.</li></ol><p className="cm-help"><FiAlertCircle /> ظرفیت این کلاس: {fa(students.length)} از {fa(maxStudents)} دانش‌آموز.</p></div><div className="cm-modal-actions"><button onClick={() => setShowInvite(false)}>بستن</button><button className="primary" onClick={() => copyCode(selectedClass.class_code)}>کپی کد کلاس</button></div></div></div>}


      {deleteState !== 'idle' && selectedClass && (
        <div className="cm-modal" onClick={closeDeleteModal}>
          <div className="cm-modal-card sm" onClick={e => e.stopPropagation()}>
            <div className="cm-modal-head">
              <h3>{deleteState === 'success' ? 'کلاس حذف شد' : deleteState === 'error' ? 'حذف انجام نشد' : 'حذف کلاس'}</h3>
              <button type="button" onClick={closeDeleteModal} disabled={deleteState === 'loading'}><FiX /></button>
            </div>
            {deleteState === 'confirm' && (
              <div className="cm-confirm warn">
                <FiTrash2 />
                <h4>حذف کلاس «{selectedClass.name}»</h4>
                <p>با حذف کلاس، دانش‌آموزان از آن خارج می‌شوند و دیگر به آزمون‌های این کلاس دسترسی نخواهند داشت. این کار قابل بازگشت نیست.</p>
              </div>
            )}
            {deleteState === 'loading' && (
              <div className="cm-confirm">
                <div className="cm-spinner" />
                <h4>در حال حذف کلاس...</h4>
                <p>لطفاً چند لحظه صبر کنید.</p>
              </div>
            )}
            {deleteState === 'success' && (
              <div className="cm-confirm ok">
                <FiCheck />
                <h4>کلاس با موفقیت حذف شد</h4>
                <p>کلاس «{selectedClass.name}» از فهرست کلاس‌های شما برداشته شد.</p>
              </div>
            )}
            {deleteState === 'error' && (
              <div className="cm-confirm bad">
                <FiAlertCircle />
                <h4>حذف کلاس انجام نشد</h4>
                <p>{deleteError || 'کلاس از دیتابیس پاک نشد.'}</p>
              </div>
            )}
            <div className="cm-modal-actions">
              {deleteState === 'confirm' && (
                <>
                  <button type="button" onClick={closeDeleteModal}>انصراف</button>
                  <button type="button" className="danger" onClick={confirmDeleteClass}>تأیید حذف</button>
                </>
              )}
              {deleteState === 'error' && (
                <>
                  <button type="button" onClick={closeDeleteModal}>بستن</button>
                  <button type="button" className="danger" onClick={confirmDeleteClass}>تلاش دوباره</button>
                </>
              )}
              {deleteState === 'success' && <button type="button" className="primary" onClick={closeDeleteModal}>باشه</button>}
            </div>
          </div>
        </div>
      )}
      <style>{styles}</style>
    </div>
  );
};

const styles = `
.class-manager-pro{max-width:1180px;margin:0 auto;padding:8px 0 24px;direction:rtl;color:#0f172a}
.cm-hero{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:18px 20px;margin-bottom:14px;display:flex;align-items:center;justify-content:space-between;gap:14px}
.cm-hero-bg{display:none}
.cm-hero-content{display:flex;align-items:center;justify-content:space-between;gap:14px;width:100%;flex-wrap:wrap}
.cm-kicker{display:inline-flex;align-items:center;gap:6px;background:#eff6ff;color:#1e40af;border:1px solid #dbeafe;padding:4px 10px;border-radius:999px;font-size:.75rem;font-weight:700}
.cm-hero h1{margin:8px 0 4px;font-size:1.35rem}
.cm-hero p{margin:0;color:#64748b;line-height:1.7;font-size:.88rem}
.cm-create{border:0;background:#1e40af;color:#fff;border-radius:12px;padding:10px 16px;display:flex;align-items:center;gap:8px;font-family:inherit;font-weight:700;cursor:pointer}
.cm-create:disabled{opacity:.55;cursor:not-allowed}
.cm-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-bottom:14px}
.cm-stat{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px;display:flex;flex-direction:column;gap:6px}
.cm-stat div{width:36px;height:36px;border-radius:10px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center}
.cm-stat strong{font-size:1.05rem}
.cm-stat span{color:#64748b;font-size:.75rem}
.cm-layout{display:grid;grid-template-columns:280px minmax(0,1fr);gap:12px}
.cm-sidebar,.cm-detail{background:#fff;border:1px solid #e2e8f0;border-radius:14px;overflow:hidden;min-width:0}
.cm-side-head{display:flex;justify-content:space-between;align-items:center;padding:12px 14px;border-bottom:1px solid #e2e8f0}
.cm-side-head h3{margin:0;font-size:.95rem}
.cm-side-head button{border:0;background:#f8fafc;width:36px;height:36px;border-radius:10px}
.spin{animation:spin .8s linear infinite}
.cm-search{margin:10px;display:flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;color:#64748b}
.cm-search input{border:0;outline:0;background:transparent;width:100%;font-family:inherit}
.cm-class-list{padding:0 10px 12px;max-height:620px;overflow:auto}
.cm-class-item{width:100%;border:1px solid #e2e8f0;background:#fff;border-radius:12px;padding:10px;margin:8px 0;display:flex;align-items:center;gap:10px;text-align:right;cursor:pointer;font-family:inherit}
.cm-class-item.active{border-color:#1e40af;background:#eff6ff}
.cm-class-icon,.cm-avatar{width:40px;height:40px;border-radius:10px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;flex-shrink:0;overflow:hidden}
.cm-avatar img{width:100%;height:100%;object-fit:cover}
.cm-class-info{flex:1;min-width:0}
.cm-class-info strong{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.cm-class-info span,.cm-class-info small{display:flex;align-items:center;gap:5px;color:#64748b;font-size:.72rem;margin-top:3px}
.cm-copy{width:32px;height:32px;border-radius:8px;background:#f8fafc;display:flex;align-items:center;justify-content:center;color:#64748b}
.cm-detail{padding:14px}
.cm-detail-head{border:1px solid #e2e8f0;border-radius:12px;padding:14px;display:flex;justify-content:space-between;gap:12px;align-items:flex-start;margin-bottom:12px;background:#f8fafc}
.cm-detail-head h2{margin:0 0 6px;font-size:1.1rem}
.cm-detail-head p{margin:0;color:#64748b;line-height:1.7}
.cm-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:10px}
.cm-tags span{background:#fff;border:1px solid #e2e8f0;border-radius:999px;padding:4px 10px;font-size:.72rem;color:#475569;display:flex;align-items:center;gap:5px}
.cm-head-actions{display:flex;gap:8px;flex-wrap:wrap}
.cm-head-actions button,.cm-panel-head button{border:0;border-radius:10px;padding:9px 12px;background:#1e40af;color:#fff;font-family:inherit;font-weight:700;display:flex;align-items:center;gap:6px;cursor:pointer}
.cm-head-actions .danger{background:#fef2f2;color:#b91c1c}
.cm-tabs{display:flex;gap:4px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:4px;margin-bottom:12px}
.cm-tabs button{flex:1;border:0;background:transparent;border-radius:9px;padding:9px 8px;font-family:inherit;font-weight:700;color:#64748b;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer;font-size:.82rem}
.cm-tabs button.active{background:#1e40af;color:#fff}
.cm-panel{border:1px solid #e2e8f0;border-radius:12px;padding:14px}
.cm-panel-head{display:flex;justify-content:space-between;align-items:center;gap:10px;margin-bottom:12px}
.cm-panel-head h3{margin:0}
.cm-member-list,.cm-teachers{display:flex;flex-direction:column;gap:8px}
.cm-member{display:flex;align-items:center;gap:10px;background:#f8fafc;border:1px solid #eef2f7;border-radius:12px;padding:10px}
.cm-member>div:nth-child(2){flex:1;min-width:0}
.cm-member strong{display:block}
.cm-member span,.cm-member small{display:flex;align-items:center;gap:5px;color:#64748b;font-size:.74rem;margin-top:3px}
.cm-member button{border:0;background:#fef2f2;color:#b91c1c;border-radius:10px;padding:8px 10px;font-family:inherit;font-weight:700;display:flex;align-items:center;gap:6px;cursor:pointer}
.cm-teachers{margin-top:16px}
.cm-embed{min-width:0}
.cm-empty,.cm-empty-mini{text-align:center;color:#94a3b8;padding:40px 16px}
.cm-modal{position:fixed;inset:0;background:rgba(15,23,42,.5);z-index:1000;display:flex;align-items:center;justify-content:center;padding:12px}
.cm-modal-card{background:#fff;border-radius:16px;width:min(520px,100%);max-height:92vh;overflow:auto}
.cm-modal-card.sm{width:min(400px,100%)}
.cm-modal-head{display:flex;justify-content:space-between;align-items:center;padding:14px 16px;border-bottom:1px solid #e2e8f0}
.cm-modal-head h3{margin:0}
.cm-modal-head button{border:0;background:#f8fafc;border-radius:10px;width:36px;height:36px}
.cm-form{padding:16px;display:grid;grid-template-columns:1fr 1fr;gap:12px}
.cm-form label{display:flex;flex-direction:column;gap:6px;font-weight:700;color:#334155;font-size:.85rem}
.cm-form input,.cm-form textarea{border:1px solid #e2e8f0;border-radius:10px;padding:10px 12px;font-family:inherit;background:#f8fafc}
.cm-form .full{grid-column:1/-1}
.cm-help{grid-column:1/-1;color:#92400e;background:#fffbeb;border:1px solid #fde68a;border-radius:10px;padding:10px;margin:0;font-size:.78rem;display:flex;gap:8px;align-items:center}
.cm-code-banner{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#eff6ff;border:1px solid #dbeafe;border-radius:12px;padding:12px;margin-bottom:12px;flex-wrap:wrap}
.cm-code-banner small{display:block;color:#64748b;font-size:.72rem;margin-bottom:4px}
.cm-code-banner strong{letter-spacing:2px;font-size:1.1rem;color:#1e40af}
.cm-code-banner button{border:0;background:#1e40af;color:#fff;border-radius:10px;padding:8px 12px;font-family:inherit;font-weight:700;display:flex;align-items:center;gap:6px;cursor:pointer}
.cm-invite-body{padding:16px}
.cm-invite-body p{margin:0 0 12px;color:#475569;line-height:1.8}
.cm-invite-body ol{margin:0 0 12px;padding-right:18px;color:#334155;line-height:1.9;font-size:.88rem}
.cm-code-box{display:flex;align-items:center;justify-content:space-between;gap:10px;background:#f8fafc;border:1px dashed #bfdbfe;border-radius:12px;padding:12px;margin-bottom:12px;flex-wrap:wrap}
.cm-code-box span{font-weight:800;letter-spacing:2px;font-size:1.2rem;color:#1e40af}
.cm-modal-actions{display:flex;gap:8px;padding:14px 16px;border-top:1px solid #e2e8f0}
.cm-modal-actions button{flex:1;border:0;border-radius:10px;padding:11px;font-family:inherit;font-weight:700;cursor:pointer;background:#f1f5f9}
.cm-modal-actions .primary{background:#1e40af;color:#fff}
.cm-modal-actions .danger{background:#dc2626;color:#fff}
.cm-confirm{text-align:center;padding:24px 16px;color:#64748b}
.cm-confirm h4{margin:8px 0 8px;color:#0f172a}
.cm-toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:1100;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px;display:flex;align-items:center;gap:10px}
.cm-toast.success{border-color:#a7f3d0;color:#047857}
.cm-toast.error{border-color:#fecaca;color:#b91c1c}
.cm-loading{text-align:center;padding:60px 16px}
.cm-spinner{width:36px;height:36px;border:3px solid #e2e8f0;border-top-color:#1e40af;border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 12px}
@keyframes spin{to{transform:rotate(360deg)}}
@media(max-width:900px){
  .cm-layout{grid-template-columns:1fr}
  .cm-class-list{display:flex;gap:8px;max-height:none;overflow-x:auto;padding:8px 10px 14px;-webkit-overflow-scrolling:touch}
  .cm-class-item{min-width:220px;margin:0}
  .cm-stats{grid-template-columns:repeat(2,1fr)}
}
@media(max-width:640px){
  .cm-hero-content,.cm-detail-head,.cm-panel-head,.cm-code-banner,.cm-code-box{flex-direction:column;align-items:stretch}
  .cm-create,.cm-head-actions button,.cm-panel-head button,.cm-code-banner button{width:100%;justify-content:center}
  .cm-hero h1{font-size:1.15rem}
  .cm-tabs{display:flex}
  .cm-tabs button{font-size:.72rem;padding:8px 4px}
  .cm-form,.cm-modal-actions{grid-template-columns:1fr;flex-direction:column}
  .cm-member{flex-wrap:wrap}
  .cm-toast{left:10px;right:10px;transform:none}
}
`;

export default ClassManager;
