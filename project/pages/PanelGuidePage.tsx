import React, { useEffect } from 'react';
import { Link, Navigate, useParams } from 'react-router-dom';
import { FiArrowLeft, FiArrowUpLeft, FiCheckCircle, FiCompass, FiMapPin, FiZap } from 'react-icons/fi';
import PublicSiteLayout from '../components/PublicSiteLayout';
import { PANEL_GUIDES, PANEL_ORDER, PanelSlug } from '../content/panelGuides';
import '../styles/panel-guides.css';

const PanelGuidePage: React.FC = () => {
  const { panel } = useParams<{ panel: string }>();
  const slug = (panel || '') as PanelSlug;
  const guide = PANEL_GUIDES[slug];

  useEffect(() => {
    if (guide) document.title = `${guide.title} | آزمونیک`;
    window.scrollTo({ top: 0 });
  }, [guide]);

  if (!guide) return <Navigate to="/" replace />;

  const totalItems = guide.sections.reduce((sum, s) => sum + s.items.length, 0);

  return (
    <PublicSiteLayout>
      <main id="main-content" className="pgd-page">
        <section className="pgd-hero" aria-labelledby="pgd-title">
          <div className="pgd-hero__copy">
            <span className="pgd-eyebrow"><FiCompass aria-hidden="true" /> {guide.navLabel}</span>
            <h1 id="pgd-title">{guide.title}</h1>
            <p className="pgd-hero__audience">{guide.audience}</p>
            <p className="pgd-hero__intro">{guide.intro}</p>
            <div className="pgd-hero__actions">
              <Link to="/register" className="pgd-btn pgd-btn--primary">شروع رایگان <FiArrowUpLeft aria-hidden="true" /></Link>
              <a href="#pgd-sections" className="pgd-btn pgd-btn--ghost">مشاهدهٔ همهٔ امکانات</a>
            </div>
          </div>
          <div className="pgd-hero__stats" aria-label="خلاصه">
            <div><strong>{guide.sections.length.toLocaleString('fa-IR')}</strong><span>بخش</span></div>
            <div><strong>{totalItems.toLocaleString('fa-IR')}</strong><span>امکان توضیح‌داده‌شده</span></div>
            <div><strong>{guide.quickStart.length.toLocaleString('fa-IR')}</strong><span>گام برای شروع</span></div>
          </div>
        </section>

        <nav className="pgd-switch" aria-label="راهنمای پنل‌ها">
          {PANEL_ORDER.map((key) => (
            <Link
              key={key}
              to={`/guide/${key}`}
              className={key === guide.slug ? 'is-active' : undefined}
              aria-current={key === guide.slug ? 'page' : undefined}
            >
              {PANEL_GUIDES[key].navLabel}
            </Link>
          ))}
        </nav>

        <section className="pgd-quick" aria-labelledby="pgd-quick-title">
          <h2 id="pgd-quick-title">شروع سریع در ۴ گام</h2>
          <ol className="pgd-quick__list">
            {guide.quickStart.map((step, i) => (
              <li key={step.title}>
                <span className="pgd-quick__num">{(i + 1).toLocaleString('fa-IR')}</span>
                <div>
                  <strong>{step.title}</strong>
                  <p>{step.text}</p>
                </div>
              </li>
            ))}
          </ol>
        </section>

        <div className="pgd-body" id="pgd-sections">
          <aside className="pgd-toc" aria-label="فهرست بخش‌ها">
            <p className="pgd-toc__title">فهرست بخش‌ها</p>
            <ul>
              {guide.sections.map((section) => (
                <li key={section.id}>
                  <a href={`#sec-${section.id}`}>{section.title}</a>
                  <span>{section.items.length.toLocaleString('fa-IR')}</span>
                </li>
              ))}
            </ul>
          </aside>

          <div className="pgd-sections">
            {guide.sections.map((section) => (
              <section key={section.id} id={`sec-${section.id}`} className="pgd-section" aria-labelledby={`h-${section.id}`}>
                <header className="pgd-section__head">
                  <h2 id={`h-${section.id}`}>{section.title}</h2>
                  <p>{section.summary}</p>
                </header>
                <div className="pgd-grid">
                  {section.items.map((item) => (
                    <article key={item.title} className="pgd-card">
                      <h3>{item.title}</h3>
                      {item.where && (
                        <p className="pgd-card__where"><FiMapPin aria-hidden="true" /> <span>{item.where}</span></p>
                      )}
                      <p className="pgd-card__what">{item.what}</p>
                      {item.steps && item.steps.length > 0 && (
                        <ol className="pgd-card__steps">
                          {item.steps.map((s) => <li key={s}>{s}</li>)}
                        </ol>
                      )}
                      {item.tips && item.tips.length > 0 && (
                        <div className="pgd-card__tip">
                          <FiZap aria-hidden="true" />
                          <div>{item.tips.map((t) => <p key={t}>{t}</p>)}</div>
                        </div>
                      )}
                    </article>
                  ))}
                </div>
              </section>
            ))}
          </div>
        </div>

        <section className="pgd-cta" aria-labelledby="pgd-cta-title">
          <div>
            <FiCheckCircle aria-hidden="true" />
            <h2 id="pgd-cta-title">همین حالا شروع کنید</h2>
            <p>ثبت‌نام کنید، اولین آزمون را بسازید و امکانات پنل را در عمل ببینید.</p>
          </div>
          <div className="pgd-cta__actions">
            <Link to="/register" className="pgd-btn pgd-btn--light">ثبت‌نام و شروع <FiArrowUpLeft aria-hidden="true" /></Link>
            <Link to="/" className="pgd-btn pgd-btn--ghost-light">بازگشت به صفحه اصلی</Link>
          </div>
        </section>

        <nav className="pgd-related" aria-label="راهنماهای مرتبط">
          {guide.related.map((r) => (
            <Link key={r.to} to={r.to}>{r.label} <FiArrowLeft aria-hidden="true" /></Link>
          ))}
        </nav>
      </main>
    </PublicSiteLayout>
  );
};

export default PanelGuidePage;
