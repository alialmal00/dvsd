// src/pages/Landing.tsx
import React, { useState, useEffect, useRef } from 'react';
import { Link } from 'react-router-dom';
import {
  FiUpload, FiSettings, FiCheckCircle, FiBarChart2, FiUsers, FiMail,
  FiFileText, FiTarget, FiAward, FiClock, FiShield,
  FiInstagram, FiMapPin, FiSend, FiPlayCircle, FiHome, FiMessageSquare,
  FiDownload, FiZap, FiStar, FiBookOpen, FiCpu,
  FiChevronDown, FiCreditCard, FiCheck,
  FiSmartphone, FiLock, FiUser, FiMenu, FiX,
  FiExternalLink, FiFile, FiGlobe, FiEdit3, FiPhone
} from 'react-icons/fi';
import logoImg from '../assets/images/logo.png';
import heroImg from '../assets/images/hero31.png';
import api from '../services/api';

/* ── Color tokens based on logo (blue-purple gradient) ──
   Logo dominant colors: #0a0d82 (dark navy) → #0748c8 (medium blue) → #6a1be9 (purple) → #0d83e6 (bright blue)
   Primary:   #1e3a8a (indigo-800)
   Gradient:  #1e3a8a → #6a1be9
   Light bg:  #eef2ff (indigo-50)
   Accent:    #3b82f6 (blue-500)
*/

const Landing = () => {
  const [activeSection, setActiveSection] = useState('home');
  const [showLoader, setShowLoader] = useState(true);
  const [openFaq, setOpenFaq] = useState<number | null>(null);
  const [activeRole, setActiveRole] = useState<'student' | 'teacher' | 'university'>('student');
  const [mobileMenu, setMobileMenu] = useState(false);
  const [contactForm, setContactForm] = useState({ name: '', email: '', message: '' });
  const [contactStatus, setContactStatus] = useState<{ type: 'success' | 'error' | null; text: string }>({ type: null, text: '' });
  const [contactLoading, setContactLoading] = useState(false);
  const [leadForm, setLeadForm] = useState({ name: '', email: '', role: 'student', message: '' });
  const [leadStatus, setLeadStatus] = useState<{ type: 'success' | 'error' | null; text: string }>({ type: null, text: '' });
  const [leadLoading, setLeadLoading] = useState(false);

  const homeRef = useRef<HTMLDivElement>(null);
  const featuresRef = useRef<HTMLDivElement>(null);
  const howRef = useRef<HTMLDivElement>(null);
  const guideRef = useRef<HTMLDivElement>(null);
  const faqRef = useRef<HTMLDivElement>(null);
  const contactRef = useRef<HTMLDivElement>(null);

  const handleLandingContactSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setContactStatus({ type: null, text: '' });
    if (!contactForm.name.trim() || !contactForm.email.trim() || !contactForm.message.trim()) {
      setContactStatus({ type: 'error', text: 'نام، ایمیل و پیام را کامل وارد کنید.' });
      return;
    }
    setContactLoading(true);
    try {
      const res = await api.post('/contact/submit', {
        name: contactForm.name.trim(),
        email: contactForm.email.trim(),
        subject: 'پیام از صفحه اصلی',
        message: contactForm.message.trim()
      });
      if (res.data?.success) {
        setContactStatus({ type: 'success', text: 'پیام شما با موفقیت ثبت شد. در اولین فرصت بررسی می‌شود.' });
        setContactForm({ name: '', email: '', message: '' });
      } else {
        setContactStatus({ type: 'error', text: res.data?.message || 'ارسال پیام انجام نشد.' });
      }
    } catch (error: any) {
      setContactStatus({ type: 'error', text: error.response?.data?.message || 'خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.' });
    } finally {
      setContactLoading(false);
    }
  };

  useEffect(() => {
    const t = setTimeout(() => setShowLoader(false), 1200);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    const handleScroll = () => {
      const scrollY = window.scrollY + 100;
      const sections = [
        { id: 'home', ref: homeRef },
        { id: 'features', ref: featuresRef },
        { id: 'how', ref: howRef },
        { id: 'guide', ref: guideRef },
        { id: 'faq', ref: faqRef },
        { id: 'contact', ref: contactRef },
      ];
      let active = 'home';
      for (const s of sections) {
        if (s.ref?.current) {
          const el = s.ref.current;
          if (scrollY >= el.offsetTop - 100 && scrollY < el.offsetTop + el.offsetHeight - 100) { active = s.id; break; }
        }
      }
      setActiveSection(active);
    };
    window.addEventListener('scroll', handleScroll);
    return () => window.removeEventListener('scroll', handleScroll);
  }, []);

  const scrollTo = (ref: React.RefObject<HTMLDivElement>) => {
    if (ref.current) {
      window.scrollTo({ top: ref.current.getBoundingClientRect().top + window.pageYOffset - 70, behavior: 'smooth' });
      setMobileMenu(false);
    }
  };

  if (showLoader) {
    return (
      <div style={{
        position: 'fixed', inset: 0, background: 'linear-gradient(135deg, #1e3a8a, #6a1be9)',
        display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 9999,
        animation: 'fadeOut .5s ease forwards .8s'
      }}>
        <style>{`@keyframes fadeOut{to{opacity:0;visibility:hidden}} @keyframes scaleIn{from{opacity:0;transform:scale(.5)}to{opacity:1;transform:scale(1)}} @keyframes pulse{0%,100%{transform:scale(1)}50%{transform:scale(1.05)}} @keyframes spin{to{transform:rotate(360deg)}}`}</style>
        <div style={{ textAlign: 'center', animation: 'scaleIn .6s ease-out' }}>
          <div style={{ width: 80, height: 80, margin: '0 auto 16px', borderRadius: 20, background: 'rgba(255,255,255,.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', animation: 'pulse 2s ease-in-out infinite' }}>
            <img src={logoImg} alt="آزمونیک" style={{ width: 56, height: 56, objectFit: 'contain', filter: 'brightness(0) invert(1)' }} />
          </div>
          <div style={{ color: '#fff', fontSize: '1.4rem', fontWeight: 800, marginBottom: 12 }}>آزمونیک</div>
          <div style={{ width: 40, height: 40, border: '3px solid rgba(255,255,255,.3)', borderTopColor: '#fff', borderRadius: '50%', animation: 'spin .8s linear infinite', margin: '0 auto' }}></div>
        </div>
      </div>
    );
  }

  const navItems = [
    { id: 'home', label: 'خانه', icon: <FiHome size={18} />, ref: homeRef },
    { id: 'features', label: 'امکانات', icon: <FiTarget size={18} />, ref: featuresRef },
    { id: 'how', label: 'نحوه کار', icon: <FiZap size={18} />, ref: howRef },
    { id: 'guide', label: 'راهنما', icon: <FiBookOpen size={18} />, ref: guideRef },
    { id: 'faq', label: 'سوالات', icon: <FiHelpCircle size={18} />, ref: faqRef },
    { id: 'contact', label: 'تماس', icon: <FiMail size={18} />, ref: contactRef },
  ];

  const features = [
    { featured: true, tag: 'مزیت اصلی', icon: <FiBarChart2 />, title: 'تحلیل نقاط ضعف، بر اساس مبحث', desc: 'نتیجه‌ی هر آزمون بر اساس مبحث‌ها تحلیل می‌شود. این‌طور می‌فهمی کجا محکمی و کجا باید بیشتر تمرین کنی، پیش از امتحان واقعی.', chips: ['بر اساس مبحث', 'نقاط قوت و ضعف', 'نتیجه‌ی هر آزمون'] },
    { icon: <FiBookOpen />, title: 'ساخت آزمون از جزوه و سرفصل رسمی', desc: 'جزوه‌ی خودت را وارد کن یا پایه و کتاب را انتخاب کن. سؤال‌ها بر اساس سرفصل رسمی کتاب‌های درسی (پایه ۱ تا ۱۲) و محدوده‌ای که تعیین می‌کنی ساخته می‌شوند.' },
    { icon: <FiUsers />, title: 'آزمون کلاسی برای معلم و استاد', desc: 'کلاس بساز، کد کلاس را بفرست، آزمون را منتشر کن و آمار کلاس را در همان صفحه ببین.' },
    { icon: <FiCheckCircle />, title: 'تصحیح فوری و نمره منفی', desc: 'پاسخ‌ها بعد از ارسال تصحیح می‌شوند. معلم می‌تواند برای پاسخ غلط چهارگزینه‌ای نمره منفی تعیین کند.' },
    { icon: <FiSettings />, title: 'تنظیم کامل و دانلود', desc: 'نوع سؤال، سطح دشواری، تعداد و زمان را خودت تعیین کن. آزمون و پاسخ‌نامه را به صورت PDF یا Word دانلود کن.' },
    { icon: <FiMessageSquare />, title: 'مشاور آموزشی', desc: 'سؤال درسی‌ات را بپرس و برنامه‌ی مطالعه بگیر. مشاور کنار آزمون‌های توست.' },
  ];

  const steps = [
    { icon: <FiBookOpen />, num: '۱', title: 'منبع را انتخاب کن', desc: 'پایه و کتاب از سرفصل رسمی، یا جزوه‌ی خودت را وارد کن.' },
    { icon: <FiSettings />, num: '۲', title: 'آزمون را تنظیم کن', desc: 'نوع سؤال، سطح دشواری، تعداد و زمان را مشخص کن.' },
    { icon: <FiClock />, num: '۳', title: 'آزمون را حل کن', desc: 'سؤال‌ها بر اساس منبع ساخته می‌شوند. پاسخ‌هایت را ارسال کن.' },
    { icon: <FiBarChart2 />, num: '۴', title: 'نقاط ضعفت را ببین', desc: 'تحلیل به تفکیک مبحث نشان می‌دهد کجا قوی هستی و کجا باید بیشتر تمرین کنی.' },
  ];

  const plansByRole = {
    student: {
      title: '📚 پنل دانش‌آموز',
      subtitle: 'آزمون شخصی از جزوه · عضویت تا ۲۰ کلاس معلم · مشاور آموزشی',
      plans: [
        {
          name: 'رایگان', tag: 'شروع بدون هزینه', price: 0, featured: false,
          prices: { '1m': 0, '3m': 0, '9m': 0 },
          items: [
            { text: '۱ آزمون شخصی در ماه', limit: true },
            { text: '۵ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۱۲٬۰۰۰ کاراکتر', limit: true },
            { text: 'عضویت تا سقف ۲۰ کلاس معلم', limit: true },
            { text: '۵ پیام مشاور در ماه · ۵۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۲ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'آزمون‌های کلاسی معلم رایگان', free: true },
          ]
        },
        {
          name: 'پایه', tag: 'شروع مطالعه هدفمند', price: 118000, featured: false,
          prices: { '1m': 118000, '3m': 354000, '9m': 1062000 },
          items: [
            { text: '۵ آزمون شخصی در ماه', limit: true },
            { text: '۱۵ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۲۰٬۰۰۰ کاراکتر', limit: true },
            { text: 'عضویت تا سقف ۲۰ کلاس معلم', limit: true },
            { text: '۳۰ پیام مشاور در ماه · ۵۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۱۰ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'آزمون‌های کلاسی معلم رایگان', free: true },
          ]
        },
        {
          name: 'استاندارد', tag: 'انتخاب اکثر دانش‌آموزان', price: 371000, featured: true,
          prices: { '1m': 371000, '3m': 1113000, '9m': 3339000 },
          items: [
            { text: '۱۵ آزمون شخصی در ماه', limit: true },
            { text: '۲۰ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۴۰٬۰۰۰ کاراکتر', limit: true },
            { text: 'عضویت تا سقف ۲۰ کلاس معلم', limit: true },
            { text: '۸۰ پیام مشاور در ماه · ۱٬۰۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۳۰ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'آزمون‌های کلاسی معلم رایگان', free: true },
          ]
        },
        {
          name: 'حرفه‌ای', tag: 'رتبه‌برهای کنکور', price: 843000, featured: false,
          prices: { '1m': 843000, '3m': 2529000, '9m': 7587000 },
          items: [
            { text: '۳۰ آزمون شخصی در ماه', limit: true },
            { text: '۳۰ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۸۰٬۰۰۰ کاراکتر', limit: true },
            { text: 'عضویت تا سقف ۲۰ کلاس معلم', limit: true },
            { text: '۱۵۰ پیام مشاور در ماه · ۱٬۵۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۶۰ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'آزمون‌های کلاسی معلم رایگان', free: true },
          ]
        },
      ]
    },
    teacher: {
      title: '🎓 پنل معلم',
      subtitle: 'تشکیل کلاس · تولید آزمون از فایل · تصحیح رایگان دانش‌آموزان',
      plans: [
        {
          name: 'رایگان', tag: 'شروع بدون هزینه', price: 0, featured: false,
          prices: { '1m': 0, '3m': 0, '9m': 0 },
          items: [
            { text: '۱ آزمون در ماه', limit: true },
            { text: '۵ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۱۲٬۰۰۰ کاراکتر', limit: true },
            { text: '۱ کلاس تا ۱۰ دانش‌آموز', limit: true },
            { text: '۵ پیام مشاور در ماه · ۵۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۲ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'هر دانش‌آموز ۱ تلاش در هر آزمون کلاسی', limit: true },
          ]
        },
        {
          name: 'پایه', tag: 'ورود به تدریس هدفمند', price: 170000, featured: false,
          prices: { '1m': 170000, '3m': 510000, '9m': 1530000 },
          items: [
            { text: '۵ آزمون در ماه', limit: true },
            { text: '۱۵ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۲۰٬۰۰۰ کاراکتر', limit: true },
            { text: '۳ کلاس تا ۳۰ دانش‌آموز', limit: true },
            { text: '۴۰ پیام مشاور در ماه · ۵۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۴۰ دسته‌ی ۱۰ تایی در ماه', limit: true },
            { text: 'هر دانش‌آموز ۲ تلاش در هر آزمون کلاسی', limit: true },
          ]
        },
        {
          name: 'استاندارد', tag: 'انتخاب اکثر معلمان', price: 613000, featured: true,
          prices: { '1m': 613000, '3m': 1839000, '9m': 5517000 },
          items: [
            { text: '۱۵ آزمون در ماه', limit: true },
            { text: '۲۵ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۴۰٬۰۰۰ کاراکتر', limit: true },
            { text: '۵ کلاس تا ۴۰ دانش‌آموز', limit: true },
            { text: '۱۰۰ پیام مشاور در ماه · ۱٬۰۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۱۵۰ دسته‌ی ۱۰ تایی در ماه', limit: true },
            { text: 'هر دانش‌آموز ۳ تلاش در هر آزمون کلاسی', limit: true },
          ]
        },
        {
          name: 'حرفه‌ای', tag: 'معلمان پرمشغله و موسسات', price: 1592000, featured: false,
          prices: { '1m': 1592000, '3m': 4776000, '9m': 14328000 },
          items: [
            { text: '۳۰ آزمون در ماه', limit: true },
            { text: '۴۰ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۸۰٬۰۰۰ کاراکتر', limit: true },
            { text: '۱۰ کلاس تا ۸۰ دانش‌آموز', limit: true },
            { text: '۲۰۰ پیام مشاور در ماه · ۲٬۰۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۴۰۰ دسته‌ی ۱۰ تایی در ماه', limit: true },
            { text: 'هر دانش‌آموز ۵ تلاش در هر آزمون کلاسی', limit: true },
          ]
        },
      ]
    },
    university: {
      title: '🎓 پنل دانشجو',
      subtitle: 'آزمون شخصی از جزوه دانشگاهی · شبیه‌ساز پایان‌ترم',
      plans: [
        {
          name: 'رایگان', tag: 'شروع بدون هزینه', price: 0, featured: false,
          prices: { '1m': 0, '3m': 0, '9m': 0 },
          items: [
            { text: '۱ آزمون تخصصی در ماه', limit: true },
            { text: '۵ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۱۲٬۰۰۰ کاراکتر', limit: true },
            { text: '۵ پیام مشاور در ماه · ۵۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۲ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'بدون ساخت و عضویت کلاس', limit: true },
          ]
        },
        {
          name: 'پایه', tag: 'ورود به دانشگاه', price: 118000, featured: false,
          prices: { '1m': 118000, '3m': 354000, '9m': 1062000 },
          items: [
            { text: '۵ آزمون تخصصی در ماه', limit: true },
            { text: '۱۵ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۲۰٬۰۰۰ کاراکتر', limit: true },
            { text: '۳۰ پیام مشاور در ماه · ۵۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۱۰ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'بدون ساخت و عضویت کلاس', limit: true },
          ]
        },
        {
          name: 'استاندارد', tag: 'ارزان‌تر از فرم‌افزار حرفه‌ای', price: 371000, featured: true,
          prices: { '1m': 371000, '3m': 1113000, '9m': 3339000 },
          items: [
            { text: '۱۵ آزمون تخصصی در ماه', limit: true },
            { text: '۲۰ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۴۰٬۰۰۰ کاراکتر', limit: true },
            { text: '۸۰ پیام مشاور در ماه · ۱٬۰۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۳۰ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'بدون ساخت و عضویت کلاس', limit: true },
          ]
        },
        {
          name: 'حرفه‌ای', tag: 'شبیه‌ساز امتحان پایان‌ترم', price: 843000, featured: false,
          prices: { '1m': 843000, '3m': 2529000, '9m': 7587000 },
          items: [
            { text: '۳۰ آزمون تخصصی در ماه', limit: true },
            { text: '۳۰ سوال در هر آزمون', limit: true },
            { text: 'متن منبع تا ۸۰٬۰۰۰ کاراکتر', limit: true },
            { text: '۱۵۰ پیام مشاور در ماه · ۱٬۵۰۰ کاراکتر', limit: true },
            { text: 'تصحیح ۶۰ دسته‌ی ۱۰ تایی پاسخ باز در ماه', limit: true },
            { text: 'بدون ساخت و عضویت کلاس', limit: true },
          ]
        },
      ]
    },
  };

  const faqs = [
    { q: 'آزمونیک چیست؟', a: 'آزمونیک یک پلتفرم پیشرفته تولید آزمون است که از جزوه شما آزمون‌های استاندارد و شخصی‌سازی‌شده می‌سازد. تصحیح خودکار، تحلیل دقیق و مشاور آموزشی آنلاین از امکانات آن است.' },
    { q: 'آیا برای تمام مقاطع مناسب است؟', a: 'بله! از ابتدایی تا دانشگاهی. سطح دشواری، نوع سوالات و مباحث بر اساس مقطع تنظیم می‌شود.' },
    { q: 'آیا داده‌های من امن هستند؟', a: 'اطلاعات شخصی شما به دیگران نمایش داده نمی‌شود. جزئیات در صفحه حریم خصوصی آمده است.' },
    { q: 'آیا می‌توانم اشتراک را ارتقا دهم؟', a: 'بله، در هر زمان. سهمیه‌های جدید بلافاصله فعال و داده‌های قبلی حفظ می‌شوند.' },
    { q: 'آزمون‌های کلاسی معلم برای دانش‌آموز رایگان است؟', a: 'بله! آزمون‌هایی که معلم در کلاس برگزار می‌کند برای دانش‌آموزان کاملاً رایگان و بدون محدودیت است.' },
    { q: 'مشاور آموزشی چگونه کار می‌کند؟', a: 'مشاور آموزشی آنلاین است و بر اساس نقش شما شخصی‌سازی شده. به سوالات درسی پاسخ می‌دهد و روش‌های مطالعه پیشنهاد می‌کند.' },
  ];

  const guideCards = [
    { to: '/guide/student', icon: <FiBookOpen />, title: 'راهنمای دانش‌آموز', desc: 'ساخت آزمون شخصی از جزوه، ورود به کلاس با کد، آزمون کلاسی و مشاهده کارنامه.' },
    { to: '/guide/teacher', icon: <FiUsers />, title: 'راهنمای معلم', desc: 'ساخت کلاس، ساخت سؤال با هوش مصنوعی، تنظیم آزمون کلاسی و پایش پیشرفت دانش‌آموزان.' },
    { to: '/guide/university', icon: <FiAward />, title: 'راهنمای دانشجو و استاد', desc: 'آزمون از جزوه درسی، آزمون‌های کلاسی دانشگاه و مشاور آموزشی برای مرور مباحث.' },
  ];

  const leadRoles = [
    { id: 'student', label: 'دانش‌آموز' },
    { id: 'teacher', label: 'معلم' },
    { id: 'university', label: 'دانشجو' },
  ];

  const handleLeadSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLeadStatus({ type: null, text: '' });
    if (!leadForm.name.trim() || !leadForm.email.trim()) {
      setLeadStatus({ type: 'error', text: 'نام و ایمیل را وارد کنید.' });
      return;
    }
    const roleLabel = leadRoles.find(r => r.id === leadForm.role)?.label || '';
    setLeadLoading(true);
    try {
      const res = await api.post('/contact/submit', {
        name: leadForm.name.trim(),
        email: leadForm.email.trim(),
        subject: 'فرم راهنمایی - نقش: ' + roleLabel,
        message: 'نقش: ' + roleLabel + '\n' + (leadForm.message.trim() || '(بدون پیام تکمیلی)')
      });
      if (res.data?.success) {
        setLeadStatus({ type: 'success', text: 'درخواست شما ثبت شد. برای راهنمایی بیشتر با شما تماس گرفته می‌شود.' });
        setLeadForm({ name: '', email: '', role: 'student', message: '' });
      } else {
        setLeadStatus({ type: 'error', text: res.data?.message || 'ارسال انجام نشد.' });
      }
    } catch (error: any) {
      setLeadStatus({ type: 'error', text: error.response?.data?.message || 'خطا در ارتباط با سرور. لطفاً دوباره تلاش کنید.' });
    } finally {
      setLeadLoading(false);
    }
  };


  // ── Footer links data ──
  const footerLinks = {
    quickAccess: [
      { label: 'ورود', href: '/login', internal: true },
      { label: 'ثبت‌نام', href: '/register', internal: true },
      { label: 'امکانات', href: '#features', internal: false, scroll: featuresRef },
      { label: 'راهنما', href: '#guide', internal: false, scroll: guideRef },
      { label: 'تماس با ما', href: '#contact', internal: false, scroll: contactRef },
    ],
    products: [
      { label: 'ساخت آزمون', href: '/register', internal: true },
      { label: 'مشاور آموزشی', href: '/register', internal: true },
      { label: 'مدیریت کلاس', href: '/register', internal: true },
      { label: 'تحلیل عملکرد', href: '/register', internal: true },
      { label: 'کارنامه PDF', href: '/register', internal: true },
    ],
    pages: [
      { label: 'قوانین و مقررات', href: 'https://azmoonik.ir/terms', icon: <FiFile size={12} /> },
      { label: 'حریم خصوصی', href: 'https://azmoonik.ir/privacy', icon: <FiShield size={12} /> },
      { label: 'سوالات متداول', href: 'https://azmoonik.ir/faq', icon: <FiHelpCircle size={12} /> },
      { label: 'درباره ما', href: 'https://azmoonik.ir/about', icon: <FiGlobe size={12} /> },
      { label: 'وبلاگ', href: 'https://azmoonik.ir/blog', icon: <FiEdit3 size={12} /> },
      { label: 'تماس با ما', href: 'https://azmoonik.ir/contact', icon: <FiMail size={12} /> },
    ],
  };

  return (
    <div className="landing">
      {/* ========== HEADER ========== */}
      <header className="header">
        <div className="header-inner">
          <div className="logo" onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}>
            <img src={logoImg} alt="آزمونیک" className="logo-img" />
            <span>آزمونـیک</span>
          </div>
          <nav className="nav desktop">
            {navItems.map(n => (
              <div key={n.id} className={`nav-item ${activeSection === n.id ? 'active' : ''}`}
                onClick={() => n.id === 'home' ? window.scrollTo({ top: 0, behavior: 'smooth' }) : scrollTo(n.ref)}>
                <div className="nav-icon-wrap">{n.icon}</div>
                <span>{n.label}</span>
                {activeSection === n.id && <div className="nav-dot" />}
              </div>
            ))}
          </nav>
          <div className="auth-box">
            <Link to="/login" className="auth-btn login">ورود</Link>
            <Link to="/register" className="auth-btn register">ثبت‌نام رایگان</Link>
          </div>
          <button className="mobile-menu-btn" onClick={() => setMobileMenu(!mobileMenu)}>
            {mobileMenu ? <FiX size={24} /> : <FiMenu size={24} />}
          </button>
        </div>
        {mobileMenu && (
          <div className="mobile-menu">
            {navItems.map(n => (
              <div key={n.id} className={`mm-item ${activeSection === n.id ? 'active' : ''}`}
                onClick={() => n.id === 'home' ? (window.scrollTo({ top: 0, behavior: 'smooth' }), setMobileMenu(false)) : scrollTo(n.ref)}>
                {n.icon}<span>{n.label}</span>
              </div>
            ))}
            <div className="mm-auth">
              <Link to="/login" className="auth-btn login">ورود</Link>
              <Link to="/register" className="auth-btn register">ثبت‌نام رایگان</Link>
            </div>
          </div>
        )}
      </header>

      {/* ========== HERO ========== */}
      <section ref={homeRef} className="hero">
        <div className="hero-shapes">
          <div className="hs hs1" />
          <div className="hs hs2" />
          <div className="hs hs3" />
        </div>
        <div className="container hero-inner">
          <div className="hero-text">
            <h1>درس بخون، آزمون بده، <span className="gt">پیشرفتت رو ببین</span></h1>
            <p>آزمونیک برای دانش‌آموز، دانشجو و معلم: آزمون از سرفصل کتاب و جزوه‌ی خودت، تصحیح خودکار و تحلیل هر مبحث.</p>
            <div className="hero-btns">
              <Link to="/register" className="btn-hero-p"><FiPlayCircle /> شروع رایگان</Link>
              <a className="btn-hero-s" onClick={() => scrollTo(howRef)}><FiZap /> نحوه کار</a>
            </div>
          </div>
          <div className="hero-visual">
            <div className="hc hc1"><FiBarChart2 size={18} /><span>تحلیل نقاط ضعف</span><span className="hc-badge g">به تفکیک مبحث</span></div>
            <div className="hc hc2"><FiMessageSquare size={18} /><span>مشاور آموزشی</span><span className="hc-badge b">آنلاین</span></div>
            <div className="hc hc3"><FiBookOpen size={18} /><span>سرفصل رسمی کتاب</span><span className="hc-badge p">پایه ۱ تا ۱۲</span></div>
            <img
              src={heroImg}
              alt="داشبورد آزمونیک"
              className="hero-img"
              onError={(e) => { e.currentTarget.style.display = 'none'; }}
            />
          </div>
        </div>
        <div className="hero-wave"><svg viewBox="0 0 1440 320"><path fill="#fff" d="M0,96L48,112C96,128,192,160,288,160C384,160,480,128,576,122.7C672,117,768,139,864,154.7C960,171,1056,181,1152,165.3C1248,149,1344,107,1392,85.3L1440,64L1440,320L0,320Z" /></svg></div>
      </section>

      {/* ========== FEATURES ========== */}
      <section ref={featuresRef} className="features">
        <div className="container">
          <div className="sh"><h2>چرا <span className="gt">آزمونیک</span>؟</h2><p>یک آزمون، یک نقشه‌ی دقیق از آنچه بلدی و آنچه نیستی</p></div>
          <div className="bento">
            {features.map((f, i) => (
              <div key={i} className={`bc${f.featured ? ' bc-feat' : ''}`}>
                <div>
                  {f.tag && <span className="bc-tag">{f.tag}</span>}
                  <div className="bc-ico">{f.icon}</div>
                  <h3>{f.title}</h3>
                  <p>{f.desc}</p>
                </div>
                {f.chips && <div className="bc-chips">{f.chips.map((c) => <span key={c}>{c}</span>)}</div>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ========== HOW IT WORKS ========== */}
      <section ref={howRef} className="how">
        <div className="container">
          <div className="sh"><h2>از جزوه تا <span className="gt">تحلیل</span></h2><p>چهار مرحله تا دیدن نقاط ضعف خودت</p></div>
          <div className="tl">
            {steps.map((s, i) => (
              <div key={i} className="tl-step">
                <div className="tl-num">{s.num}</div>
                <div className="tl-card">
                  <div className="tl-ico">{s.icon}</div>
                  <h3>{s.title}</h3>
                  <p>{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ========== GUIDES ========== */}
      <section ref={guideRef} className="features" id="guide">
        <div className="container">
          <div className="sh"><h2>راهنمای <span className="gt">استفاده</span></h2><p>مسیر کار را بر اساس نقش خود انتخاب کنید</p></div>
          <div className="guide-grid">
            {guideCards.map((g) => (
              <Link key={g.to} to={g.to} className="fc" style={{ textDecoration: 'none', color: 'inherit' }}>
                <div className="fc-i">{g.icon}</div><h3>{g.title}</h3><p>{g.desc}</p>
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ========== FAQ ========== */}
      <section ref={faqRef} className="faq">
        <div className="container">
          <div className="sh"><h2>سوالات <span className="gt">متداول</span></h2><p>پاسخ سوالات رایج</p></div>
          <div className="fl">
            {faqs.map((f, i) => (
              <div key={i} className={`fi ${openFaq === i ? 'open' : ''}`}>
                <div className="fq" onClick={() => setOpenFaq(openFaq === i ? null : i)}><span>{f.q}</span><FiChevronDown className="fa" /></div>
                {openFaq === i && <div className="fa2">{f.a}</div>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ========== CONTACT ========== */}
      <section ref={contactRef} className="contact">
        <div className="container">
          <div className="sh"><h2>در <span className="gt">تماس</span> باشید</h2><p>سوال یا پیشنهادی دارید؟</p></div>
          <form className="cf" onSubmit={handleLeadSubmit}>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', justifyContent: 'center' }} role="radiogroup" aria-label="نقش شما">
              {leadRoles.map(r => (
                <label key={r.id} style={{ padding: '8px 14px', borderRadius: 999, border: '1px solid #c4b5fd', cursor: 'pointer', background: leadForm.role === r.id ? '#7c3aed' : '#fff', color: leadForm.role === r.id ? '#fff' : '#4c1d95' }}>
                  <input type="radio" name="lead-role" value={r.id} checked={leadForm.role === r.id} onChange={() => setLeadForm(prev => ({ ...prev, role: r.id }))} disabled={leadLoading} style={{ display: 'none' }} />
                  {r.label}
                </label>
              ))}
            </div>
            <input type="text" placeholder="نام و نام خانوادگی" value={leadForm.name} onChange={e => setLeadForm(prev => ({ ...prev, name: e.target.value }))} disabled={leadLoading} />
            <input type="email" placeholder="آدرس ایمیل" value={leadForm.email} onChange={e => setLeadForm(prev => ({ ...prev, email: e.target.value }))} disabled={leadLoading} />
            <textarea placeholder="سؤال یا توضیح کوتاه (اختیاری)" rows={4} value={leadForm.message} onChange={e => setLeadForm(prev => ({ ...prev, message: e.target.value }))} disabled={leadLoading}></textarea>
            {leadStatus.type && <div className={`contact-status ${leadStatus.type}`}>{leadStatus.text}</div>}
            <button type="submit" className="btn-sub" disabled={leadLoading}><FiSend /> {leadLoading ? 'در حال ارسال...' : 'درخواست راهنمایی'}</button>
          </form>
        </div>
      </section>

      {/* ========== FOOTER ========== */}
      <footer className="footer">
        <div className="container">
          <div className="footer-top">
            {/* Brand Column */}
            <div className="footer-brand">
              <div className="footer-logo">
                <img src={logoImg} alt="آزمونیک" />
                <span>آزمونـیک</span>
              </div>
              <p className="footer-desc">
                پلتفرم هوشمند تولید آزمون و تحلیل عملکرد تحصیلی. از جزوه خود آزمون استاندارد بسازید، پاسخ‌ها را خودکار تصحیح کنید و پیشرفت را دنبال کنید.
              </p>
              <div className="footer-social">
                <a href="https://instagram.com/azmoonik_ir" target="_blank" className="social-btn">
                  <FiInstagram size={18} />
                </a>
              </div>
              <div
                className="footer-enamad"
                dangerouslySetInnerHTML={{
                  __html: "<a referrerpolicy='origin' target='_blank' href='https://trustseal.enamad.ir/?id=768395&Code=QpiVDJwZsaV1HFSvg77DEbyDomWuPrqv'><img referrerpolicy='origin' src='https://trustseal.enamad.ir/logo.aspx?id=768395&Code=QpiVDJwZsaV1HFSvg77DEbyDomWuPrqv' alt='' style='cursor:pointer' code='QpiVDJwZsaV1HFSvg77DEbyDomWuPrqv'></a>"
                }}
              />
            </div>

            {/* Links Columns */}
            <div className="footer-links-col">
              <h5>دسترسی سریع</h5>
              <ul>
                {footerLinks.quickAccess.map((l, i) => (
                  <li key={i}>
                    {l.internal ? (
                      <Link to={l.href}>{l.label}</Link>
                    ) : (
                      <a onClick={() => l.scroll && scrollTo(l.scroll as React.RefObject<HTMLDivElement>)}>{l.label}</a>
                    )}
                  </li>
                ))}
              </ul>
            </div>

            <div className="footer-links-col">
              <h5>محصولات</h5>
              <ul>
                {footerLinks.products.map((l, i) => (
                  <li key={i}><Link to={l.href}>{l.label}</Link></li>
                ))}
              </ul>
            </div>

            <div className="footer-links-col">
              <h5>صفحات</h5>
              <ul>
                {footerLinks.pages.map((l, i) => (
                  <li key={i}>
                    <a href={l.href} target="_blank">
                      <span className="page-icon">{l.icon}</span>
                      {l.label}
                      <FiExternalLink size={10} className="ext-icon" />
                    </a>
                  </li>
                ))}
              </ul>
            </div>

            <div className="footer-links-col">
              <h5>ارتباط با ما</h5>
              <ul className="contact-list">
                <li>
                  <FiMail size={14} className="contact-icon" />
                  <a href="mailto:almally927@gmail.com">almally927@gmail.com</a>
                </li>
                <li>
                  <FiMapPin size={14} className="contact-icon" />
                  <span>یزد، پارک علم و فناوری یزد</span>
                </li>
                <li>
                  <FiInstagram size={14} className="contact-icon" />
                  <a href="https://instagram.com/azmoonik_ir" target="_blank">@azmoonik_ir</a>
                </li>
              </ul>
            </div>
          </div>

          {/* Bottom Bar */}
          <div className="footer-bottom">
            <div className="footer-bottom-line" />
            <div className="footer-bottom-content">
              <p>© ۱۴۰۵ آزمونیک</p>
              <div className="footer-bottom-links">
                <a href="https://azmoonik.ir/terms" target="_blank">قوانین</a>
                <span>·</span>
                <a href="https://azmoonik.ir/privacy" target="_blank">حریم خصوصی</a>
                <span>·</span>
                <a href="https://azmoonik.ir/about" target="_blank">درباره ما</a>
              </div>
            </div>
          </div>
        </div>
      </footer>

      {/* ========== MOBILE BOTTOM NAV ========== */}
      <div className="bnav">
        {navItems.slice(0, 4).map(n => (
          <div key={n.id} className={`bni ${activeSection === n.id ? 'active' : ''}`}
            onClick={() => n.id === 'home' ? window.scrollTo({ top: 0, behavior: 'smooth' }) : scrollTo(n.ref)}>
            {n.icon}<span>{n.label}</span>
          </div>
        ))}
      </div>

      {/* ========== STYLES ========== */}
      <style>{`
        *{margin:0;padding:0;box-sizing:border-box}
        .landing{direction:rtl;font-family:'Vazirmatn','IRANSans',sans-serif;overflow-x:hidden;background:#fff}
        .container{max-width:1200px;margin:0 auto;padding:0 1.5rem}
        .gt{background:linear-gradient(135deg,#1e3a8a,#6a1be9);-webkit-background-clip:text;background-clip:text;color:transparent}
        .sh{text-align:center;margin-bottom:2.5rem}
        .sh h2{font-size:2.2rem;font-weight:800;color:#0f172a;margin-bottom:.4rem}
        .sh p{color:#64748b;font-size:1rem}

        /* HEADER */
        .header{position:fixed;top:0;left:0;right:0;background:rgba(255,255,255,.95);backdrop-filter:blur(20px);z-index:1000;padding:.5rem 0;border-bottom:1px solid rgba(0,0,0,.06);transition:all .3s}
        .header-inner{max-width:1200px;margin:0 auto;padding:0 1.5rem;display:flex;justify-content:space-between;align-items:center}
        .logo{display:flex;align-items:center;gap:8px;cursor:pointer}
        .logo .logo-img{height:40px;width:auto}
        .logo span{font-size:1.4rem;font-weight:800;background:linear-gradient(90deg,#1e3a8a,#6a1be9);-webkit-background-clip:text;background-clip:text;color:transparent}
        .nav{display:flex;gap:.2rem;align-items:center}
        .nav-item{display:flex;flex-direction:column;align-items:center;padding:.35rem .65rem;border-radius:10px;cursor:pointer;transition:all .3s;color:#94a3b8;position:relative;min-width:52px}
        .nav-item:hover{background:rgba(30,58,138,.06);color:#1e3a8a}
        .nav-item.active{color:#1e3a8a}
        .nav-icon-wrap{display:flex;align-items:center;justify-content:center;width:30px;height:30px;margin-bottom:2px;border-radius:8px;transition:all .3s}
        .nav-item.active .nav-icon-wrap{background:rgba(30,58,138,.1)}
        .nav-item span{font-size:.6rem;font-weight:500}
        .nav-dot{position:absolute;bottom:-2px;left:50%;transform:translateX(-50%);width:18px;height:3px;background:linear-gradient(90deg,#1e3a8a,#6a1be9);border-radius:3px}
        .auth-box{display:flex;gap:.4rem;align-items:center}
        .auth-btn{padding:.4rem 1rem;font-size:.82rem;font-weight:600;border-radius:40px;display:inline-flex;align-items:center;gap:5px;cursor:pointer;text-decoration:none;transition:all .3s;border:none;font-family:inherit}
        .login{background:transparent;color:#475569}
        .login:hover{color:#1e3a8a}
        .register{background:linear-gradient(135deg,#1e3a8a,#6a1be9);color:#fff;box-shadow:0 2px 10px rgba(30,58,138,.25)}
        .register:hover{transform:translateY(-2px);box-shadow:0 6px 20px rgba(30,58,138,.35)}
        .mobile-menu-btn{display:none;background:none;border:none;color:#0f172a;cursor:pointer}
        .mobile-menu{display:none;padding:1rem;border-top:1px solid #f1f5f9}
        .mm-item{display:flex;align-items:center;gap:.75rem;padding:.75rem 1rem;border-radius:10px;cursor:pointer;color:#475569;font-weight:500;transition:all .2s}
        .mm-item:hover,.mm-item.active{background:rgba(30,58,138,.06);color:#1e3a8a}
        .mm-auth{display:flex;gap:.5rem;margin-top:.75rem;padding-top:.75rem;border-top:1px solid #f1f5f9}
        .desktop{display:flex}
        @media(max-width:768px){.desktop{display:none!important}.mobile-menu-btn{display:block}.auth-box{display:none}.mobile-menu{display:block}.header-inner{flex-wrap:wrap}}

        /* HERO */
        .hero{padding:110px 0 70px;background:linear-gradient(135deg,#eef2ff,#e0e7ff,#eef2ff);position:relative;overflow:hidden}
        .hero-shapes{position:absolute;inset:0;pointer-events:none;overflow:hidden}
        .hs{position:absolute;border-radius:50%;opacity:.08}
        .hs1{width:400px;height:400px;background:#1e3a8a;top:-120px;right:-100px;animation:float 8s ease-in-out infinite}
        .hs2{width:300px;height:300px;background:#6a1be9;bottom:-80px;left:-80px;animation:float 10s ease-in-out infinite reverse}
        .hs3{width:180px;height:180px;background:#3b82f6;top:40%;left:50%;animation:float 6s ease-in-out infinite}
        @keyframes float{0%,100%{transform:translateY(0)}50%{transform:translateY(-25px)}}
        .hero-inner{display:flex;align-items:center;gap:3rem;position:relative;z-index:1}
        .hero-text{flex:1}
        .hero-text h1{font-size:2.8rem;font-weight:900;line-height:1.15;margin-bottom:1rem;color:#0f172a}
        .hero-text p{font-size:1.05rem;color:#475569;line-height:1.8;margin-bottom:1.5rem;max-width:520px}
        .hero-btns{display:flex;gap:1rem;flex-wrap:wrap}
        .btn-hero-p{display:inline-flex;align-items:center;gap:.5rem;padding:.85rem 2rem;border-radius:3rem;background:linear-gradient(135deg,#1e3a8a,#6a1be9);color:#fff;font-weight:700;font-size:1rem;text-decoration:none;transition:all .3s;box-shadow:0 4px 15px rgba(30,58,138,.3)}
        .btn-hero-p:hover{transform:translateY(-3px);box-shadow:0 10px 30px rgba(30,58,138,.4)}
        .btn-hero-s{display:inline-flex;align-items:center;gap:.5rem;padding:.85rem 2rem;border-radius:3rem;background:#fff;color:#1e3a8a;font-weight:700;font-size:1rem;text-decoration:none;border:2px solid #1e3a8a;cursor:pointer;transition:all .3s}
        .btn-hero-s:hover{background:#1e3a8a;color:#fff}
        .hero-visual{flex:1;position:relative;display:flex;justify-content:center}
        .hero-img{max-width:100%;border-radius:20px;box-shadow:0 25px 60px rgba(0,0,0,.1);position:relative;z-index:1}
        .hc{position:absolute;background:#fff;padding:.5rem .9rem;border-radius:12px;box-shadow:0 8px 30px rgba(0,0,0,.1);display:flex;align-items:center;gap:.4rem;font-size:.75rem;font-weight:600;z-index:2;animation:cardFloat 3s ease-in-out infinite}
        .hc1{top:15%;right:5%;animation-delay:0s}
        .hc2{bottom:30%;left:5%;animation-delay:1s}
        .hc3{bottom:10%;right:15%;animation-delay:2s}
        @keyframes cardFloat{0%,100%{transform:translateY(0)}50%{transform:translateY(-8px)}}
        .hc-badge{padding:2px 7px;border-radius:20px;font-size:.65rem}
        .hc-badge.g{background:#d1fae5;color:#065f46}
        .hc-badge.b{background:#dbeafe;color:#1e40af}
        .hc-badge.p{background:#ede9fe;color:#5b21b6}
        .hero-wave{position:absolute;bottom:-2px;left:0;right:0;width:100%;line-height:0}
        .hero-wave svg{width:100%;height:auto;display:block}
        @media(max-width:992px){.hero-inner{flex-direction:column;text-align:center}.hero-text p{max-width:100%;margin:0 auto 1.5rem}.hero-btns{justify-content:center}.hero-text h1{font-size:2.3rem}}
        @media(max-width:768px){.hero{padding:100px 0 60px}.hero-text h1{font-size:2rem}.btn-hero-p,.btn-hero-s{width:100%;justify-content:center}.hc{display:none}}

        /* FEATURES */
        .features{padding:4rem 0;background:#fff}
        .fg{display:grid;grid-template-columns:repeat(4,1fr);gap:1.25rem}
        .fc{padding:1.5rem;border-radius:16px;border:1px solid #e2e8f0;text-align:center;transition:all .4s;background:#fff}
        .fc:hover{transform:translateY(-5px);box-shadow:0 12px 35px rgba(0,0,0,.06);border-color:#1e3a8a33}
        .fc-i{width:52px;height:52px;border-radius:14px;background:linear-gradient(135deg,#eef2ff,#c7d2fe);display:flex;align-items:center;justify-content:center;margin:0 auto .8rem;color:#1e3a8a;font-size:1.3rem}
        .fc h3{font-size:.92rem;font-weight:700;color:#0f172a;margin-bottom:.4rem}
        .fc p{font-size:.8rem;color:#64748b;line-height:1.6}
        @media(max-width:992px){.fg{grid-template-columns:repeat(2,1fr)}}
        @media(max-width:768px){.fg{grid-template-columns:1fr}.sh h2{font-size:1.8rem}}

        /* HOW */
        .how{padding:4rem 0;background:#f8fafc}
        .sg{display:grid;grid-template-columns:repeat(4,1fr);gap:1.5rem}
        .sc{text-align:center;padding:2rem 1.5rem;background:#fff;border-radius:16px;border:1px solid #e2e8f0;position:relative;transition:all .3s}
        .sc:hover{transform:translateY(-4px);box-shadow:0 10px 30px rgba(0,0,0,.06)}
        .sn{position:absolute;top:-14px;left:50%;transform:translateX(-50%);width:30px;height:30px;background:linear-gradient(135deg,#1e3a8a,#6a1be9);color:#fff;border-radius:50%;display:flex;align-items:center;justify-content:center;font-weight:700;font-size:.85rem}
        .sc-i{font-size:1.8rem;color:#1e3a8a;margin:.8rem 0 .5rem}
        .sc h3{font-size:.92rem;font-weight:700;color:#0f172a;margin-bottom:.3rem}
        .sc p{font-size:.8rem;color:#64748b;line-height:1.6}
        @media(max-width:992px){.sg{grid-template-columns:repeat(2,1fr)}}
        @media(max-width:768px){.sg{grid-template-columns:1fr}}

        /* PRICING */
        .pricing{padding:4rem 0;background:#fff}
        .role-tabs{display:flex;justify-content:center;gap:.5rem;margin-bottom:.75rem}
        .rt{padding:.6rem 1.5rem;border-radius:12px;border:2px solid #e2e8f0;background:#fff;font-size:.92rem;font-weight:600;cursor:pointer;transition:all .3s;font-family:inherit}
        .rt.active{background:linear-gradient(135deg,#1e3a8a,#6a1be9);color:#fff;border-color:transparent;box-shadow:0 4px 15px rgba(30,58,138,.3)}
        .rt-sub{text-align:center;color:#64748b;font-size:.85rem;margin-bottom:2rem}
        .pg{display:grid;grid-template-columns:repeat(4,1fr);gap:1rem}
        .pc{background:#fff;padding:1.5rem 1.25rem;border-radius:16px;border:2px solid #e2e8f0;text-align:center;transition:all .4s;position:relative}
        .pc:hover{transform:translateY(-4px);box-shadow:0 12px 35px rgba(0,0,0,.06)}
        .pc.featured{border-color:#1e3a8a;background:#eef2ff;box-shadow:0 8px 30px rgba(30,58,138,.1)}
        .pc.free{border-color:#818cf8;background:#f5f3ff}
        .ft{position:absolute;top:-12px;left:50%;transform:translateX(-50%);background:linear-gradient(135deg,#1e3a8a,#6a1be9);color:#fff;padding:4px 14px;border-radius:20px;font-size:.7rem;font-weight:700;white-space:nowrap}
        .pc h3{font-size:1.15rem;font-weight:800;color:#1e3a8a}
        .pt{font-size:.75rem;color:#94a3b8;margin-bottom:.75rem}
        .pp{margin-bottom:.4rem}
        .pa{font-size:1.8rem;font-weight:800;color:#0f172a;display:block}
        .pa.free-price{background:linear-gradient(135deg,#1e3a8a,#6a1be9);-webkit-background-clip:text;background-clip:text;color:transparent}
        .pu{font-size:.75rem;color:#94a3b8}
        .ps{display:flex;justify-content:center;gap:1rem;font-size:.7rem;color:#64748b;margin-bottom:1rem}
        .ps b{color:#1e3a8a}
        .pi{list-style:none;padding:0;margin-bottom:1rem;text-align:right;border-top:1px dashed #e2e8f0;padding-top:.75rem}
        .pi li{display:flex;align-items:center;gap:6px;padding:.3rem 0;font-size:.78rem;color:#334155}
        .pi li svg{color:#1e3a8a;flex-shrink:0}
        .pi li.free-item{color:#6a1be9;font-weight:600}
        .pi li.free-item svg{color:#6a1be9}
        .pcta{display:block;width:100%;padding:.6rem;border-radius:2rem;font-weight:600;font-size:.82rem;text-decoration:none;text-align:center;transition:all .3s;font-family:inherit}
        .pcta.primary{background:linear-gradient(135deg,#1e3a8a,#6a1be9);color:#fff;border:none}
        .pcta.primary:hover{box-shadow:0 6px 20px rgba(30,58,138,.3);transform:translateY(-2px)}
        .pcta.outline{background:transparent;border:2px solid #1e3a8a;color:#1e3a8a}
        .pcta.outline:hover{background:#1e3a8a;color:#fff}
        .pcta.free-btn{background:linear-gradient(135deg,#1e3a8a,#6a1be9);color:#fff;border:none}
        .pcta.free-btn:hover{box-shadow:0 6px 20px rgba(30,58,138,.3);transform:translateY(-2px)}
        .pn{display:flex;align-items:center;justify-content:center;gap:.5rem;margin-top:2rem;color:#64748b;font-size:.78rem}
        .pn svg{color:#1e3a8a;flex-shrink:0}
        @media(max-width:1200px){.pg{grid-template-columns:repeat(2,1fr)}}
        @media(max-width:768px){.pg{grid-template-columns:1fr}.role-tabs{flex-wrap:wrap}.rt{padding:.5rem 1rem;font-size:.82rem}}

        /* FAQ */
        .faq{padding:4rem 0;background:#f8fafc}
        .fl{max-width:800px;margin:0 auto}
        .fi{border:1px solid #e2e8f0;border-radius:14px;margin-bottom:.75rem;overflow:hidden;transition:all .3s;background:#fff}
        .fi.open{border-color:#1e3a8a;box-shadow:0 2px 12px rgba(30,58,138,.08)}
        .fq{display:flex;justify-content:space-between;align-items:center;padding:1rem 1.5rem;cursor:pointer;font-weight:600;color:#1f2937;font-size:.9rem}
        .fq:hover{color:#1e3a8a}
        .fa{transition:transform .3s;flex-shrink:0;margin-right:1rem}
        .fi.open .fa{transform:rotate(180deg)}
        .fa2{padding:0 1.5rem 1rem;color:#64748b;font-size:.85rem;line-height:1.7}

        /* CONTACT */
        .contact{padding:4rem 0;background:#fff}.contact-status{border-radius:14px;padding:.85rem 1rem;font-size:.86rem;font-weight:800;line-height:1.8}.contact-status.success{background:#dcfce7;color:#166534;border:1px solid #bbf7d0}.contact-status.error{background:#fee2e2;color:#991b1b;border:1px solid #fecaca}.btn-sub:disabled{opacity:.65;cursor:not-allowed}
        .cf{max-width:600px;margin:0 auto;display:flex;flex-direction:column;gap:1rem}
        .cf input,.cf textarea{padding:.75rem 1rem;border:2px solid #e2e8f0;border-radius:12px;font-size:1rem;font-family:inherit;transition:all .3s}
        .cf input:focus,.cf textarea:focus{outline:none;border-color:#1e3a8a;box-shadow:0 0 0 3px rgba(30,58,138,.1)}
        .cf textarea{resize:vertical}
        .btn-sub{padding:.85rem;border-radius:12px;background:linear-gradient(135deg,#1e3a8a,#6a1be9);color:#fff;border:none;font-size:1rem;font-weight:600;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:.5rem;transition:all .3s;font-family:inherit}
        .btn-sub:hover{transform:translateY(-2px);box-shadow:0 8px 25px rgba(30,58,138,.3)}

        /* ===== R5: bento امکانات و تایم‌لاین نحوه کار ===== */
        .bento{display:grid;grid-template-columns:repeat(3,1fr);gap:1.25rem}
        .bc{position:relative;padding:1.6rem;border-radius:18px;background:#fff;border:1px solid #e2e8f0;transition:all .35s;overflow:hidden;display:flex;flex-direction:column;justify-content:space-between}
        .bc:hover{transform:translateY(-4px);box-shadow:0 16px 40px rgba(30,58,138,.1);border-color:#c7d2fe}
        .bc-ico{width:54px;height:54px;border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:1.4rem;color:#fff;background:linear-gradient(135deg,#1e3a8a,#6a1be9);box-shadow:0 8px 20px rgba(106,27,233,.25);margin-bottom:1rem}
        .bc h3{font-size:1rem;font-weight:800;color:#0f172a;margin-bottom:.45rem;line-height:1.5}
        .bc p{font-size:.86rem;color:#475569;line-height:1.8}
        .bc-tag{display:inline-block;font-size:.72rem;font-weight:700;padding:.2rem .65rem;border-radius:999px;background:#eef2ff;color:#4338ca;margin-bottom:.8rem}
        .bc-feat{grid-column:span 2;grid-row:span 2;background:linear-gradient(135deg,#1e3a8a 0%,#4c1d95 60%,#6a1be9 100%);color:#fff;border:0;min-height:280px;padding:2rem}
        .bc-feat h3{color:#fff;font-size:1.5rem}
        .bc-feat p{color:rgba(255,255,255,.9);font-size:.95rem;max-width:560px}
        .bc-feat .bc-ico{background:rgba(255,255,255,.18);box-shadow:none}
        .bc-feat .bc-tag{background:rgba(255,255,255,.2);color:#fff}
        .bc-feat::after{content:"";position:absolute;width:300px;height:300px;border-radius:50%;background:rgba(255,255,255,.07);left:-90px;bottom:-150px;pointer-events:none}
        .bc-chips{display:flex;gap:.5rem;flex-wrap:wrap;margin-top:1.4rem;position:relative;z-index:1}
        .bc-chips span{font-size:.78rem;padding:.35rem .75rem;border-radius:999px;background:rgba(255,255,255,.16);color:#fff;border:1px solid rgba(255,255,255,.22)}
        @media(max-width:992px){.bento{grid-template-columns:repeat(2,1fr)}.bc-feat{grid-column:span 2;grid-row:auto}.bc:last-child{grid-column:span 2}}
        @media(max-width:600px){.bento{grid-template-columns:1fr}.bc-feat{grid-column:span 1;min-height:0}.bc:last-child{grid-column:span 1}}

        .tl{display:grid;grid-template-columns:repeat(4,1fr);gap:1.25rem;position:relative}
        .tl::before{content:"";position:absolute;top:34px;right:12%;left:12%;height:3px;background:linear-gradient(90deg,#c7d2fe,#6a1be9,#c7d2fe);border-radius:3px;z-index:0}
        .tl-step{position:relative;z-index:1;text-align:center}
        .tl-num{width:68px;height:68px;margin:0 auto .9rem;border-radius:50%;background:#fff;border:3px solid #6a1be9;color:#4c1d95;font-weight:900;font-size:1.3rem;display:flex;align-items:center;justify-content:center;box-shadow:0 8px 22px rgba(106,27,233,.2)}
        .tl-card{background:#fff;border:1px solid #e2e8f0;border-radius:18px;padding:1.6rem 1.1rem 1.4rem;transition:all .35s;text-align:center;box-shadow:0 4px 18px rgba(15,23,42,.04)}
        .tl-card:hover{transform:translateY(-4px);box-shadow:0 14px 34px rgba(30,58,138,.1)}
        .tl-ico{width:56px;height:56px;margin:0 auto .9rem;border-radius:16px;display:flex;align-items:center;justify-content:center;font-size:1.4rem;color:#fff;background:linear-gradient(135deg,#1e3a8a,#6a1be9);box-shadow:0 8px 20px rgba(106,27,233,.25)}
        .tl-card h3{font-size:.98rem;font-weight:800;color:#0f172a;margin-bottom:.4rem}
        .tl-card p{font-size:.84rem;color:#475569;line-height:1.75}
        @media(max-width:992px){.tl{grid-template-columns:repeat(2,1fr)}.tl::before{display:none}}
        @media(max-width:600px){.tl{grid-template-columns:1fr}}

        /* ===== R6: راهنما وسط‌چین و ریسپانسیو ===== */
        .guide-grid{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:1.25rem;max-width:1040px;margin:0 auto;justify-content:center}
        .guide-grid .fc{height:100%}
        @media(max-width:992px){.guide-grid{grid-template-columns:repeat(2,minmax(0,1fr))}.guide-grid>a:last-child{grid-column:span 2;max-width:calc(50% - .625rem);margin:0 auto;width:100%}}
        @media(max-width:600px){.guide-grid{grid-template-columns:1fr}.guide-grid>a:last-child{grid-column:auto;max-width:none}}
        @media(max-width:600px){.features,.how{padding:3rem 0}.sh{margin-bottom:1.8rem}.sh h2{font-size:1.6rem}.sh p{font-size:.92rem}.container{padding-left:1rem;padding-right:1rem}}
        @media(max-width:380px){.hero-text h1{font-size:1.7rem}.hero-text p{font-size:.95rem}}

        /* ========== FOOTER ========== */
        .footer{background:#0f172a;color:#e2e8f0;padding:3.5rem 0 0}
        .footer-top{display:grid;grid-template-columns:2fr 1fr 1fr 1.2fr 1.3fr;gap:2.5rem;padding-bottom:2.5rem}
        
        /* Brand */
        .footer-brand{display:flex;flex-direction:column;gap:.75rem}
        .footer-logo{display:flex;align-items:center;gap:10px}
        .footer-logo img{height:36px;width:auto;filter:brightness(0) invert(1)}
        .footer-logo span{font-size:1.3rem;font-weight:800;color:#fff}
        .footer-desc{color:#94a3b8;font-size:.82rem;line-height:1.85;max-width:320px}
        .footer-social{display:flex;gap:.5rem}
        .social-btn{display:flex;align-items:center;justify-content:center;width:40px;height:40px;background:rgba(255,255,255,.06);border-radius:12px;color:#94a3b8;transition:all .3s;text-decoration:none;border:1px solid rgba(255,255,255,.08)}
        .social-btn:hover{background:linear-gradient(135deg,#e1306c,#fd1d1d);color:#fff;border-color:transparent;transform:translateY(-3px);box-shadow:0 6px 20px rgba(225,48,108,.3)}
        .footer-enamad{margin-top:.5rem}
        .footer-enamad img{height:80px;width:auto;border-radius:8px;opacity:.85;transition:opacity .3s}
        .footer-enamad img:hover{opacity:1}

        /* Links columns */
        .footer-links-col{display:flex;flex-direction:column;gap:.5rem}
        .footer-links-col h5{font-size:.9rem;color:#fff;margin-bottom:.25rem;font-weight:700;position:relative;padding-bottom:.5rem}
        .footer-links-col h5::after{content:'';position:absolute;bottom:0;right:0;width:24px;height:2px;background:linear-gradient(90deg,#1e3a8a,#6a1be9);border-radius:2px}
        .footer-links-col ul{list-style:none;padding:0;margin:0;display:flex;flex-direction:column;gap:.35rem}
        .footer-links-col ul li{display:flex;align-items:center}
        .footer-links-col ul li a,.footer-links-col ul li span{color:#94a3b8;text-decoration:none;font-size:.82rem;transition:all .3s;cursor:pointer;display:flex;align-items:center;gap:6px}
        .footer-links-col ul li a:hover,.footer-links-col ul li span:hover{color:#a5b4fc;transform:translateX(-3px)}
        
        /* Page links with icons */
        .page-icon{display:flex;align-items:center;color:#6366f1;opacity:.6;transition:all .3s}
        .footer-links-col ul li a:hover .page-icon{opacity:1}
        .ext-icon{opacity:0;transition:all .3s;margin-right:auto;color:#6366f1}
        .footer-links-col ul li a:hover .ext-icon{opacity:.7}
        
        /* Contact list */
        .contact-list li{display:flex;align-items:center;gap:.5rem;color:#94a3b8;font-size:.82rem}
        .contact-icon{color:#818cf8;flex-shrink:0}
        .contact-list li a{color:#94a3b8;text-decoration:none;display:inline}
        .contact-list li a:hover{color:#a5b4fc}

        /* Bottom bar */
        .footer-bottom{padding-bottom:1.5rem}
        .footer-bottom-line{height:1px;background:linear-gradient(90deg,transparent,rgba(255,255,255,.1),transparent);margin-bottom:1.25rem}
        .footer-bottom-content{display:flex;justify-content:space-between;align-items:center}
        .footer-bottom-content p{color:#64748b;font-size:.78rem}
        .footer-bottom-links{display:flex;align-items:center;gap:.5rem}
        .footer-bottom-links a{color:#64748b;text-decoration:none;font-size:.78rem;transition:color .3s}
        .footer-bottom-links a:hover{color:#a5b4fc}
        .footer-bottom-links span{color:#334155;font-size:.6rem}

        @media(max-width:992px){
          .footer-top{grid-template-columns:1fr 1fr}
          .footer-brand{grid-column:1/-1}
        }
        @media(max-width:768px){
          .footer-top{grid-template-columns:1fr;text-align:center}
          .footer-desc{max-width:100%;margin:0 auto}
          .footer-logo{justify-content:center}
          .footer-social{justify-content:center}
          .footer-enamad{display:flex;justify-content:center}
          .footer-links-col ul li{justify-content:center}
          .footer-links-col h5::after{right:50%;transform:translateX(50%)}
          .contact-list li{justify-content:center}
          .footer-bottom-content{flex-direction:column;gap:.5rem}
        }

        /* BOTTOM NAV */
        .bnav{position:fixed;bottom:0;left:0;right:0;background:rgba(255,255,255,.97);backdrop-filter:blur(20px);border-top:1px solid rgba(0,0,0,.06);padding:6px 10px;z-index:1000;display:none;border-radius:18px 18px 0 0;box-shadow:0 -4px 20px rgba(0,0,0,.05)}
        @media(max-width:768px){.bnav{display:flex;justify-content:space-around}body{padding-bottom:60px}}
        .bni{display:flex;flex-direction:column;align-items:center;padding:4px 6px;border-radius:10px;cursor:pointer;color:#94a3b8;font-size:.6rem;gap:2px;transition:all .3s}
        .bni.active{color:#1e3a8a;font-weight:600}
      `}</style>
    </div>
  );
};

// FiHelpCircle doesn't exist in react-icons/fi, custom SVG
const FiHelpCircle = ({ size = 18 }: { size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
    <circle cx="12" cy="12" r="10" /><path d="M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3" /><line x1="12" y1="17" x2="12.01" y2="17" />
  </svg>
);

export default Landing;
