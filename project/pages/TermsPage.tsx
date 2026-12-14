import React from 'react';
import { Link } from 'react-router-dom';
import {
  FiAlertCircle,
  FiArrowLeft,
  FiBookOpen,
  FiCheckCircle,
  FiClock,
  FiFileText,
  FiInfo,
  FiLock,
  FiMail,
  FiShield,
  FiUserCheck,
} from 'react-icons/fi';
import PublicSiteLayout from '../components/PublicSiteLayout';

type LegalSection = { id: string; title: string; text: string; icon: React.ReactNode };

const sections: LegalSection[] = [
  {
    id: 'acceptance', title: 'پذیرش قوانین', icon: <FiFileText aria-hidden="true" />,
    text: 'استفاده از سرویس‌های آزمونیک به معنی پذیرش کامل تمامی قوانین و مقررات ذکرشده در این صفحه است. در صورت عدم پذیرش هر یک از بندها، لطفاً از سرویس‌های ما استفاده نکنید. این قوانین برای کلیه کاربران لازم‌الاجراست.',
  },
  {
    id: 'account-security', title: 'حساب کاربری و امنیت', icon: <FiUserCheck aria-hidden="true" />,
    text: 'کاربران مسئول حفظ امنیت اطلاعات حساب کاربری خود هستند. آزمونیک در قبال سوءاستفاده از حساب کاربری توسط اشخاص ثالث مسئولیتی ندارد. کاربر موظف است در صورت مشاهده هرگونه فعالیت مشکوک، بلافاصله مراتب را به پشتیبانی اطلاع دهد. هرگونه انتقال یا فروش حساب کاربری ممنوع است.',
  },
  {
    id: 'generated-content', title: 'محتوای تولیدشده', icon: <FiBookOpen aria-hidden="true" />,
    text: 'کلیه آزمون‌ها و محتوای تولیدشده توسط هوش مصنوعی، متعلق به آزمونیک بوده و استفاده تجاری از آن‌ها بدون کسب مجوز کتبی ممنوع است. کاربران حق کپی‌برداری، توزیع یا فروش محتوای تولیدشده را ندارند. تمامی حقوق مادی و معنوی برای آزمونیک محفوظ است.',
  },
  {
    id: 'privacy', title: 'حریم خصوصی و حفاظت از داده‌ها', icon: <FiLock aria-hidden="true" />,
    text: 'اطلاعات شخصی کاربران مطابق با قوانین حریم خصوصی و مقررات حفاظت از داده‌ها محافظت می‌شود. آزمونیک متعهد است که اطلاعات کاربران را بدون رضایت آن‌ها به هیچ شخص ثالثی منتقل نکند. تمامی داده‌ها در سرورهای امن با بالاترین استانداردهای رمزنگاری ذخیره می‌شوند.',
  },
  {
    id: 'responsibilities', title: 'مسئولیت‌ها و محدودیت‌ها', icon: <FiAlertCircle aria-hidden="true" />,
    text: 'آزمونیک در قبال هرگونه آسیب مستقیم یا غیرمستقیم ناشی از استفاده از سرویس‌ها مسئولیتی ندارد. سرویس‌ها «همان‌طور که هستند» ارائه می‌شوند و آزمونیک هیچ‌گونه تضمینی در مورد دقت، کامل بودن یا به‌روز بودن محتوا نمی‌دهد. کاربران مسئولیت استفاده از نتایج آزمون‌ها را بر عهده دارند.',
  },
  {
    id: 'changes', title: 'تغییرات در قوانین', icon: <FiClock aria-hidden="true" />,
    text: 'آزمونیک حق دارد در هر زمان قوانین و مقررات را تغییر دهد. کاربران موظف به بررسی دوره‌ای این صفحه هستند. تغییرات پس از انتشار در این صفحه، بلافاصله قابل اجرا خواهند بود. ادامه استفاده از سرویس‌ها پس از تغییرات، به معنی پذیرش قوانین جدید است.',
  },
  {
    id: 'payments', title: 'قوانین مالی و پرداخت', icon: <FiInfo aria-hidden="true" />,
    text: 'تمامی پرداخت‌ها از طریق درگاه‌های رسمی و امن انجام می‌شود. مبالغ پرداختی برای اشتراک‌ها، غیرقابل بازگشت است مگر در مواردی که سرویس ارائه نشود. کاربران موظف به پرداخت به‌موقع مبالغ اشتراک هستند. آزمونیک حق تغییر قیمت‌ها را با اطلاع قبلی دارد.',
  },
  {
    id: 'intellectual-property', title: 'مالکیت فکری', icon: <FiShield aria-hidden="true" />,
    text: 'تمامی حقوق مالکیت فکری مربوط به نرم‌افزار، طراحی، لوگو، محتوا و الگوریتم‌های آزمونیک، متعلق به این مجموعه است. هرگونه کپی‌برداری، مهندسی معکوس یا استفاده غیرمجاز از کدها و الگوریتم‌ها، پیگرد قانونی دارد.',
  },
];

const toPersianNumber = (value: number) => String(value).padStart(2, '0').replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);

const TermsPage: React.FC = () => (
  <PublicSiteLayout>
    <main id="main-content" className="az-content-page azp-legal-page azp-terms-page">
      <div className="az-public-container">
        <nav className="azp-breadcrumb" aria-label="مسیر صفحه">
          <Link to="/">خانه</Link><span aria-hidden="true">/</span><span>قوانین و مقررات</span>
        </nav>

        <header className="azp-legal-heading">
          <div>
            <span className="azp-eyebrow azp-eyebrow--soft"><FiFileText aria-hidden="true" /> اسناد آزمونیک</span>
            <h1>قوانین و مقررات</h1>
            <p>شرایط استفاده از خدمات آزمونیک را پیش از استفاده از سرویس‌ها مطالعه کنید.</p>
          </div>
          <div className="azp-legal-meta">
            <span className="azp-legal-meta__icon"><FiClock aria-hidden="true" /></span>
            <span><small>آخرین به‌روزرسانی ثبت‌شده</small><strong>۱۵ فروردین ۱۴۰۴</strong></span>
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
              <p>پرسشی درباره این قوانین دارید؟</p>
              <Link to="/contact">با ما تماس بگیرید <FiArrowLeft aria-hidden="true" /></Link>
            </div>
          </aside>

          <article className="azp-legal-document">
            <div className="azp-legal-intro">
              <span className="azp-legal-intro__icon"><FiInfo aria-hidden="true" /></span>
              <p><strong>درباره این سند</strong> «آزمونیک» پلتفرمی برای ساخت آزمون و مرور عملکرد تحصیلی است. استفاده از این سرویس به منزله پذیرش شرایط زیر است. لطفاً بخش‌های مرتبط با استفاده خود را با دقت بخوانید.</p>
            </div>

            {sections.map((section, index) => (
              <section className="azp-legal-section" id={section.id} key={section.id} aria-labelledby={`${section.id}-title`}>
                <span className="azp-legal-section__icon">{section.icon}</span>
                <div className="azp-legal-section__body">
                  <span className="azp-legal-section__number">بخش {toPersianNumber(index + 1)}</span>
                  <h2 id={`${section.id}-title`}>{section.title}</h2>
                  <p>{section.text}</p>
                  {section.id === 'privacy' && <Link className="azp-inline-link" to="/privacy">مطالعه سیاست حریم خصوصی <FiArrowLeft aria-hidden="true" /></Link>}
                </div>
              </section>
            ))}

            <div className="azp-legal-endnote">
              <FiCheckCircle aria-hidden="true" />
              <p>با ثبت‌نام و استفاده از سرویس‌های آزمونیک، تأیید می‌کنید که این شرایط را مطالعه کرده‌اید. هنگام ثبت‌نام نیز گزینه موافقت با قوانین را بررسی کنید.</p>
              <Link to="/register" className="azp-button">رفتن به ثبت‌نام <FiArrowLeft aria-hidden="true" /></Link>
            </div>
          </article>
        </div>

        <nav className="azp-related-docs" aria-label="صفحات مرتبط">
          <Link to="/privacy"><span><FiShield aria-hidden="true" /></span><div><small>سند مرتبط</small><strong>حریم خصوصی</strong></div><FiArrowLeft aria-hidden="true" /></Link>
          <Link to="/contact"><span><FiMail aria-hidden="true" /></span><div><small>پشتیبانی</small><strong>تماس با ما</strong></div><FiArrowLeft aria-hidden="true" /></Link>
        </nav>
      </div>
    </main>
  </PublicSiteLayout>
);

export default TermsPage;
