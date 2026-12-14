import React, { useState } from 'react';
import { Link } from 'react-router-dom';
import {
  FiAlertCircle,
  FiArrowLeft,
  FiCheckCircle,
  FiInstagram,
  FiMail,
  FiMapPin,
  FiMessageCircle,
  FiSend,
  FiUser,
} from 'react-icons/fi';
import PublicSiteLayout from '../components/PublicSiteLayout';
import api from '../services/api';

type ContactStatus = { type: 'success' | 'error' | null; message: string };

const ContactPage: React.FC = () => {
  const [formData, setFormData] = useState({ name: '', email: '', subject: '', message: '' });
  const [status, setStatus] = useState<ContactStatus>({ type: null, message: '' });
  const [loading, setLoading] = useState(false);

  const handleChange = (event: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) => {
    const { name, value } = event.target;
    setFormData((current) => ({ ...current, [name]: value }));
  };

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoading(true);
    setStatus({ type: null, message: '' });

    try {
      const response = await api.post('/contact/submit', formData);
      if (response.data?.success) {
        setStatus({ type: 'success', message: 'پیام شما با موفقیت ارسال شد. از اینکه با ما در ارتباط هستید، سپاسگزاریم.' });
        setFormData({ name: '', email: '', subject: '', message: '' });
      } else {
        setStatus({ type: 'error', message: response.data?.message || 'ارسال پیام انجام نشد. لطفاً دوباره تلاش کنید.' });
      }
    } catch (error: any) {
      setStatus({ type: 'error', message: error.response?.data?.message || 'ارتباط با سرور برقرار نشد. کمی بعد دوباره تلاش کنید.' });
    } finally {
      setLoading(false);
    }
  };

  return (
    <PublicSiteLayout>
      <main id="main-content" className="az-content-page azp-contact-page">
        <div className="az-public-container">
          <nav className="azp-breadcrumb" aria-label="مسیر صفحه">
            <Link to="/">خانه</Link><span aria-hidden="true">/</span><span>تماس با ما</span>
          </nav>

          <header className="azp-contact-heading">
            <div>
              <span className="azp-eyebrow azp-eyebrow--soft"><FiMessageCircle aria-hidden="true" /> در ارتباط باشیم</span>
              <h1>چطور می‌توانیم <em>کمکتان کنیم؟</em></h1>
              <p>پیشنهاد، پرسش یا بازخوردی دارید؟ پیام‌تان را برای ما بفرستید یا از راه‌های ارتباطی زیر استفاده کنید.</p>
            </div>
            <div className="azp-contact-heading__mark" aria-hidden="true"><FiMail /></div>
          </header>

          <section className="azp-contact-grid" aria-label="راه‌های ارتباط با آزمونیک">
            <aside className="azp-contact-card">
              <span className="azp-contact-card__eyebrow">راه‌های ارتباطی</span>
              <h2>با ما در تماس باشید</h2>
              <p className="azp-contact-card__intro">برای پرسش‌های عمومی یا پیگیری درخواست، از یکی از راه‌های زیر استفاده کنید.</p>

              <a className="azp-contact-method" href="mailto:almally927@gmail.com">
                <span className="azp-contact-method__icon"><FiMail aria-hidden="true" /></span>
                <span><small>ایمیل</small><strong>almally927@gmail.com</strong></span>
                <span className="azp-contact-method__arrow"><FiArrowLeft aria-hidden="true" /></span>
              </a>

              <a className="azp-contact-method" href="https://instagram.com/azmoonik_ir" target="_blank" rel="noreferrer">
                <span className="azp-contact-method__icon"><FiInstagram aria-hidden="true" /></span>
                <span><small>اینستاگرام</small><strong dir="ltr">@azmoonik_ir</strong></span>
                <span className="azp-contact-method__arrow"><FiArrowLeft aria-hidden="true" /></span>
              </a>

              <div className="azp-contact-method azp-contact-method--static">
                <span className="azp-contact-method__icon"><FiMapPin aria-hidden="true" /></span>
                <span><small>نشانی</small><strong>یزد، پارک علم و فناوری یزد</strong></span>
              </div>

              <div className="azp-contact-note">
                <span><FiMessageCircle aria-hidden="true" /></span>
                <p>در پیام‌تان موضوع را کوتاه و روشن بنویسید تا پیگیری درخواست آسان‌تر باشد.</p>
              </div>
            </aside>

            <section className="azp-contact-form-card" aria-labelledby="contact-form-title">
              <div className="azp-contact-form-card__heading">
                <span className="azp-contact-form-card__icon"><FiSend aria-hidden="true" /></span>
                <div>
                  <h2 id="contact-form-title">ارسال پیام</h2>
                  <p>فرم را تکمیل کنید تا پیام شما برای تیم آزمونیک ارسال شود.</p>
                </div>
              </div>

              {status.type && (
                <div className={`azp-form-status azp-form-status--${status.type}`} role={status.type === 'error' ? 'alert' : 'status'} aria-live="polite">
                  {status.type === 'success' ? <FiCheckCircle aria-hidden="true" /> : <FiAlertCircle aria-hidden="true" />}
                  <span>{status.message}</span>
                </div>
              )}

              <form className="azp-contact-form" onSubmit={handleSubmit}>
                <div className="azp-contact-form__row">
                  <div className="azp-field">
                    <label htmlFor="contact-name"><FiUser aria-hidden="true" /> نام و نام خانوادگی <span className="azp-required" aria-hidden="true">*</span></label>
                    <input id="contact-name" type="text" name="name" value={formData.name} onChange={handleChange} placeholder="نام شما" autoComplete="name" required />
                  </div>
                  <div className="azp-field">
                    <label htmlFor="contact-email"><FiMail aria-hidden="true" /> ایمیل <span className="azp-required" aria-hidden="true">*</span></label>
                    <input id="contact-email" type="email" name="email" value={formData.email} onChange={handleChange} placeholder="name@example.com" autoComplete="email" dir="ltr" required />
                  </div>
                </div>
                <div className="azp-field">
                  <label htmlFor="contact-subject">موضوع پیام</label>
                  <input id="contact-subject" type="text" name="subject" value={formData.subject} onChange={handleChange} placeholder="مثلاً: پیشنهاد برای بهبود سایت" />
                </div>
                <div className="azp-field">
                  <label htmlFor="contact-message">متن پیام <span className="azp-required" aria-hidden="true">*</span></label>
                  <textarea id="contact-message" name="message" value={formData.message} onChange={handleChange} placeholder="پیام خود را اینجا بنویسید..." rows={6} required />
                </div>
                <div className="azp-contact-form__submit-row">
                  <span>فیلدهای ستاره‌دار الزامی هستند.</span>
                  <button type="submit" className="azp-button" disabled={loading}>
                    {loading ? 'در حال ارسال…' : <>ارسال پیام <FiSend aria-hidden="true" /></>}
                  </button>
                </div>
              </form>
            </section>
          </section>

          <div className="azp-contact-bottom-link">
            <span>می‌خواهید با خدمات آزمونیک بیشتر آشنا شوید؟</span>
            <Link to="/about">درباره آزمونیک <FiArrowLeft aria-hidden="true" /></Link>
          </div>
        </div>
      </main>
    </PublicSiteLayout>
  );
};

export default ContactPage;
