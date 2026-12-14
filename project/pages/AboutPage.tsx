import React from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowLeft,
  FiBookOpen,
  FiCompass,
  FiCpu,
  FiHeart,
  FiLayers,
  FiTarget,
  FiTrendingUp,
} from 'react-icons/fi';
import PublicSiteLayout from '../components/PublicSiteLayout';

const principles = [
  {
    icon: <FiTarget aria-hidden="true" />,
    title: 'هدف روشن',
    text: 'تمرین و آزمون باید به فهم بهتر کمک کند؛ نه اینکه فقط یک نمره تولید کند.',
  },
  {
    icon: <FiLayers aria-hidden="true" />,
    title: 'مسیر ساده',
    text: 'ابزارها را طوری کنار هم می‌گذاریم که ساخت آزمون و مرور نتیجه، گیج‌کننده نباشد.',
  },
  {
    icon: <FiHeart aria-hidden="true" />,
    title: 'توجه به آدم‌ها',
    text: 'فناوری زمانی ارزشمند است که در خدمت دانش‌آموز، معلم و تجربه واقعی یادگیری باشد.',
  },
];

const steps = [
  { number: '۰۱', title: 'منبع را آماده کن', text: 'موضوع یا محتوای درسی‌ات را برای شروع انتخاب کن.' },
  { number: '۰۲', title: 'آزمون بساز', text: 'با ابزارهای آزمونیک، تمرین متناسب با نیازت آماده کن.' },
  { number: '۰۳', title: 'نتیجه را مرور کن', text: 'پاسخ‌ها را ببین و برای ادامه مسیر تصمیم بگیر.' },
];

const AboutPage: React.FC = () => (
  <PublicSiteLayout>
    <main id="main-content" className="az-content-page az-about-page">
      <div className="az-public-container">
        <nav className="azp-breadcrumb" aria-label="مسیر صفحه">
          <Link to="/">خانه</Link><span aria-hidden="true">/</span><span>درباره ما</span>
        </nav>

        <section className="azp-about-hero" aria-labelledby="about-title">
          <div className="azp-about-hero__copy">
            <span className="azp-eyebrow"><FiCompass aria-hidden="true" /> درباره آزمونیک</span>
            <h1 id="about-title">یادگیری را <em>قابل‌سنجش‌تر</em> کنیم.</h1>
            <p>
              آزمونیک فضایی برای ساخت آزمون، تمرین و مرور عملکرد تحصیلی است؛
              تا دانش‌آموز و معلم بتوانند با نظم بیشتری برای یادگیری برنامه‌ریزی کنند.
            </p>
            <div className="azp-about-hero__actions">
              <Link to="/register" className="azp-button azp-button--light">با آزمونیک شروع کن <FiArrowLeft aria-hidden="true" /></Link>
              <Link to="/contact" className="azp-text-link azp-text-link--light">با ما در ارتباط باش</Link>
            </div>
            <div className="azp-about-tags" aria-label="مخاطبان آزمونیک">
              <span>برای دانش‌آموزها</span><span>برای معلم‌ها</span><span>برای یادگیری پیوسته</span>
            </div>
          </div>

          <div className="azp-about-visual" aria-hidden="true">
            <div className="azp-about-orbit azp-about-orbit--one" />
            <div className="azp-about-orbit azp-about-orbit--two" />
            <div className="azp-about-note azp-about-note--top"><FiCpu /><span>ابزار هوشمند</span></div>
            <div className="azp-about-visual-card">
              <div className="azp-about-visual-card__icon"><FiBookOpen /></div>
              <span className="azp-about-visual-card__kicker">مسیر یادگیری</span>
              <strong>از تمرین تا بازخورد</strong>
              <p>هر گام، فرصتی برای فهم بهتر است.</p>
              <div className="azp-progress-lines"><i /><i /><i /></div>
            </div>
            <div className="azp-about-note azp-about-note--bottom"><FiTrendingUp /><span>مرور پیشرفت</span></div>
          </div>
        </section>

        <section className="azp-section azp-about-intro" aria-labelledby="about-purpose">
          <div className="azp-section-heading">
            <span className="azp-eyebrow azp-eyebrow--soft">چرا آزمونیک؟</span>
            <h2 id="about-purpose">یادگیری فقط پاسخ درست نیست</h2>
            <p>
              تمرین خوب کمک می‌کند بفهمیم چه چیزی را بلدیم و کجا باید بیشتر مکث کنیم.
              آزمونیک تلاش می‌کند ساختن و مرور آزمون را در یک مسیر منظم‌تر قرار دهد.
            </p>
          </div>
          <div className="azp-principle-grid">
            {principles.map((item) => (
              <article className="azp-principle-card" key={item.title}>
                <div className="azp-principle-card__icon">{item.icon}</div>
                <h3>{item.title}</h3>
                <p>{item.text}</p>
              </article>
            ))}
          </div>
        </section>

        <section className="azp-about-process" aria-labelledby="about-process-title">
          <div className="azp-about-process__heading">
            <span className="azp-eyebrow azp-eyebrow--inverse">یک مسیر ساده</span>
            <h2 id="about-process-title">از شروع تا مرور، قدم‌به‌قدم</h2>
            <p>ابزارها باید فرایند یادگیری را روشن‌تر کنند، نه پیچیده‌تر.</p>
          </div>
          <div className="azp-step-grid">
            {steps.map((step) => (
              <article className="azp-step" key={step.number}>
                <span className="azp-step__number">{step.number}</span>
                <div><h3>{step.title}</h3><p>{step.text}</p></div>
              </article>
            ))}
          </div>
        </section>

        <section className="azp-about-cta" aria-labelledby="about-cta-title">
          <div>
            <span className="azp-eyebrow azp-eyebrow--soft">قدم بعدی</span>
            <h2 id="about-cta-title">برای شروع یک تمرین تازه آماده‌ای؟</h2>
            <p>حساب کاربری بساز یا اگر پرسشی داری، با ما در تماس باش.</p>
          </div>
          <div className="azp-about-cta__actions">
            <Link to="/register" className="azp-button">ساخت حساب <FiArrowLeft aria-hidden="true" /></Link>
            <Link to="/contact" className="azp-text-link">تماس با ما</Link>
          </div>
        </section>
      </div>
    </main>
  </PublicSiteLayout>
);

export default AboutPage;
