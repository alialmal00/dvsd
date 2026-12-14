import React from 'react';
import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import AdminContentStudio from '../components/admin/AdminContentStudio';

const AdminContentPage: React.FC = () => (
  <main className="acs-page-shell" dir="rtl">
    <nav className="acs-page-nav" aria-label="مسیر مدیریت محتوا">
      <Link to="/admin" className="acs-page-back">
        <ArrowRight size={17} aria-hidden="true" />
        بازگشت به داشبورد مدیریت
      </Link>
      <span>مدیریت مستقل محتوای سایت</span>
    </nav>
    <AdminContentStudio />
    <style>{`
      .acs-page-shell{min-height:100vh;padding:16px clamp(12px,2vw,28px) 32px;background:#f5f7fb;color:#0f172a}
      .acs-page-nav{max-width:1520px;margin:0 auto 12px;display:flex;align-items:center;justify-content:space-between;gap:12px;color:#64748b;font-family:inherit;font-size:.82rem;font-weight:700;line-height:1.6}
      .acs-page-back{display:inline-flex;align-items:center;gap:7px;padding:9px 12px;border:1px solid #dbe3ef;border-radius:12px;background:#fff;color:#1e3a8a;text-decoration:none;transition:background .18s ease,border-color .18s ease}
      .acs-page-back:hover{background:#eff6ff;border-color:#bfdbfe}
      @media(max-width:560px){.acs-page-nav{align-items:flex-start;flex-direction:column}.acs-page-shell{padding-inline:8px}}
    `}</style>
  </main>
);

export default AdminContentPage;
