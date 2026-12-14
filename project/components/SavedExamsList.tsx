// src/components/SavedExamsList.tsx
import React, { useState, useEffect, useMemo } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  FiFileText, FiStar, FiTrash2, FiEye, FiBarChart2, FiCalendar,
  FiCheck, FiX, FiRefreshCw, FiSearch, FiAward, FiTarget,
  FiClock, FiFilter
} from 'react-icons/fi';
import { examStorageService } from '../services/examStorageService';
import { toPersianNumbers } from '../utils/persianUtils';

interface HistoryExam {
  history_id: string;
  source: 'personal' | 'class_created' | 'class_taken' | string;
  id: number;
  exam_title: string;
  exam_type: string;
  difficulty: string;
  status: string;
  score: number;
  total_points: number;
  score_percentage: number;
  correct_count: number;
  wrong_count: number;
  created_at: string;
  completed_at?: string | null;
  time_spent?: number;
  is_favorite?: boolean;
  class_name?: string | null;
  can_delete?: boolean;
  can_favorite?: boolean;
}

interface Props {
  onViewExam: (item: HistoryExam) => void;
  onRecreateExam?: (config: any) => void;
  onNewExam?: () => void;
}

type FilterType = 'all' | 'personal' | 'class' | 'favorites' | 'recent';

const sourceLabel = (source = '') => {
  if (source === 'class_created') return 'ساخته‌شده برای کلاس';
  if (source === 'class_taken') return 'داده‌شده در کلاس';
  return 'داشبورد';
};

const scoreColor = (score = 0) => {
  if (score >= 80) return '#10b981';
  if (score >= 60) return '#3b82f6';
  if (score >= 40) return '#f59e0b';
  return '#ef4444';
};

const scoreLabel = (score = 0) => {
  if (score >= 80) return 'عالی';
  if (score >= 60) return 'خوب';
  if (score >= 40) return 'متوسط';
  return 'نیازمند تمرین';
};

const typeLabel = (type = '') => type || 'ترکیبی';

const SavedExamsList: React.FC<Props> = ({ onViewExam, onNewExam }) => {
  const navigate = useNavigate();
  const [exams, setExams] = useState<HistoryExam[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterType>('all');
  const [query, setQuery] = useState('');
  const [stats, setStats] = useState<any>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);

  useEffect(() => {
    loadExams();
    loadStats();
  }, []);

  const showMessage = (type: 'success' | 'error', text: string) => {
    setMessage({ type, text });
    setTimeout(() => setMessage(null), 3200);
  };

  const loadExams = async () => {
    setRefreshing(true);
    try {
      const result = await examStorageService.getHistory();
      if (result.success && result.exams) setExams(result.exams);
      else showMessage('error', result.message || 'خطا در بارگذاری تاریخچه');
    } catch (_) {
      showMessage('error', 'خطا در بارگذاری آزمون‌ها');
    } finally {
      setRefreshing(false);
      setLoading(false);
    }
  };

  const loadStats = async () => {
    try {
      const result = await examStorageService.getUserStats();
      if (result.success && result.stats) setStats(result.stats);
    } catch (_) {}
  };

  const handleToggleFavorite = async (exam: HistoryExam, e: React.MouseEvent) => {
    e.stopPropagation();
    if (exam.source !== 'personal') return;
    const result = await examStorageService.updateExam(exam.id, { is_favorite: !exam.is_favorite });
    if (result.success) {
      setExams((prev) => prev.map((item) => item.history_id === exam.history_id ? { ...item, is_favorite: !exam.is_favorite } : item));
      showMessage('success', exam.is_favorite ? 'از علاقه‌مندی‌ها حذف شد' : 'به علاقه‌مندی‌ها اضافه شد');
    } else {
      showMessage('error', 'خطا در بروزرسانی علاقه‌مندی');
    }
  };

  const handleDeleteExam = async (exam: HistoryExam, e: React.MouseEvent) => {
    e.stopPropagation();
    if (!exam.can_delete) return;
    if (!confirm('آیا از حذف این آزمون اطمینان دارید؟')) return;
    const result = await examStorageService.deleteExam(exam.id);
    if (result.success) {
      setExams((prev) => prev.filter((item) => item.history_id !== exam.history_id));
      showMessage('success', 'آزمون با موفقیت حذف شد');
      loadStats();
    } else {
      showMessage('error', 'خطا در حذف آزمون');
    }
  };

  const filteredExams = useMemo(() => {
    let list = exams;
    if (filter === 'personal') list = list.filter((e) => e.source === 'personal');
    if (filter === 'class') list = list.filter((e) => e.source === 'class_created' || e.source === 'class_taken');
    if (filter === 'favorites') list = list.filter((e) => e.is_favorite);
    if (filter === 'recent') list = list.slice(0, 12);
    const q = query.trim().toLowerCase();
    if (!q) return list;
    return list.filter((exam) => [exam.exam_title, exam.exam_type, exam.difficulty, exam.class_name, sourceLabel(exam.source)].some((v) => String(v || '').toLowerCase().includes(q)));
  }, [exams, query, filter]);

  const localStats = useMemo(() => {
    const favCount = exams.filter(e => e.is_favorite).length;
    const completed = exams.filter(e => e.status === 'completed').length;
    const best = exams.length ? Math.max(...exams.map(e => e.score_percentage || 0)) : 0;
    return { favCount, completed, best };
  }, [exams]);

  if (loading) {
    return (
      <div className="se-loading" dir="rtl">
        <div className="se-spinner" />
        <p>در حال بارگذاری تاریخچه آزمون‌ها...</p>
        <style>{styles}</style>
      </div>
    );
  }

  return (
    <div className="saved-exams-pro" dir="rtl">
      {message && (
        <div className={`se-toast ${message.type}`}>
          {message.type === 'success' ? <FiCheck /> : <FiX />}
          <span>{message.text}</span>
        </div>
      )}

      <section className="se-head">
        <div className="se-head-main">
          <div className="se-head-icon"><FiFileText /></div>
          <div>
            <h1>تاریخچه آزمون‌ها</h1>
            <p>{toPersianNumbers(exams.length)} آزمون در تاریخچه شما ثبت شده است</p>
          </div>
        </div>
        <button className="se-refresh" onClick={loadExams} disabled={refreshing}>
          <FiRefreshCw className={refreshing ? 'spin' : ''} /> به‌روزرسانی
        </button>
      </section>

      <section className="se-stats-grid">
        {[
          { icon: <FiFileText />, label: 'کل آزمون‌ها', value: stats?.totalExams ?? exams.length, color: '#1e40af' },
          { icon: <FiBarChart2 />, label: 'میانگین نمره', value: `${toPersianNumbers(Math.round(stats?.averageScore || 0))}٪`, color: '#3b82f6' },
          { icon: <FiAward />, label: 'بهترین نمره', value: `${toPersianNumbers(Math.round(stats?.bestScore || localStats.best || 0))}٪`, color: '#10b981' },
          { icon: <FiStar />, label: 'علاقه‌مندی‌ها', value: localStats.favCount, color: '#f59e0b' }
        ].map((item, i) => (
          <div className="se-stat" key={i} style={{ '--c': item.color } as React.CSSProperties}>
            <div className="se-stat-icon">{item.icon}</div>
            <div>
              <strong>{toPersianNumbers(item.value)}</strong>
              <span>{item.label}</span>
            </div>
          </div>
        ))}
      </section>

      <section className="se-toolbar">
        <div className="se-search">
          <FiSearch />
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="جستجوی عنوان، نوع یا سطح آزمون..." />
        </div>
        <div className="se-filters">
          {[
            { key: 'all', label: 'همه', icon: <FiFilter /> },
            { key: 'personal', label: 'داشبورد', icon: <FiFileText /> },
            { key: 'class', label: 'کلاس', icon: <FiTarget /> },
            { key: 'favorites', label: 'علاقه‌مندی', icon: <FiStar /> },
            { key: 'recent', label: 'آخرین‌ها', icon: <FiClock /> }
          ].map(item => (
            <button key={item.key} className={filter === item.key ? 'active' : ''} onClick={() => setFilter(item.key as FilterType)}>
              {item.icon}{item.label}
            </button>
          ))}
        </div>
      </section>

      {filteredExams.length === 0 ? (
        <section className="se-empty">
          <FiFileText />
          <h3>{query ? 'آزمونی با این جستجو پیدا نشد' : 'هنوز آزمونی در تاریخچه نیست'}</h3>
          <p>{query ? 'عبارت جستجو را تغییر دهید یا فیلترها را بردارید.' : 'آزمون‌های داشبورد و کلاس به‌صورت خودکار در تاریخچه می‌آیند.'}</p>
          {!query && <button type="button" onClick={() => onNewExam ? onNewExam() : navigate('/app')}>شروع آزمون جدید</button>}
        </section>
      ) : (
        <section className="se-grid">
          {filteredExams.map(exam => {
            const pct = Math.round(exam.score_percentage || 0);
            const color = scoreColor(pct);
            return (
              <article className={`se-card ${exam.is_favorite ? 'favorite' : ''}`} key={exam.history_id} onClick={() => onViewExam(exam)}>
                <div className="se-card-top">
                  <span className="se-type">{sourceLabel(exam.source)}</span>
                  {exam.can_favorite ? (
                    <button className={`se-fav ${exam.is_favorite ? 'active' : ''}`} onClick={(e) => handleToggleFavorite(exam, e)} title="علاقه‌مندی">
                      <FiStar />
                    </button>
                  ) : (
                    <span className="se-difficulty">{exam.status === 'completed' ? 'تکمیل‌شده' : (exam.status === 'in_progress' ? 'ناتمام' : exam.status)}</span>
                  )}
                </div>

                <h3>{exam.exam_title || 'آزمون بدون عنوان'}</h3>
                <div className="se-meta">
                  <span><FiCalendar /> {new Date(exam.completed_at || exam.created_at).toLocaleDateString('fa-IR')}</span>
                  <span className="se-difficulty">{exam.class_name || exam.difficulty || typeLabel(exam.exam_type)}</span>
                </div>

                <div className="se-score-block">
                  {exam.source === 'class_created' ? (
                    <div className="se-score-details" style={{ width: '100%' }}>
                      <div><span>نوع</span><b>آزمون کلاس</b></div>
                      <div><span>وضعیت</span><b>{exam.status === 'published' ? 'منتشرشده' : (exam.status === 'draft' ? 'پیش‌نویس' : exam.status)}</b></div>
                      <div><span>کلاس</span><b>{exam.class_name || '—'}</b></div>
                    </div>
                  ) : (
                    <>
                      <div className="se-ring" style={{ '--p': `${pct * 3.6}deg`, '--c': color } as React.CSSProperties}>
                        <div><strong>{toPersianNumbers(pct)}٪</strong><small>{scoreLabel(pct)}</small></div>
                      </div>
                      <div className="se-score-details">
                        <div><span>صحیح</span><b className="ok">{toPersianNumbers(exam.correct_count || 0)}</b></div>
                        <div><span>غلط</span><b className="bad">{toPersianNumbers(exam.wrong_count || 0)}</b></div>
                        <div><span>امتیاز</span><b>{toPersianNumbers(exam.score || 0)}/{toPersianNumbers(exam.total_points || 0)}</b></div>
                      </div>
                    </>
                  )}
                </div>

                <div className="se-actions" onClick={(e) => e.stopPropagation()}>
                  <button className="view" onClick={() => onViewExam(exam)}><FiEye /> مشاهده</button>
                  {exam.can_delete ? (
                    <button className="delete" onClick={(e) => handleDeleteExam(exam, e)}><FiTrash2 /> حذف</button>
                  ) : (
                    <button className="view" onClick={() => onViewExam(exam)}><FiEye /> جزئیات</button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      <style>{styles}</style>
    </div>
  );
};

const styles = `
.saved-exams-pro{max-width:1080px;margin:0 auto;padding:0 0 8px;direction:rtl;color:#0f172a;min-width:0}
.spin{animation:spin .8s linear infinite}
.se-head{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.se-head-main{display:flex;align-items:center;gap:12px;min-width:0}
.se-head-icon{width:40px;height:40px;border-radius:12px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:1.15rem}
.se-head h1{margin:0;font-size:1.1rem;color:#0f172a}
.se-head p{margin:2px 0 0;font-size:.8rem;color:#64748b}
.se-stats-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}
.se-stat{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px;display:flex;gap:10px;align-items:center;min-width:0}
.se-stat-icon{width:36px;height:36px;border-radius:10px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;flex-shrink:0}
.se-stat strong{display:block;font-size:1.05rem;line-height:1.2}
.se-stat span{font-size:.72rem;color:#64748b}
.se-toolbar{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:10px;display:flex;gap:10px;align-items:center;margin-bottom:12px;flex-wrap:wrap}
.se-search{display:flex;align-items:center;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:8px 12px;flex:1;min-width:min(100%,180px);color:#64748b}
.se-search input{border:0;outline:0;background:transparent;width:100%;font-family:inherit}
.se-refresh{border:1px solid #e2e8f0;background:#fff;color:#1e293b;border-radius:10px;padding:8px 12px;display:flex;align-items:center;gap:6px;font-family:inherit;font-weight:600;cursor:pointer;flex-shrink:0}
.se-filters{display:flex;gap:6px;flex-wrap:nowrap;overflow-x:auto;scrollbar-width:none;-webkit-overflow-scrolling:touch;width:100%}
.se-filters::-webkit-scrollbar{display:none}
.se-filters button{border:1px solid #e2e8f0;background:#fff;color:#64748b;border-radius:999px;padding:7px 12px;font-family:inherit;font-weight:600;display:flex;align-items:center;gap:6px;cursor:pointer;flex-shrink:0;white-space:nowrap}
.se-filters button.active{background:#1e40af;border-color:#1e40af;color:#fff}
.se-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,280px),1fr));gap:10px}
.se-card{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px;cursor:pointer;min-width:0}
.se-card:hover{border-color:#bfdbfe}
.se-card.favorite{border-color:#fde68a}
.se-card-top{display:flex;justify-content:space-between;align-items:center;margin-bottom:8px;gap:8px}
.se-type{background:#eff6ff;color:#1e40af;border-radius:999px;padding:3px 10px;font-size:.72rem;font-weight:700}
.se-fav{border:0;background:#f8fafc;color:#94a3b8;border-radius:10px;width:32px;height:32px;display:flex;align-items:center;justify-content:center;cursor:pointer}
.se-fav.active{color:#b45309;background:#fffbeb}
.se-card h3{margin:0 0 8px;font-size:.95rem;line-height:1.6}
.se-meta{display:flex;justify-content:space-between;gap:8px;align-items:center;color:#64748b;font-size:.74rem;margin-bottom:10px;flex-wrap:wrap}
.se-meta span{display:flex;align-items:center;gap:5px}
.se-difficulty{background:#f1f5f9;border-radius:999px;padding:3px 10px}
.se-score-block{display:flex;gap:12px;align-items:center;margin:10px 0}
.se-ring{width:64px;height:64px;border-radius:50%;border:5px solid #e2e8f0;border-top-color:var(--c,#1e40af);border-right-color:var(--c,#1e40af);display:flex;align-items:center;justify-content:center;flex-shrink:0}
.se-ring>div{display:flex;align-items:center;justify-content:center;flex-direction:column}
.se-ring strong{font-size:.9rem;color:#0f172a}
.se-ring small{font-size:.6rem;color:#64748b}
.se-score-details{flex:1;display:flex;flex-direction:column;gap:5px;min-width:0}
.se-score-details div{display:flex;justify-content:space-between;background:#f8fafc;border-radius:10px;padding:6px 10px;font-size:.76rem}
.se-score-details .ok{color:#047857}
.se-score-details .bad{color:#b91c1c}
.se-actions{display:grid;grid-template-columns:1fr 1fr;gap:8px;border-top:1px solid #f1f5f9;padding-top:10px}
.se-actions button{border:0;border-radius:10px;padding:8px;font-family:inherit;font-weight:700;display:flex;align-items:center;justify-content:center;gap:6px;cursor:pointer}
.se-actions .view{background:#eff6ff;color:#1e40af}
.se-actions .delete{background:#fef2f2;color:#b91c1c}
.se-empty{background:#fff;border:1px solid #e2e8f0;border-radius:14px;text-align:center;padding:40px 16px;color:#94a3b8}
.se-empty h3{color:#334155}
.se-empty button{border:0;background:#1e40af;color:#fff;border-radius:10px;padding:10px 20px;font-family:inherit;font-weight:700;cursor:pointer}
.se-toast{position:fixed;bottom:16px;left:50%;transform:translateX(-50%);z-index:40;background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:10px 14px;box-shadow:0 8px 24px rgba(15,23,42,.08);display:flex;align-items:center;gap:8px;max-width:calc(100% - 24px)}
.se-toast.success{border-color:#a7f3d0;color:#047857}
.se-toast.error{border-color:#fecaca;color:#b91c1c}
.se-loading{text-align:center;padding:48px 16px}
.se-spinner{width:36px;height:36px;border:3px solid #e2e8f0;border-top-color:#1e40af;border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 12px}
@keyframes spin{to{transform:rotate(360deg)}}
@media(max-width:900px){.se-stats-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.se-toolbar{flex-direction:column;align-items:stretch}.se-search{min-width:0}}
@media(max-width:560px){.se-head{padding:12px}.se-head h1{font-size:1rem}.se-grid{grid-template-columns:1fr}.se-refresh{width:100%;justify-content:center}}
`;

export default SavedExamsList;
