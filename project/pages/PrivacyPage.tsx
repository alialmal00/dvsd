import React from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowLeft,
  FiBell,
  FiBookOpen,
  FiCheckCircle,
  FiClock,
  FiDatabase,
  FiEye,
  FiFileText,
  FiInfo,
  FiMail,
  FiShield,
  FiTrash2,
  FiUserCheck,
  FiUsers,
} from 'react-icons/fi';
import PublicSiteLayout from '../components/PublicSiteLayout';

type PrivacySection = { id: string; title: string; text: string; icon: React.ReactNode };

const sections: PrivacySection[] = [
  {
    id: 'collected-data', title: 'اطلاعات جمع‌آوری‌شده', icon: <FiDatabase aria-hidden="true" />,
    text: 'ما اطلاعات زیر را جمع‌آوری می‌کنیم: نام و نام خانوادگی، شماره موبایل، اطلاعات تحصیلی (مقطع، رشته، مدرسه/دانشگاه)، محتوای آزمون‌ها و پاسخ‌های شما، اطلاعات فنی مانند آدرس IP، نوع مرورگر و دستگاه، تاریخ و زمان فعالیت شما در سامانه. تمامی اطلاعات با رضایت شما و برای ارائه خدمات بهتر جمع‌آوری می‌شوند.',
  },
  {
    id: 'data-use', title: 'نحوه استفاده از اطلاعات', icon: <FiEye aria-hidden="true" />,
    text: 'اطلاعات شما برای ارائه خدمات آزمون‌سازی، تحلیل عملکرد تحصیلی، بهبود تجربه کاربری، شخصی‌سازی محتوا، ارسال اطلاعیه‌ها و یادآوری‌ها، پشتیبانی و پاسخ به سوالات شما استفاده می‌شود. همچنین از داده‌های جمع‌آوری شده برای بهبود الگوریتم‌های هوش مصنوعی استفاده می‌کنیم.',
  },
  {
    id: 'security', title: 'امنیت اطلاعات', icon: <FiShield aria-hidden="true" />,
    text: 'ما از پروتکل‌های امنیتی پیشرفته (SSL/TLS) برای محافظت از اطلاعات شما استفاده می‌کنیم. تمام داده‌ها در سرورهای امن با رمزنگاری AES-256 ذخیره می‌شوند. دسترسی به اطلاعات کاربران محدود به پرسنل مجاز است و تمامی فعالیت‌ها ثبت و پایش می‌شود.',
  },
  {
    id: 'sharing', title: 'اشتراک‌گذاری اطلاعات', icon: <FiUsers aria-hidden="true" />,
    text: 'اطلاعات شخصی شما بدون رضایت صریح، با هیچ شخص ثالثی به اشتراک گذاشته نمی‌شود، مگر در موارد قانونی (با حکم دادگاه) یا برای ارائه خدمات (مانند درگاه پرداخت). اطلاعات به صورت انبوه و ناشناس ممکن است برای تحقیقات آماری استفاده شود.',
  },
  {
    id: 'retention', title: 'ذخیره‌سازی و حذف اطلاعات', icon: <FiTrash2 aria-hidden="true" />,
    text: 'شما می‌توانید در هر زمان درخواست حذف حساب کاربری و تمام داده‌های مرتبط را بدهید. اطلاعات تا ۳۰ روز پس از درخواست حذف نگهداری می‌شوند و سپس به طور کامل پاک می‌شوند. اطلاعات مالی بر اساس قوانین مالیاتی تا ۱۰ سال نگهداری می‌شوند.',
  },
  {
    id: 'cookies', title: 'کوکی‌ها', icon: <FiBell aria-hidden="true" />,
    text: 'ما از کوکی‌ها برای بهبود تجربه کاربری، حفظ وضعیت ورود، ذخیره تنظیمات کاربر، تحلیل عملکرد و ارائه محتوای شخصی‌سازی شده استفاده می‌کنیم. شما می‌توانید کوکی‌ها را در مرورگر خود مدیریت یا غیرفعال کنید. غیرفعال کردن کوکی‌ها ممکن است برخی از قابلیت‌های سایت را محدود کند.',
  },
  {
    id: 'user-rights', title: 'حقوق کاربران', icon: <FiUserCheck aria-hidden="true" />,
    text: 'شما حق دارید: به اطلاعات خود دسترسی داشته باشید، اطلاعات نادرست را تصحیح کنید، درخواست حذف اطلاعات بدهید، از پردازش اطلاعات خود مخالفت کنید، اطلاعات خود را به صورت قابل حمل دریافت کنید، و از نحوه استفاده از اطلاعات خود مطلع شوید. برای اعمال این حقوق، با پشتیبانی تماس بگیرید.',
  },
  {
    id: 'policy-changes', title: 'تغییرات در سیاست حریم خصوصی', icon: <FiClock aria-hidden="true" />,
    text: 'ما ممکن است این سیاست را به‌روزرسانی کنیم. تغییرات در این صفحه منتشر می‌شود و تاریخ به‌روزرسانی در بالا درج می‌گردد. کاربران موظف به بررسی دوره‌ای این صفحه هستند. ادامه استفاده از سرویس‌ها پس از تغییرات، به معنی پذیرش سیاست جدید است.',
  },
];

const rights = ['دسترسی به اطلاعات', 'تصحیح اطلاعات', 'حذف اطلاعات', 'مخالفت با پردازش', 'دریافت نسخه قابل‌حمل', 'اطلاع از نحوه استفاده'];
const toPersianNumber = (value: number) => String(value).padStart(2, '0').replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

const PrivacyPage: React.FC = () => (
  <PublicSiteLayout>
    <main id="main-content" className="az-content-page azp-legal-page azp-privacy-page">
      <div className="az-public-container">
        <nav className="azp-breadcrumb" aria-label="مسیر صفحه">
          <Link to="/">خانه</Link><span aria-hidden="true">/</span><span>حریم خصوصی</span>
        </nav>

        <header className="azp-legal-heading">
          <div>
            <span className="azp-eyebrow azp-eyebrow--soft"><FiShield aria-hidden="true" /> شفافیت و اعتماد</span>
            <h1>حریم خصوصی</h1>
            <p>در این صفحه توضیح داده‌ایم چه اطلاعاتی در سرویس استفاده می‌شود و چه حقوقی درباره آن دارید.</p>
          </div>
          <div className="azp-legal-meta azp-legal-meta--privacy">
            <span className="azp-legal-meta__icon"><FiDatabase aria-hidden="true" /></span>
            <span><small>موضوع این سند</small><strong>اطلاعات و داده‌های کاربر</strong></span>
          </div>
        </header>

        <div className="azp-legal-layout">
          <aside className="azp-legal-toc" aria-label="فهرست مطالب">
            <div className="azp-legal-toc__heading"><FiBookOpen aria-hidden="true" /><strong>فهرست مطالب</strong></div>
            <nav>
              {sections.map((section, index) => (
                <a href={`#${section.id}`} key={section.id}><span>{toPersianNumber(index + 1)}</span>{section.title}</a>
              ))}
            </nav>
            <div className="azp-legal-toc__help">
              <span><FiMail aria-hidden="true" /></span>
              <p>برای پرسش یا درخواست مرتبط با داده‌ها</p>
              <Link to="/contact">با ما تماس بگیرید <FiArrowLeft aria-hidden="true" /></Link>
            </div>
          </aside>

          <article className="azp-legal-document">
            <div className="azp-legal-intro azp-legal-intro--privacy">
              <span className="azp-legal-intro__icon"><FiInfo aria-hidden="true" /></span>
              <p><strong>حریم خصوصی شما مهم است.</strong> این سیاست، نحوه جمع‌آوری، استفاده و محافظت از اطلاعات شما را توضیح می‌دهد. اگر درباره بخشی از آن پرسشی دارید، از راه صفحه تماس با ما پیام بفرستید.</p>
            </div>

            {sections.map((section, index) => (
              <section className="azp-legal-section" id={section.id} key={section.id} aria-labelledby={`${section.id}-title`}>
                <span className="azp-legal-section__icon">{section.icon}</span>
                <div className="azp-legal-section__body">
                  <span className="azp-legal-section__number">بخش {toPersianNumber(index + 1)}</span>
                  <h2 id={`${section.id}-title`}>{section.title}</h2>
                  <p>{section.text}</p>
                </div>
              </section>
            ))}

            <section className="azp-rights-panel" aria-labelledby="privacy-rights-title">
              <div className="azp-rights-panel__heading">
                <span><FiCheckCircle aria-hidden="true" /></span>
                <div><small>خلاصه حقوق کاربر</small><h2 id="privacy-rights-title">در یک نگاه</h2></div>
              </div>
              <ul>
                {rights.map((right) => <li key={right}><FiCheckCircle aria-hidden="true" />{right}</li>)}
              </ul>
              <p>برای پیگیری هر یک از این درخواست‌ها، از طریق صفحه تماس با ما با پشتیبانی در ارتباط باشید.</p>
              <Link to="/contact" className="azp-button">ارتباط با پشتیبانی <FiArrowLeft aria-hidden="true" /></Link>
            </section>
          </article>
        </div>

        <nav className="azp-related-docs" aria-label="صفحات مرتبط">
          <Link to="/terms"><span><FiFileText aria-hidden="true" /></span><div><small>سند مرتبط</small><strong>قوانین و مقررات</strong></div><FiArrowLeft aria-hidden="true" /></Link>
          <Link to="/contact"><span><FiMail aria-hidden="true" /></span><div><small>پشتیبانی</small><strong>تماس با ما</strong></div><FiArrowLeft aria-hidden="true" /></Link>
        </nav>
      </div>
    </main>
  </PublicSiteLayout>
);

export default PrivacyPage;
