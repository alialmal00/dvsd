// src/components/ProgressChart.tsx
import React, { useState, useEffect, useMemo } from 'react';
import {
  FiBarChart2, FiTrendingUp, FiAward, FiTarget, FiActivity,
  FiCheckCircle, FiClock, FiRefreshCw, FiFileText, FiArrowUp,
  FiArrowDown, FiMinus, FiPieChart, FiList
} from 'react-icons/fi';
import { examStorageService } from '../services/examStorageService';
import {
  Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, AreaChart, Area, Cell
} from 'recharts';

interface ProgressChartProps {
  userId: number;
  userName: string;
  userRole: string;
  onStartExam?: () => void;
}

const toFa = (value: number | string) => String(value).replace(/\d/g, d => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
const clamp = (n: number, min = 0, max = 100) => Math.max(min, Math.min(max, n));
const scoreColor = (score: number) => score >= 80 ? '#10b981' : score >= 60 ? '#3b82f6' : score >= 40 ? '#f59e0b' : '#ef4444';
const scoreLabel = (score: number) => score >= 80 ? 'عالی' : score >= 60 ? 'خوب' : score >= 40 ? 'نیازمند تمرین' : 'نیازمند توجه';

const CustomTooltip = ({ active, payload, label }: any) => {
  if (!active || !payload?.length) return null;
  return (
    <div className="pc-tooltip">
      <strong>{label}</strong>
      {payload.map((item: any, i: number) => (
        <div key={i} style={{ color: item.color }}>
          {item.name}: {toFa(item.value)}{item.name?.includes('درصد') || item.dataKey === 'score' ? '٪' : ''}
        </div>
      ))}
    </div>
  );
};

const ProgressChart: React.FC<ProgressChartProps> = ({ userName, userRole, onStartExam }) => {
  const [exams, setExams] = useState<any[]>([]);
  const [stats, setStats] = useState({
    totalExams: 0,
    avgScore: 0,
    bestScore: 0,
    worstScore: 0,
    totalQuestions: 0,
    totalCorrect: 0
  });
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState<'trend' | 'distribution'>('trend');

  const examDate = (exam: any) => {
    const raw = exam?.completed_at || exam?.created_at || exam?.submitted_at;
    const d = raw ? new Date(raw) : null;
    return d && !Number.isNaN(d.getTime()) ? d : null;
  };

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setLoading(true);
    try {
      const progress = await examStorageService.getProgress();
      const completed = (progress.exams || [])
        .filter((e: any) => Number(e.score_percentage) >= 0)
        .sort((a: any, b: any) => {
          const da = examDate(a)?.getTime() || 0;
          const db = examDate(b)?.getTime() || 0;
          return da - db;
        });

      const scores = completed.map((e: any) => Number(e.score_percentage) || 0);
      const totalCorrect = completed.reduce((sum: number, e: any) => sum + (Number(e.correct_count) || 0), 0);
      const totalWrong = completed.reduce((sum: number, e: any) => sum + (Number(e.wrong_count) || 0), 0);
      const totalQuestions = totalCorrect + totalWrong;
      const avgScore = scores.length ? Math.round(scores.reduce((a: number, b: number) => a + b, 0) / scores.length) : 0;

      setExams(completed);
      setStats({
        totalExams: completed.length,
        avgScore,
        bestScore: scores.length ? Math.max(...scores) : 0,
        worstScore: scores.length ? Math.min(...scores) : 0,
        totalQuestions,
        totalCorrect
      });
    } catch (_) {
      setExams([]);
    } finally {
      setLoading(false);
    }
  };

  const derived = useMemo(() => {
    const chartData = exams.map((exam, index) => {
      const d = examDate(exam);
      return {
        index: index + 1,
        name: d ? d.toLocaleDateString('fa-IR', { month: 'short', day: 'numeric' }) : `آزمون ${index + 1}`,
        fullDate: d ? d.toLocaleDateString('fa-IR') : '—',
        score: Number(exam.score_percentage) || 0,
        rawScore: Number(exam.score) || 0,
        title: exam.exam_title || exam.title || `آزمون ${index + 1}`,
        completed_at: exam.completed_at || exam.created_at
      };
    });

    const lastFive = chartData.slice(-5);
    const previousFive = chartData.slice(-10, -5);
    const lastAvg = lastFive.length ? Math.round(lastFive.reduce((s, e) => s + e.score, 0) / lastFive.length) : 0;
    const prevAvg = previousFive.length ? Math.round(previousFive.reduce((s, e) => s + e.score, 0) / previousFive.length) : 0;
    const trend = lastFive.length && previousFive.length ? lastAvg - prevAvg : 0;

    const correctRate = stats.totalQuestions > 0 ? Math.round((stats.totalCorrect / stats.totalQuestions) * 100) : 0;
    const mean = stats.avgScore;
    const consistency = exams.length > 1
      ? Math.max(0, 100 - Math.round(Math.sqrt(exams.reduce((sum, e) => sum + Math.pow((Number(e.score_percentage) || 0) - mean, 2), 0) / exams.length)))
      : exams.length === 1 ? 100 : 0;

    const scoreRanges = [
      { range: '۰ تا ۲۰', count: 0, color: '#ef4444' },
      { range: '۲۱ تا ۴۰', count: 0, color: '#f97316' },
      { range: '۴۱ تا ۶۰', count: 0, color: '#f59e0b' },
      { range: '۶۱ تا ۸۰', count: 0, color: '#3b82f6' },
      { range: '۸۱ تا ۱۰۰', count: 0, color: '#10b981' }
    ];

    exams.forEach(exam => {
      const score = exam.score_percentage || 0;
      if (score <= 20) scoreRanges[0].count++;
      else if (score <= 40) scoreRanges[1].count++;
      else if (score <= 60) scoreRanges[2].count++;
      else if (score <= 80) scoreRanges[3].count++;
      else scoreRanges[4].count++;
    });

    const recent = [...exams].reverse().slice(0, 6);
    return { chartData, scoreRanges, lastAvg, prevAvg, trend, correctRate, consistency, recent };
  }, [exams, stats]);

  const roleTitle = userRole === 'teacher' ? 'معلم' : userRole === 'university' ? 'دانشجو' : 'دانش‌آموز';

  if (loading) {
    return (
      <div className="pc-loading" dir="rtl">
        <div className="pc-loader" />
        <p>در حال آماده‌سازی گزارش پیشرفت...</p>
        <style>{loadingStyles}</style>
      </div>
    );
  }

  return (
    <div className="progress-pro" dir="rtl">
      <section className="pc-head">
        <div className="pc-head-main">
          <div className="pc-head-icon"><FiActivity /></div>
          <div>
            <h1>نمودار پیشرفت {roleTitle}</h1>
            <p>{userName} عزیز، روند آزمون‌ها و کیفیت پاسخ‌ها را اینجا ببینید.</p>
          </div>
        </div>
        <div className="pc-avg" style={{ color: scoreColor(stats.avgScore) }}>
          <strong>{toFa(stats.avgScore)}٪</strong>
          <span>{scoreLabel(stats.avgScore)}</span>
        </div>
      </section>

      <section className="pc-stats">
        {[
          { icon: <FiFileText />, label: 'آزمون‌ها', value: toFa(stats.totalExams), color: '#1e40af', hint: 'آزمون‌های شخصی و کلاسی تکمیل‌شده' },
          { icon: <FiTrendingUp />, label: 'میانگین', value: `${toFa(stats.avgScore)}٪`, color: '#3b82f6', hint: derived.trend > 0 ? `رشد ${toFa(derived.trend)}٪` : derived.trend < 0 ? `افت ${toFa(Math.abs(derived.trend))}٪` : 'بدون تغییر محسوس' },
          { icon: <FiAward />, label: 'بهترین نمره', value: `${toFa(stats.bestScore)}٪`, color: '#10b981', hint: 'بالاترین عملکرد ثبت‌شده' },
          { icon: <FiCheckCircle />, label: 'پاسخ صحیح', value: `${toFa(stats.totalCorrect)}/${toFa(stats.totalQuestions)}`, color: '#f59e0b', hint: `${toFa(derived.correctRate)}٪ دقت کلی` }
        ].map((item, i) => (
          <div className="pc-stat" key={i} style={{ '--c': item.color } as React.CSSProperties}>
            <div className="pc-stat-icon">{item.icon}</div>
            <div>
              <span>{item.label}</span>
              <strong>{item.value}</strong>
              <small>{item.hint}</small>
            </div>
          </div>
        ))}
      </section>

      {exams.length === 0 ? (
        <section className="pc-empty">
          <FiBarChart2 />
          <h3>هنوز داده‌ای برای نمایش وجود ندارد</h3>
          <p>پس از شرکت در آزمون‌ها، گزارش پیشرفت شما در این بخش ساخته می‌شود.</p>
          {onStartExam && <button type="button" onClick={onStartExam}>ساخت اولین آزمون</button>}
        </section>
      ) : (
        <>
          <section className="pc-insights">
            <div className="pc-insight-card primary">
              <div className="pc-insight-icon">{derived.trend > 0 ? <FiArrowUp /> : derived.trend < 0 ? <FiArrowDown /> : <FiMinus />}</div>
              <div>
                <span>روند اخیر</span>
                <strong>{derived.trend > 0 ? 'رو به رشد' : derived.trend < 0 ? 'نیازمند تمرکز' : 'پایدار'}</strong>
                <p>میانگین ۵ آزمون اخیر: {toFa(derived.lastAvg)}٪</p>
              </div>
            </div>
            <div className="pc-insight-card">
              <div className="pc-insight-icon"><FiTarget /></div>
              <div>
                <span>ثبات عملکرد</span>
                <strong>{toFa(derived.consistency)}٪</strong>
                <p>هرچه این عدد بالاتر باشد، عملکردت یکنواخت‌تر است.</p>
              </div>
            </div>
            <div className="pc-insight-card">
              <div className="pc-insight-icon"><FiClock /></div>
              <div>
                <span>آخرین فعالیت</span>
                <strong>{(() => {
                  const d = examDate(derived.recent[0]);
                  return d ? d.toLocaleDateString('fa-IR') : '—';
                })()}</strong>
                <p>آخرین آزمون تکمیل‌شده در سیستم.</p>
              </div>
            </div>
          </section>

          <section className="pc-chart-shell">
            <div className="pc-chart-head">
              <div>
                <span className="pc-section-label"><FiPieChart /> نمودارها</span>
                <h2>{activeView === 'trend' ? 'روند نمرات در طول زمان' : 'توزیع نمرات'}</h2>
              </div>
              <div className="pc-switch">
                <button className={activeView === 'trend' ? 'active' : ''} onClick={() => setActiveView('trend')}><FiTrendingUp /> روند</button>
                <button className={activeView === 'distribution' ? 'active' : ''} onClick={() => setActiveView('distribution')}><FiBarChart2 /> توزیع</button>
                <button onClick={loadData} title="بروزرسانی"><FiRefreshCw /></button>
              </div>
            </div>

            <div className="pc-chart-area">
              {activeView === 'trend' ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={derived.chartData} margin={{ top: 16, right: 10, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="scoreGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#1e40af" stopOpacity={0.35}/>
                        <stop offset="95%" stopColor="#1e40af" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="name" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis domain={[0, 100]} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} width={34} />
                    <Tooltip content={<CustomTooltip />} />
                    <Area type="monotone" dataKey="score" name="درصد موفقیت" stroke="#1e40af" strokeWidth={3} fill="url(#scoreGradient)" />
                    <Line type="monotone" dataKey="score" stroke="#1e3a8a" strokeWidth={2} dot={{ r: 4, fill: '#fff', stroke: '#1e3a8a', strokeWidth: 2 }} activeDot={{ r: 6 }} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={derived.scoreRanges} margin={{ top: 16, right: 10, left: 0, bottom: 0 }}>
                    <CartesianGrid strokeDasharray="4 4" vertical={false} stroke="#e2e8f0" />
                    <XAxis dataKey="range" tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 12, fill: '#64748b' }} axisLine={false} tickLine={false} width={34} />
                    <Tooltip content={<CustomTooltip />} />
                    <Bar dataKey="count" name="تعداد آزمون" radius={[12, 12, 0, 0]}>
                      {derived.scoreRanges.map((entry, index) => <Cell key={index} fill={entry.color} />)}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              )}
            </div>
          </section>

          <section className="pc-bottom-grid">
            <div className="pc-recent">
              <div className="pc-list-head"><FiList /><h3>آخرین آزمون‌ها</h3></div>
              {derived.recent.map((exam, i) => (
                <div className="pc-exam-row" key={exam.id || i}>
                  <div className="pc-exam-index">{toFa(i + 1)}</div>
                  <div className="pc-exam-main">
                    <strong>{exam.exam_title || exam.title || `آزمون ${i + 1}`}</strong>
                    <span>{examDate(exam)?.toLocaleDateString('fa-IR') || '—'}</span>
                  </div>
                  <div className="pc-score-pill" style={{ background: `${scoreColor(exam.score_percentage || 0)}18`, color: scoreColor(exam.score_percentage || 0) }}>
                    {toFa(exam.score_percentage || 0)}٪
                  </div>
                </div>
              ))}
            </div>

            <div className="pc-progress-card">
              <h3>وضعیت کلی</h3>
              <div className="pc-big-status" style={{ color: scoreColor(stats.avgScore) }}>{scoreLabel(stats.avgScore)}</div>
              <p>با ادامه تمرین و بررسی نتایج آزمون‌ها، مسیر پیشرفتت دقیق‌تر مشخص می‌شود.</p>
              <div className="pc-mini-bars">
                <div><span>دقت پاسخ‌ها</span><b>{toFa(derived.correctRate)}٪</b><i><em style={{ width: `${clamp(derived.correctRate)}%` }} /></i></div>
                <div><span>میانگین نمره</span><b>{toFa(stats.avgScore)}٪</b><i><em style={{ width: `${clamp(stats.avgScore)}%` }} /></i></div>
                <div><span>ثبات عملکرد</span><b>{toFa(derived.consistency)}٪</b><i><em style={{ width: `${clamp(derived.consistency)}%` }} /></i></div>
              </div>
            </div>
          </section>
        </>
      )}

      <style>{`
        .progress-pro{direction:rtl;max-width:1180px;margin:0 auto;padding:0 0 8px;color:#0f172a;min-width:0}
        .pc-head{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px;margin-bottom:12px;display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
        .pc-head-main{display:flex;align-items:center;gap:12px;min-width:0}
        .pc-head-icon{width:40px;height:40px;border-radius:12px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;flex-shrink:0;font-size:1.15rem}
        .pc-head h1{margin:0;font-size:1.1rem}
        .pc-head p{margin:2px 0 0;font-size:.8rem;color:#64748b;line-height:1.6}
        .pc-avg{background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:8px 14px;text-align:center;min-width:92px}
        .pc-avg strong{display:block;font-size:1.25rem;line-height:1.2}
        .pc-avg span{font-size:.72rem;color:#64748b}
        .pc-stats{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:12px}
        .pc-stat{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px;display:flex;gap:10px;align-items:center;min-width:0}
        .pc-stat-icon{width:36px;height:36px;border-radius:10px;display:flex;align-items:center;justify-content:center;background:#eff6ff;color:var(--c,#1e40af);flex-shrink:0}
        .pc-stat span{font-size:.7rem;color:#64748b}
        .pc-stat strong{display:block;font-size:1.05rem;color:#0f172a;margin:1px 0}
        .pc-stat small{display:block;font-size:.65rem;color:#94a3b8}
        .pc-insights{display:grid;grid-template-columns:1.2fr 1fr 1fr;gap:8px;margin-bottom:12px}
        .pc-insight-card{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px;display:flex;gap:12px;min-width:0}
        .pc-insight-card.primary{background:#eff6ff}
        .pc-insight-icon{width:36px;height:36px;border-radius:10px;background:#eef2ff;color:#1e3a8a;display:flex;align-items:center;justify-content:center;flex-shrink:0}
        .pc-insight-card span{font-size:.7rem;color:#64748b}
        .pc-insight-card strong{display:block;margin:2px 0;font-size:.95rem}
        .pc-insight-card p{margin:0;color:#64748b;font-size:.76rem;line-height:1.6}
        .pc-chart-shell,.pc-recent,.pc-progress-card,.pc-empty{background:#fff;border:1px solid #e2e8f0;border-radius:14px}
        .pc-chart-shell{padding:14px;margin-bottom:12px;min-width:0}
        .pc-chart-head{display:flex;align-items:center;justify-content:space-between;gap:10px;margin-bottom:8px;flex-wrap:wrap}
        .pc-section-label{display:inline-flex;align-items:center;gap:6px;color:#1e40af;font-size:.72rem;font-weight:700}
        .pc-chart-head h2{margin:2px 0 0;font-size:1rem}
        .pc-switch{display:flex;gap:6px;align-items:center;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:4px}
        .pc-switch button{border:0;background:transparent;border-radius:9px;padding:7px 10px;display:flex;align-items:center;gap:5px;font-family:inherit;cursor:pointer;color:#64748b;font-weight:700;font-size:.8rem}
        .pc-switch button.active{background:#1e40af;color:#fff}
        .pc-chart-area{height:300px;min-width:0}
        .pc-tooltip{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:8px 10px;box-shadow:0 8px 20px rgba(15,23,42,.12);font-size:.76rem;direction:rtl}
        .pc-tooltip strong{display:block;margin-bottom:4px;color:#0f172a}
        .pc-bottom-grid{display:grid;grid-template-columns:1.2fr .8fr;gap:10px}
        .pc-recent,.pc-progress-card{padding:14px;min-width:0}
        .pc-list-head{display:flex;align-items:center;gap:8px;margin-bottom:10px}
        .pc-list-head h3,.pc-progress-card h3{margin:0;font-size:.95rem}
        .pc-exam-row{display:flex;align-items:center;gap:10px;padding:9px 0;border-bottom:1px solid #f1f5f9}
        .pc-exam-row:last-child{border-bottom:0}
        .pc-exam-index{width:30px;height:30px;border-radius:9px;background:#eef2ff;color:#1e3a8a;display:flex;align-items:center;justify-content:center;font-weight:700;flex-shrink:0;font-size:.8rem}
        .pc-exam-main{flex:1;min-width:0}
        .pc-exam-main strong{display:block;font-size:.82rem;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
        .pc-exam-main span{font-size:.68rem;color:#94a3b8}
        .pc-score-pill{padding:4px 8px;border-radius:999px;font-size:.74rem;font-weight:700;flex-shrink:0}
        .pc-big-status{font-size:1.35rem;font-weight:800;margin:10px 0 4px}
        .pc-progress-card p{color:#64748b;font-size:.8rem;line-height:1.7}
        .pc-mini-bars{display:flex;flex-direction:column;gap:10px;margin-top:14px}
        .pc-mini-bars div{display:grid;grid-template-columns:1fr auto;gap:6px;align-items:center}
        .pc-mini-bars span{font-size:.74rem;color:#64748b}
        .pc-mini-bars b{font-size:.76rem}
        .pc-mini-bars i{grid-column:1/-1;height:7px;border-radius:999px;background:#eef2ff;overflow:hidden}
        .pc-mini-bars em{display:block;height:100%;background:#1e40af;border-radius:inherit}
        .pc-empty{text-align:center;padding:40px 16px;color:#94a3b8}
        .pc-empty svg{font-size:2.4rem;margin-bottom:10px}
        .pc-empty h3{color:#334155}
        .pc-empty button{border:0;background:#1e40af;color:#fff;border-radius:10px;padding:10px 18px;font-family:inherit;font-weight:700;cursor:pointer;margin-top:10px}
        .pc-loading{text-align:center;padding:48px 16px;direction:rtl}
        .pc-loader{width:36px;height:36px;border-radius:50%;border:3px solid #e2e8f0;border-top-color:#1e40af;animation:spin .8s linear infinite;margin:0 auto 12px}
        @keyframes spin{to{transform:rotate(360deg)}}
        @media(max-width:980px){.pc-stats{grid-template-columns:repeat(2,minmax(0,1fr))}.pc-insights{grid-template-columns:1fr}.pc-bottom-grid{grid-template-columns:1fr}.pc-chart-area{height:260px}}
        @media(max-width:640px){.pc-head h1{font-size:1rem}.pc-avg{width:100%}.pc-chart-head{flex-direction:column;align-items:stretch}.pc-switch{width:100%}.pc-switch button{flex:1;justify-content:center;padding:8px 6px;font-size:.74rem}.pc-chart-area{height:220px}}
      `}</style>
    </div>
  );
};

const loadingStyles = `
  .pc-loading{text-align:center;padding:80px 20px;direction:rtl;font-family:'Vazirmatn','IRANSans',sans-serif;color:#64748b}
  .pc-loader{width:46px;height:46px;border-radius:50%;border:4px solid #e2e8f0;border-top-color:#1e40af;animation:spin .8s linear infinite;margin:0 auto 14px}
  @keyframes spin{to{transform:rotate(360deg)}}
`;

export default ProgressChart;