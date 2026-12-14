import React, { useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiArrowLeft, FiBookOpen, FiCheckCircle, FiChevronDown, FiClock,
  FiHelpCircle, FiMail, FiSearch, FiShield, FiUsers,
} from 'react-icons/fi';
import PublicSiteLayout from '../components/PublicSiteLayout';
import '../styles/faq-page.css';

type Faq = { question: string; answer: string };
type FaqCategory = { name: string; questions: Faq[] };

const faqCategories: FaqCategory[] = [
  {
    name: 'حساب کاربری',
    questions: [
      { question: 'چگونه حساب کاربری ایجاد کنم؟', answer: 'در صفحه اصلی گزینه «ثبت‌نام» را انتخاب کنید، نام، شماره موبایل و رمز عبور را وارد کنید و کد تأییدی را که به موبایل شما فرستاده می‌شود ثبت کنید.' },
      { question: 'چگونه رمز عبورم را بازیابی کنم؟', answer: 'در صفحه ورود، گزینه «فراموشی رمز عبور» را انتخاب کنید، شماره موبایلی را که با آن ثبت‌نام کرده‌اید وارد کنید و کد بازیابی را دنبال کنید.' },
      { question: 'آیا می‌توانم نقش کاربری خود را تغییر دهم؟', answer: 'پس از ورود به حساب، بخش «پروفایل» را برای تغییر نقش بررسی کنید. اگر گزینهٔ تغییر نقش در دسترس نیست یا حساب با نقش اشتباه ساخته شده است، از صفحه تماس با ما درخواست بررسی بفرستید.' },
    ],
  },
  {
    name: 'آزمون‌ها',
    questions: [
      { question: 'چگونه می‌توانم یک آزمون جدید بسازم؟', answer: 'پس از ورود به پنل کاربری، گزینه «ساخت آزمون جدید» را انتخاب کنید؛ متن منبع یا درس و پایهٔ موردنظر را وارد کنید و تنظیمات آزمون را مشخص کنید.' },
      { question: 'نتایج آزمون‌ها کجا ذخیره می‌شوند؟', answer: 'نتایج و آزمون‌های ذخیره‌شده در بخش «آزمون‌های من» یا تاریخچهٔ پنل کاربری در دسترس‌اند؛ برای دیدن پاسخ‌ها و نتیجه، آزمون تکمیل‌شده را باز کنید.' },
      { question: 'چطور پاسخ‌های آزمون را مرور کنم؟', answer: 'آزمون تکمیل‌شده را از تاریخچه باز کنید تا پاسخ‌ها و نتیجه در دسترس باشد.' },
    ],
  },
  {
    name: 'اشتراک و پرداخت',
    questions: [
      { question: 'چه پلن‌های اشتراکی وجود دارد؟', answer: 'در صفحه «اشتراک‌ها» جزئیات پلن‌های فعال و محدودیت‌هایشان را ببینید. پلن‌های رایگان، استاندارد و حرفه‌ای با امکاناتی مانند تعداد آزمون، تعداد سؤال و کلاس آنلاین معرفی شده‌اند؛ شرایط فعلی هر پلن را همان‌جا بررسی کنید.' },
      { question: 'چگونه می‌توانم اشتراک خود را لغو کنم؟', answer: 'در بخش «اشتراک‌ها» در پنل کاربری، گزینهٔ لغو اشتراک را انتخاب کنید. مطابق اطلاعات پلن، پس از لغو تا پایان دورهٔ فعلی می‌توانید از خدمات استفاده کنید.' },
      { question: 'چطور وضعیت اشتراکم را بررسی کنم؟', answer: 'وضعیت و تاریخ پایان اشتراک از بخش اشتراک‌ها در پنل کاربری قابل مشاهده است.' },
    ],
  },
  {
    name: 'کلاس‌ها',
    questions: [
      { question: 'معلم چطور کلاس ایجاد می‌کند؟', answer: 'معلم در پنل خود، بخش «مدیریت کلاس‌ها» را باز می‌کند و گزینهٔ ساخت کلاس را می‌زند؛ سپس کد کلاس را برای دعوت دانش‌آموزان در اختیارشان می‌گذارد.' },
      { question: 'چطور به کلاس بپیوندم؟', answer: 'در پنل دانش‌آموز، بخش «پیوستن به کلاس» را باز کنید و کدی را که از معلم گرفته‌اید وارد کنید.' },
    ],
  },
  {
    name: 'پشتیبانی',
    questions: [
      { question: 'چطور با پشتیبانی تماس بگیرم؟', answer: 'از صفحه تماس با ما پیام یا تیکت بفرستید، یا به نشانی almally927@gmail.com ایمیل بزنید.' },
      { question: 'اگر پیام یا پیشنهادی داشته باشم از کجا ارسال کنم؟', answer: 'فرم صفحه تماس با ما برای پرسش، گزارش مشکل و پیشنهادهای شما در دسترس است.' },
      { question: 'ساعات کاری پشتیبانی چگونه است؟', answer: 'مشاور هوشمند آزمونیک ۲۴ ساعته آنلاین است. برای سؤال‌های دیگر می‌توانید از راه ایمیل یا اینستاگرام با پشتیبانی در ارتباط باشید.' },
    ],
  },
];

const categoryIcons: Record<string, React.ReactNode> = {
  'حساب کاربری': <FiUsers aria-hidden="true" />,
  'آزمون‌ها': <FiBookOpen aria-hidden="true" />,
  'اشتراک و پرداخت': <FiShield aria-hidden="true" />,
  'کلاس‌ها': <FiUsers aria-hidden="true" />,
  'پشتیبانی': <FiHelpCircle aria-hidden="true" />,
};

const totalQuestions = faqCategories.reduce((count, category) => count + category.questions.length, 0);

const FAQPage: React.FC = () => {
  const [searchTerm, setSearchTerm] = useState('');
  const [activeCategory, setActiveCategory] = useState('همه');
  const categories = ['همه', ...faqCategories.map((category) => category.name)];

  const filteredCategories = useMemo(() => {
    const query = searchTerm.trim().toLocaleLowerCase('fa');
    return faqCategories.map((category) => ({
      ...category,
      questions: category.questions.filter((item) => {
        const categoryMatches = activeCategory === 'همه' || category.name === activeCategory;
        const textMatches = !query || `${item.question} ${item.answer} ${category.name}`.toLocaleLowerCase('fa').includes(query);
        return categoryMatches && textMatches;
      }),
    })).filter((category) => category.questions.length > 0);
  }, [activeCategory, searchTerm]);

  const resultCount = filteredCategories.reduce((sum, category) => sum + category.questions.length, 0);

  return (
    <PublicSiteLayout>
      <main id="main-content" className="az-content-page azp-faq-page">
        <div className="az-public-container">
          <nav className="azp-breadcrumb" aria-label="مسیر صفحه">
            <Link to="/">خانه</Link><span aria-hidden="true">/</span><span>پرسش‌های متداول</span>
          </nav>

          <header className="azp-faq-hero">
            <div className="azp-faq-hero__copy">
              <span className="azp-faq-hero__eyebrow"><FiHelpCircle aria-hidden="true" /> راهنمای آزمونیک</span>
              <h1>پاسخ پرسش‌ها،<br /><em>روشن و بی‌دردسر</em></h1>
              <p>هرچه درباره حساب کاربری، آزمون‌ها، کلاس‌ها و اشتراک نیاز داری، اینجا یک‌جا پیدا می‌کنی.</p>
              <div className="azp-faq-hero__trust">
                <span><FiCheckCircle aria-hidden="true" /> پاسخ‌های کاربردی</span>
                <span><FiClock aria-hidden="true" /> پیدا کردن سریع راهنما</span>
              </div>
            </div>
            <div className="azp-faq-hero__visual" aria-hidden="true">
              <div className="azp-faq-orbit azp-faq-orbit--one" />
              <div className="azp-faq-orbit azp-faq-orbit--two" />
              <div className="azp-faq-hero-card">
                <div className="azp-faq-hero-card__icon"><FiBookOpen /></div>
                <small>مرکز راهنمای آزمونیک</small>
                <strong>{totalQuestions} پاسخ آماده</strong>
                <p>برای شروع، ادامه و تجربه بهتر یادگیری</p>
                <div className="azp-faq-hero-card__lines"><i /><i /><i /></div>
              </div>
              <span className="azp-faq-float azp-faq-float--top"><FiCheckCircle /> راهنمای کوتاه و روشن</span>
              <span className="azp-faq-float azp-faq-float--bottom"><FiUsers /> برای دانش‌آموز و معلم</span>
            </div>
          </header>

          <section className="azp-faq-tools" aria-label="جست‌وجو و دسته‌بندی پرسش‌ها">
            <div className="azp-faq-tools__heading">
              <span className="azp-faq-tools__icon"><FiSearch aria-hidden="true" /></span>
              <div><strong>دنبال چه پاسخی هستی؟</strong><small>یک واژه بنویس یا دسته‌بندی دلخواهت را انتخاب کن.</small></div>
            </div>
            <label className="azp-faq-search">
              <FiSearch aria-hidden="true" />
              <input
                type="search"
                value={searchTerm}
                onChange={(event) => setSearchTerm(event.target.value)}
                placeholder="مثلاً بازیابی رمز، آزمون یا کلاس"
                aria-label="جست‌وجو در پرسش‌های متداول"
              />
              {searchTerm && <button type="button" onClick={() => setSearchTerm('')} aria-label="پاک کردن جست‌وجو">×</button>}
            </label>
          </section>

          <div className="azp-faq-categories" role="group" aria-label="دسته‌بندی پرسش‌ها">
            {categories.map((category) => (
              <button
                type="button"
                key={category}
                className={activeCategory === category ? 'is-active' : undefined}
                aria-pressed={activeCategory === category}
                onClick={() => setActiveCategory(category)}
              >
                {category !== 'همه' && categoryIcons[category]}
                {category}
              </button>
            ))}
          </div>

          <section className="azp-faq-results" aria-live="polite">
            <div className="azp-faq-results__head">
              <div><span className="azp-faq-section-kicker">مرکز راهنما</span><h2>پرسش و پاسخ</h2></div>
              <span className="azp-faq-count">{resultCount} پرسش</span>
            </div>
            {filteredCategories.length ? filteredCategories.map((category) => (
              <section className="azp-faq-group" key={category.name} aria-label={category.name}>
                <h3><span className="azp-faq-group__icon">{categoryIcons[category.name]}</span>{category.name}<small>{category.questions.length} پاسخ</small></h3>
                <div className="azp-faq-list">
                  {category.questions.map((item, index) => (
                    <details className="azp-faq-item" key={item.question}>
                      <summary>
                        <span className="azp-faq-item__number">{String(index + 1).padStart(2, '0')}</span>
                        <span className="azp-faq-item__question">{item.question}</span>
                        <span className="azp-faq-item__toggle"><FiChevronDown aria-hidden="true" /></span>
                      </summary>
                      <div className="azp-faq-answer"><p>{item.answer}</p></div>
                    </details>
                  ))}
                </div>
              </section>
            )) : (
              <div className="azp-faq-empty"><FiSearch aria-hidden="true" /><strong>پاسخی پیدا نشد</strong><span>عبارت دیگری را جست‌وجو کنید یا دسته‌بندی را تغییر دهید.</span></div>
            )}
          </section>

          <section className="azp-faq-contact">
            <span className="azp-faq-contact__icon"><FiMail aria-hidden="true" /></span>
            <div><span className="azp-faq-contact__eyebrow">پشتیبانی آزمونیک</span><h2>پاسخ موردنظرت را پیدا نکردی؟</h2><p>تیم پشتیبانی برای راهنمایی بیشتر در کنارت است.</p></div>
            <Link to="/contact" className="azp-button">تماس با ما <FiArrowLeft aria-hidden="true" /></Link>
          </section>
        </div>
      </main>
    </PublicSiteLayout>
  );
};

export default FAQPage;
