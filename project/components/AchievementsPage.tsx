// src/components/AchievementsPage.tsx
import React, { useState, useEffect } from 'react';
import { FiAward, FiStar, FiZap, FiTarget, FiBookOpen, FiMessageSquare, FiUsers, FiCheck, FiLock } from 'react-icons/fi';
import { gamificationService, UserPoints, Badge } from '../services/gamificationService';

interface AchievementsPageProps {
  userId: number;
  userName: string;
  userRole?: 'student' | 'teacher' | 'university' | string;
}

const levelNames: Record<number, string> = {
  1: 'تازه‌کار', 2: 'آماتور', 3: 'نیمه‌حرفه‌ای', 4: 'حرفه‌ای',
  5: 'استاد', 6: 'استاد ارشد', 7: 'نابغه', 8: 'اسطوره', 9: 'افسانه‌ای', 10: 'خداوند',
};
const levelColors: Record<number, string> = {
  1: '#94a3b8', 2: '#3b82f6', 3: '#6366f1', 4: '#8b5cf6',
  5: '#a855f7', 6: '#c026d3', 7: '#e11d48', 8: '#f59e0b', 9: '#10b981', 10: '#f97316',
};

const AchievementsPage: React.FC<AchievementsPageProps> = ({ userId, userName, userRole = 'student' }) => {
  const [points, setPoints] = useState<UserPoints | null>(null);
  const [allBadges, setAllBadges] = useState<Badge[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => { loadData(); }, []);

  const loadData = async () => {
    setLoading(true);
    const syncRes = await gamificationService.sync();
    if (syncRes.success && syncRes.data) setPoints(syncRes.data);

    const ptsRes = syncRes.success ? syncRes : await gamificationService.getUserPoints();
    if (ptsRes.success && ptsRes.data) setPoints(ptsRes.data);

    const badgesRes = await gamificationService.getAllBadges();
    if (badgesRes.success && badgesRes.data) setAllBadges(badgesRes.data);
    setLoading(false);
  };

  if (loading) {
    return (
      <div className="ach-loading" dir="rtl">
        <div className="ach-spinner" />
        <p>در حال بارگذاری دستاوردها...</p>
        <style>{styles}</style>
      </div>
    );
  }

  const level = points?.level || 1;
  const nextLevelExp = level * 100;
  const currentLevelExp = (level - 1) * 100;
  const exp = points?.experience || 0;
  const progress = ((exp - currentLevelExp) / 100) * 100;
  const lc = levelColors[level] || '#1e3a8a';
  const ln = levelNames[level] || `سطح ${level}`;
  const visibleBadges = allBadges.filter(b => {
    if (b.category === 'class' && userRole === 'student') return false;
    return true;
  });
  const earnedBadges = visibleBadges.filter(b => b.earned);
  const lockedBadges = visibleBadges.filter(b => !b.earned);
  const classStat = userRole === 'student'
    ? { label: 'آزمون کلاسی', val: '۱۰' }
    : { label: 'ساخت کلاس', val: '۳' };

  return (
    <div className="ach-page" dir="rtl">
      <section className="ach-head">
        <div className="ach-head-main">
          <div className="ach-head-icon"><FiAward /></div>
          <div>
            <h1>دستاوردها</h1>
            <p>{userName} عزیز، امتیازها و نشان‌های خود را ببینید</p>
          </div>
        </div>
      </section>

      <section className="ach-level">
        <div className="ach-level-main">
          <div className="ach-level-id">
            <div className="ach-circle" style={{ background: lc }}>{level}</div>
            <div>
              <strong style={{ color: lc }}>{ln}</strong>
              <span>سطح فعلی شما</span>
            </div>
          </div>
          <div className="ach-level-stats">
            <div className="ach-mini">
              <FiStar color="#f59e0b" />
              <div>
                <b>{points?.total_points?.toLocaleString('fa-IR') || '۰'}</b>
                <span>امتیاز کل</span>
              </div>
            </div>
            <div className="ach-mini">
              <FiZap color="#6366f1" />
              <div>
                <b>{exp.toLocaleString('fa-IR')}</b>
                <span>تجربه</span>
              </div>
            </div>
            <div className="ach-mini">
              <FiAward color="#10b981" />
              <div>
                <b>{earnedBadges.length.toLocaleString('fa-IR')}</b>
                <span>نشان کسب‌شده</span>
              </div>
            </div>
          </div>
        </div>
        <div className="ach-prog-meta">
          <span>پیشرفت تا سطح بعد</span>
          <span>{exp} / {nextLevelExp}</span>
        </div>
        <div className="ach-prog">
          <i style={{ width: `${Math.min(progress, 100)}%`, background: lc }} />
        </div>
      </section>

      <section className="ach-qs">
        {[
          { icon: <FiTarget />, label: 'امتیاز هر آزمون', val: '۱۰' },
          { icon: <FiBookOpen />, label: 'امتیاز نمره بالا', val: '+۵' },
          { icon: <FiMessageSquare />, label: 'امتیاز مشاوره', val: '۲' },
          { icon: <FiUsers />, label: classStat.label, val: classStat.val },
        ].map((item, i) => (
          <div className="ach-qs-item" key={i}>
            <span className="ach-qs-icon">{item.icon}</span>
            <span>{item.label}</span>
            <strong>{item.val}</strong>
          </div>
        ))}
      </section>

      {earnedBadges.length > 0 && (
        <section className="ach-block">
          <h3><FiCheck color="#10b981" /> نشان‌های کسب‌شده</h3>
          <div className="ach-grid">
            {earnedBadges.map(b => (
              <article className="ach-badge" key={b.id}>
                <div className="ach-badge-icon">{b.icon || '🏅'}</div>
                <h4>{b.title}</h4>
                <p>{b.description || b.name}</p>
                <small>✓ {b.earned_at ? new Date(b.earned_at).toLocaleDateString('fa-IR') : ''}</small>
              </article>
            ))}
          </div>
        </section>
      )}

      {lockedBadges.length > 0 && (
        <section className="ach-block">
          <h3><FiLock color="#94a3b8" /> نشان‌های قفل‌شده</h3>
          <div className="ach-grid">
            {lockedBadges.map(b => (
              <article className="ach-badge is-locked" key={b.id}>
                <div className="ach-badge-icon">{b.icon || '🏅'}</div>
                <h4>{b.title}</h4>
                <p>{b.description || b.name}</p>
              </article>
            ))}
          </div>
        </section>
      )}

      {visibleBadges.length === 0 && (
        <div className="ach-empty">
          <FiAward />
          <p>هنوز نشانی تعریف نشده است</p>
        </div>
      )}

      <style>{styles}</style>
    </div>
  );
};

const styles = `
.ach-page{max-width:900px;margin:0 auto;padding:0 0 8px;direction:rtl;color:#0f172a;min-width:0}
.ach-loading{text-align:center;padding:48px 16px;color:#64748b}
.ach-spinner{width:36px;height:36px;border:3px solid #e2e8f0;border-top-color:#1e40af;border-radius:50%;animation:spin .8s linear infinite;margin:0 auto 12px}
.ach-head{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px;margin-bottom:12px}
.ach-head-main{display:flex;align-items:center;gap:12px}
.ach-head-icon{width:40px;height:40px;border-radius:12px;background:#eff6ff;color:#1e40af;display:flex;align-items:center;justify-content:center;font-size:1.15rem;flex-shrink:0}
.ach-head h1{margin:0;font-size:1.1rem}
.ach-head p{margin:2px 0 0;font-size:.8rem;color:#64748b}
.ach-level{background:#fff;border:1px solid #e2e8f0;border-radius:14px;padding:14px 16px;margin-bottom:12px}
.ach-level-main{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}
.ach-level-id{display:flex;align-items:center;gap:12px}
.ach-circle{width:52px;height:52px;border-radius:14px;display:flex;align-items:center;justify-content:center;color:#fff;font-size:1.35rem;font-weight:800;flex-shrink:0}
.ach-level-id strong{display:block;font-size:1rem}
.ach-level-id span{font-size:.72rem;color:#94a3b8}
.ach-level-stats{display:flex;gap:14px;flex-wrap:wrap}
.ach-mini{display:flex;align-items:center;gap:8px}
.ach-mini b{display:block;font-size:.95rem}
.ach-mini span{display:block;font-size:.68rem;color:#64748b}
.ach-prog-meta{display:flex;justify-content:space-between;font-size:.72rem;color:#64748b;margin:12px 0 6px}
.ach-prog{height:7px;background:#eef2ff;border-radius:8px;overflow:hidden}
.ach-prog i{display:block;height:100%;border-radius:8px}
.ach-qs{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:8px;margin-bottom:14px}
.ach-qs-item{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:12px;text-align:center;min-width:0}
.ach-qs-icon{color:#1e40af;display:block;margin-bottom:4px}
.ach-qs-item span{display:block;font-size:.7rem;color:#64748b}
.ach-qs-item strong{color:#1e40af;font-size:.9rem}
.ach-block{margin-bottom:16px}
.ach-block h3{display:flex;align-items:center;gap:8px;margin:0 0 10px;font-size:.95rem}
.ach-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(150px,1fr));gap:8px}
.ach-badge{background:#fff;border:1px solid #e2e8f0;border-radius:12px;padding:14px 10px;text-align:center;min-width:0}
.ach-badge.is-locked{opacity:.5;filter:grayscale(50%)}
.ach-badge-icon{font-size:1.6rem;margin-bottom:4px}
.ach-badge h4{margin:6px 0 4px;font-size:.85rem}
.ach-badge p{margin:0;font-size:.7rem;color:#64748b;line-height:1.5}
.ach-badge small{display:block;margin-top:6px;font-size:.65rem;color:#10b981;font-weight:700}
.ach-empty{text-align:center;padding:32px 16px;background:#fff;border:1px solid #e2e8f0;border-radius:14px;color:#94a3b8}
@keyframes spin{to{transform:rotate(360deg)}}
@media(max-width:800px){.ach-qs{grid-template-columns:repeat(2,minmax(0,1fr))}}
@media(max-width:560px){.ach-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.ach-head h1{font-size:1rem}.ach-circle{width:44px;height:44px;font-size:1.15rem;border-radius:12px}}
`;

export default AchievementsPage;
