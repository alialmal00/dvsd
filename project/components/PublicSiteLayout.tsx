import React, { ReactNode, useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { FiArrowUpLeft, FiMenu, FiX } from 'react-icons/fi';
import logoMark from '../assets/images/logo-mark.png';

type PublicSiteLayoutProps = {
  children: ReactNode;
};

const navItems = [
  { to: '/', label: 'خانه' },
  { to: '/about', label: 'درباره ما' },
  { to: '/blog', label: 'وبلاگ' },
  { to: '/faq', label: 'پرسش‌های متداول' },
  { to: '/contact', label: 'تماس با ما' },
];

const PublicSiteLayout: React.FC<PublicSiteLayoutProps> = ({ children }) => {
  const { pathname } = useLocation();
  const [menuOpen, setMenuOpen] = useState(false);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  const isActive = (path: string) => path === '/' ? pathname === '/' : pathname.startsWith(path);

  return (
    <div className="az-public-shell">
      <a className="az-public-skip" href="#main-content">رفتن به محتوای اصلی</a>
      <header className="az-public-header">
        <div className="az-public-container az-public-header__inner">
          <Link to="/" className="az-public-brand" aria-label="آزمونیک، صفحه اصلی">
            <img src={logoMark} alt="" />
            <span className="az-public-brand__text">
              <strong>آزمونیک</strong>
              <small>یادگیری، سنجش، پیشرفت</small>
            </span>
          </Link>

          <nav className="az-public-nav" aria-label="ناوبری اصلی">
            {navItems.map((item) => (
              <Link
                key={item.to}
                to={item.to}
                className={isActive(item.to) ? 'is-active' : undefined}
                aria-current={isActive(item.to) ? 'page' : undefined}
              >
                {item.label}
              </Link>
            ))}
          </nav>

          <div className="az-public-actions">
            <Link to="/login" className="az-public-login">ورود</Link>
            <Link to="/register" className="az-public-signup">ساخت حساب <FiArrowUpLeft aria-hidden="true" /></Link>
          </div>

          <button
            type="button"
            className="az-public-menu-toggle"
            aria-label={menuOpen ? 'بستن منو' : 'باز کردن منو'}
            aria-expanded={menuOpen}
            aria-controls="az-public-mobile-nav"
            onClick={() => setMenuOpen((open) => !open)}
          >
            {menuOpen ? <FiX /> : <FiMenu />}
          </button>
        </div>

        {menuOpen && (
          <nav id="az-public-mobile-nav" className="az-public-mobile-nav" aria-label="ناوبری موبایل">
            <div className="az-public-container">
              {navItems.map((item) => (
                <Link
                  key={item.to}
                  to={item.to}
                  className={isActive(item.to) ? 'is-active' : undefined}
                  aria-current={isActive(item.to) ? 'page' : undefined}
                >
                  {item.label}
                  <FiArrowUpLeft aria-hidden="true" />
                </Link>
              ))}
              <div className="az-public-mobile-actions">
                <Link to="/login" className="az-public-login">ورود</Link>
                <Link to="/register" className="az-public-signup">ساخت حساب <FiArrowUpLeft aria-hidden="true" /></Link>
              </div>
            </div>
          </nav>
        )}
      </header>

      <div className="az-public-main">{children}</div>

      <footer className="az-public-footer">
        <div className="az-public-container">
          <div className="az-public-footer__top">
            <div className="az-public-footer__brand">
              <Link to="/" className="az-public-brand az-public-brand--footer" aria-label="آزمونیک، صفحه اصلی">
                <img src={logoMark} alt="" />
                <span className="az-public-brand__text">
                  <strong>آزمونیک</strong>
                  <small>یادگیری، سنجش، پیشرفت</small>
                </span>
              </Link>
              <p>ابزارهایی برای ساخت آزمون، تمرین و مرور مسیر یادگیری.</p>
            </div>

            <div className="az-public-footer__col">
              <h2>دسترسی سریع</h2>
              <Link to="/about">درباره ما</Link>
              <Link to="/blog">وبلاگ</Link>
              <Link to="/faq">راهنما و پرسش‌های متداول</Link>
              <Link to="/contact">تماس با ما</Link>
            </div>

            <div className="az-public-footer__col">
              <h2>اطلاعات و قوانین</h2>
              <Link to="/terms">قوانین و مقررات</Link>
              <Link to="/privacy">حریم خصوصی</Link>
              <a href="mailto:almally927@gmail.com">پشتیبانی ایمیلی</a>
            </div>
          </div>

          <div className="az-public-footer__bottom">
            <span>© آزمونیک — تمامی حقوق محفوظ است.</span>
            <span>ساخته‌شده برای تجربه یادگیری بهتر</span>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default PublicSiteLayout;
