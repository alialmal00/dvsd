import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FiAlertCircle, FiArchive, FiArrowLeft, FiBarChart2, FiBookOpen, FiCheck, FiCheckCircle,
  FiChevronLeft, FiChevronRight, FiClock, FiCpu, FiEdit3, FiExternalLink, FiEye,
  FiFileText, FiGlobe, FiImage, FiLink, FiLoader, FiPlus, FiRefreshCw,
  FiRotateCcw, FiSave, FiSearch, FiSend, FiShield, FiTrash2, FiX, FiZap,
} from 'react-icons/fi';
import api from '../../services/api';
import { contentService, ContentPost, ContentRedirect, ContentStatus, SeoAnalysis } from '../../services/contentService';
import '../../styles/admin-content.css';

type View = 'overview' | 'posts' | 'editor' | 'redirects';
type Tone = 'success' | 'error' | 'info';
type EditorDraft = Omit<Partial<ContentPost>, 'status' | 'schema_type'> & {
  status: ContentStatus;
  schema_type: 'Article' | 'BlogPosting';
  title: string;
  slug: string;
  excerpt: string;
  content_markdown: string;
  category: string;
  tags: string[];
  seo_title: string;
  meta_description: string;
  focus_keyword: string;
  canonical_url: string;
  og_title: string;
  og_description: string;
  og_image_url: string;
  og_image_alt: string;
  robots_index: boolean;
  robots_follow: boolean;
  suggested_internal_links: string[];
  ai_fact_check_notes: string[];
  ai_generated: boolean;
};

const blankDraft = (): EditorDraft => ({
  title: '', slug: '', excerpt: '', content_markdown: '', category: 'آموزش', tags: [], status: 'draft',
  seo_title: '', meta_description: '', focus_keyword: '', canonical_url: '', og_title: '', og_description: '',
  og_image_url: '', og_image_alt: '', robots_index: true, robots_follow: true, schema_type: 'BlogPosting',
  suggested_internal_links: [], ai_fact_check_notes: [], ai_generated: false,
});

const digits = (value: number | string) => new Intl.NumberFormat('fa-IR').format(Number(value || 0));
const dateFa = (value?: string | null) => value ? new Date(value).toLocaleString('fa-IR', { dateStyle: 'medium', timeStyle: 'short' }) : '—';
const errorText = (error: any, fallback: string) => error?.response?.data?.message || error?.message || fallback;
const statusTitle: Record<ContentStatus, string> = { draft: 'پیش‌نویس', published: 'منتشرشده', archived: 'بایگانی' };
const editorPath = (slug: string) => `/blog/${encodeURIComponent(slug || 'article-slug')}`;

function slugFromTitle(value: string) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase('fa')
    .replace(/[\u200c\u200d\u200e\u200f\u0640]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '').slice(0, 240).replace(/-+$/g, '');
}

function getApiErrorCode(error: any) { return error?.response?.data?.code; }

const AdminContentStudio: React.FC = () => {
  const [view, setView] = useState<View>('overview');
  const [csrfReady, setCsrfReady] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [message, setMessage] = useState<{ type: Tone; text: string } | null>(null);
  const [overview, setOverview] = useState<any>(null);
  const [posts, setPosts] = useState<ContentPost[]>([]);
  const [redirects, setRedirects] = useState<ContentRedirect[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [pageLimit] = useState(20);
  const [searchInput, setSearchInput] = useState('');
  const [query, setQuery] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [editor, setEditor] = useState<EditorDraft>(blankDraft);
  const [dirty, setDirty] = useState(false);
  const [slugTouched, setSlugTouched] = useState(false);
  const [analysis, setAnalysis] = useState<SeoAnalysis | null>(null);
  const [analysisLoading, setAnalysisLoading] = useState(false);
  const [generateOpen, setGenerateOpen] = useState(false);
  const [generating, setGenerating] = useState(false);
  const [generationUsage, setGenerationUsage] = useState<any>(null);
  const [revisionsOpen, setRevisionsOpen] = useState(false);
  const [revisions, setRevisions] = useState<any[]>([]);
  const [redirectFrom, setRedirectFrom] = useState('');
  const [redirectTo, setRedirectTo] = useState('');
  const [redirectBusy, setRedirectBusy] = useState(false);
  const [factCheckExpanded, setFactCheckExpanded] = useState(false);
  const [aiForm, setAiForm] = useState({
    topic: '', focus_keyword: '', secondary_keywords: '', audience: 'دانش‌آموزان و معلمان',
    search_intent: 'اطلاعاتی', tone: 'روشن، دقیق و صمیمی', category: 'آموزش', target_words: 900,
    source_notes: '', call_to_action: 'آشنایی با ابزارهای آموزشی آزمونیک',
  });

  const notify = useCallback((type: Tone, text: string) => {
    setMessage({ type, text });
    window.setTimeout(() => setMessage((old) => old?.text === text ? null : old), 5000);
  }, []);

  const ensureCsrf = useCallback(async () => {
    const response = await api.get('/admin/csrf-token');
    const token = response.data?.data?.csrfToken;
    if (!token) throw new Error('توکن امنیتی ادمین دریافت نشد. صفحه را دوباره بارگذاری کنید.');
    localStorage.setItem('admin_csrf_token', token);
    setCsrfReady(true);
    return token;
  }, []);

  const adminMutation = useCallback(async (request: () => Promise<any>) => {
    if (!localStorage.getItem('admin_csrf_token')) await ensureCsrf();
    try { return await request(); }
    catch (error: any) {
      if (getApiErrorCode(error) !== 'ADMIN_CSRF_INVALID') throw error;
      await ensureCsrf();
      return request();
    }
  }, [ensureCsrf]);

  const loadOverview = useCallback(async () => {
    const response = await contentService.getOverview();
    setOverview(response.data?.data || {});
  }, []);

  const loadPosts = useCallback(async () => {
    const response = await contentService.getAdminPosts({ q: query, status: statusFilter, page, limit: pageLimit });
    const data = response.data?.data || {};
    setPosts(Array.isArray(data.posts) ? data.posts : []);
    setTotal(Number(data.total || 0));
  }, [page, pageLimit, query, statusFilter]);

  const loadRedirects = useCallback(async () => {
    const response = await contentService.getRedirects();
    setRedirects(response.data?.data?.redirects || []);
  }, []);

  const refresh = useCallback(async (quiet = false) => {
    if (!quiet) setRefreshing(true);
    try {
      await ensureCsrf();
      if (view === 'overview') await Promise.all([loadOverview(), loadPosts()]);
      else if (view === 'posts') await loadPosts();
      else if (view === 'redirects') await loadRedirects();
      setLoading(false);
    } catch (error: any) {
      setLoading(false);
      notify('error', errorText(error, 'اتصال به CMS برقرار نشد.'));
    } finally {
      setRefreshing(false);
    }
  }, [ensureCsrf, loadOverview, loadPosts, loadRedirects, notify, view]);

  useEffect(() => {
    let alive = true;
    const initialize = async () => {
      setLoading(true);
      try {
        await ensureCsrf();
        if (!alive) return;
        if (view === 'overview') await Promise.all([loadOverview(), loadPosts()]);
        else if (view === 'posts') await loadPosts();
        else if (view === 'redirects') await loadRedirects();
      } catch (error: any) {
        if (alive) notify('error', errorText(error, 'اتصال به CMS برقرار نشد.'));
      } finally {
        if (alive) setLoading(false);
      }
    };
    initialize();
    return () => { alive = false; };
  }, [view, query, statusFilter, page, ensureCsrf, loadOverview, loadPosts, loadRedirects, notify]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setPage(1);
      setQuery(searchInput.trim());
    }, 350);
    return () => window.clearTimeout(timer);
  }, [searchInput]);

  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const analysisPayload = useMemo(() => ({
    title: editor.title,
    slug: editor.slug || slugFromTitle(editor.title),
    excerpt: editor.excerpt,
    content_markdown: editor.content_markdown,
    seo_title: editor.seo_title || editor.title,
    meta_description: editor.meta_description,
    focus_keyword: editor.focus_keyword,
    canonical_url: editor.canonical_url || (editor.slug || slugFromTitle(editor.title) ? `https://azmoonik.ir/blog/${encodeURIComponent(editor.slug || slugFromTitle(editor.title))}` : ''),
    og_title: editor.og_title || editor.seo_title || editor.title,
    og_description: editor.og_description || editor.meta_description,
  }), [editor.title, editor.slug, editor.excerpt, editor.content_markdown, editor.seo_title, editor.meta_description, editor.focus_keyword, editor.canonical_url, editor.og_title, editor.og_description]);

  useEffect(() => {
    if (view !== 'editor' || !csrfReady || !editor.title.trim()) {
      setAnalysisLoading(false);
      return;
    }
    setAnalysisLoading(true);
    let active = true;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const response = await adminMutation(() => contentService.analyzeSeo(analysisPayload, controller.signal));
        if (active) setAnalysis(response.data?.data || null);
      } catch (_) {
        // تحلیل زنده اختیاری است؛ ذخیره و تحلیل سمت سرور مستقل می‌ماند.
      } finally { if (active) setAnalysisLoading(false); }
    }, 900);
    return () => { active = false; controller.abort(); window.clearTimeout(timer); };
  }, [view, csrfReady, analysisPayload, adminMutation]);

  const updateField = <K extends keyof EditorDraft>(key: K, value: EditorDraft[K]) => {
    if (key === 'slug') setSlugTouched(true);
    setEditor((old) => {
      const next = { ...old, [key]: value } as EditorDraft;
      if (key === 'title' && !slugTouched && !old.id) next.slug = slugFromTitle(String(value || ''));
      return next;
    });
    setDirty(true);
  };

  const leaveEditor = (target: View) => {
    if (dirty && !window.confirm('تغییرهای ذخیره‌نشده از بین می‌روند. ادامه می‌دهید؟')) return;
    setDirty(false);
    setView(target);
  };

  const startNewPost = () => {
    if (view === 'editor' && dirty && !window.confirm('تغییرهای فعلی ذخیره نشده‌اند. مقاله تازه باز شود؟')) return;
    setEditor(blankDraft());
    setSlugTouched(false);
    setAnalysis(null);
    setDirty(false);
    setFactCheckExpanded(false);
    setView('editor');
  };

  const openEditor = async (post: ContentPost) => {
    if (view === 'editor' && dirty && !window.confirm('تغییرهای فعلی ذخیره نشده‌اند. مقاله دیگری باز شود؟')) return;
    setLoading(true);
    try {
      const response = await contentService.getAdminPost(post.id);
      const data = response.data?.data || {};
      const item = data.post as ContentPost;
      setEditor({ ...blankDraft(), ...item, tags: item.tags || [], suggested_internal_links: item.suggested_internal_links || [], ai_fact_check_notes: item.ai_fact_check_notes || [] });
      setAnalysis(data.analysis || null);
      setSlugTouched(true);
      setDirty(false);
      setView('editor');
    } catch (error: any) {
      notify('error', errorText(error, 'مقاله باز نشد.'));
    } finally { setLoading(false); }
  };

  const savePost = async (nextStatus?: ContentStatus) => {
    if (!editor.title.trim()) return notify('error', 'عنوان مقاله را وارد کنید.');
    const status = nextStatus || editor.status;
    if (nextStatus === 'draft' && editor.status === 'published' && !window.confirm('این کار مقاله را از انتشار خارج می‌کند. ادامه می‌دهید؟')) return;
    setSaving(true);
    try {
      const payload = { ...editor, status, change_note: status !== editor.status ? `تغییر وضعیت به ${statusTitle[status]}` : 'ذخیره از ویرایشگر محتوا' };
      const response = await adminMutation(() => editor.id
        ? contentService.updatePost(editor.id!, payload)
        : contentService.createPost(payload));
      const data = response.data?.data || {};
      const saved = data.post as ContentPost;
      setEditor({ ...blankDraft(), ...saved, tags: saved.tags || [], suggested_internal_links: saved.suggested_internal_links || [], ai_fact_check_notes: saved.ai_fact_check_notes || [] });
      setAnalysis(data.analysis || null);
      setSlugTouched(true);
      setDirty(false);
      notify('success', status === 'published' ? 'مقاله منتشر شد.' : status === 'archived' ? 'مقاله بایگانی شد.' : 'تغییرها ذخیره شد.');
      await Promise.all([loadOverview(), loadPosts()]);
    } catch (error: any) {
      if (getApiErrorCode(error) === 'ADMIN_CSRF_INVALID') {
        try { await ensureCsrf(); } catch (_) {}
      }
      notify('error', errorText(error, 'ذخیره انجام نشد.'));
    } finally { setSaving(false); }
  };

  const quickStatus = async (post: ContentPost, nextStatus: ContentStatus) => {
    if (nextStatus === 'archived' && !window.confirm(`«${post.title}» بایگانی شود؟`)) return;
    if (nextStatus === 'published' && !window.confirm(`«${post.title}» اکنون منتشر شود؟`)) return;
    try {
      await adminMutation(() => contentService.updatePost(post.id, { status: nextStatus, change_note: `تغییر وضعیت به ${statusTitle[nextStatus]}` }));
      notify('success', nextStatus === 'published' ? 'مقاله منتشر شد.' : nextStatus === 'archived' ? 'مقاله بایگانی شد.' : 'مقاله به پیش‌نویس برگشت.');
      await Promise.all([loadOverview(), loadPosts()]);
    } catch (error: any) {
      notify('error', errorText(error, 'تغییر وضعیت انجام نشد.'));
    }
  };

  const openGenerator = () => {
    if (view === 'editor' && dirty && !window.confirm('پیش‌نویس فعلی ذخیره نشده است. فرم تولید محتوا باز شود؟')) return;
    setGenerateOpen(true);
  };

  const generateDraft = async (event: React.FormEvent) => {
    event.preventDefault();
    setGenerating(true);
    try {
      const response = await adminMutation(() => contentService.generateDraft({
        ...aiForm,
        secondary_keywords: aiForm.secondary_keywords.split(/[،,\n]/).map((x) => x.trim()).filter(Boolean),
        target_words: Number(aiForm.target_words),
      }));
      const data = response.data?.data || {};
      const generated = data.draft || {};
      const next = {
        ...blankDraft(),
        ...generated,
        status: 'draft' as const,
        tags: Array.isArray(generated.tags) ? generated.tags : [],
        suggested_internal_links: Array.isArray(generated.suggested_internal_links) ? generated.suggested_internal_links : [],
        ai_fact_check_notes: Array.isArray(generated.fact_check_notes) ? generated.fact_check_notes : [],
        ai_generated: true,
      };
      setEditor(next);
      setAnalysis(null);
      setSlugTouched(Boolean(next.slug));
      setDirty(true);
      setGenerationUsage(data.usage || null);
      setOverview((old: any) => old ? { ...old, ai_usage: data.usage || old.ai_usage } : old);
      setGenerateOpen(false);
      setFactCheckExpanded(true);
      setView('editor');
      notify('success', 'پیش‌نویس هوش مصنوعی آماده شد؛ قبل از انتشار حتماً بازبینی‌اش کنید.');
    } catch (error: any) {
      const usage = error?.response?.data?.data?.usage;
      if (usage) setGenerationUsage(usage);
      notify('error', errorText(error, 'ساخت پیش‌نویس انجام نشد.'));
    } finally { setGenerating(false); }
  };

  const addRevision = async () => {
    if (!editor.id) return notify('info', 'ابتدا مقاله را ذخیره کنید تا تاریخچه نسخه‌ها ساخته شود.');
    try {
      const response = await contentService.getRevisions(editor.id);
      setRevisions(response.data?.data?.revisions || []);
      setRevisionsOpen(true);
    } catch (error: any) { notify('error', errorText(error, 'تاریخچه دریافت نشد.')); }
  };

  const restoreRevision = async (revision: any) => {
    if (!editor.id || !window.confirm(`نسخه «${revision.title || 'بدون عنوان'}» بازیابی شود؟ نسخه فعلی پیش از بازیابی در تاریخچه می‌ماند.`)) return;
    try {
      const response = await adminMutation(() => contentService.restoreRevision(editor.id!, revision.id));
      const data = response.data?.data || {};
      const post = data.post as ContentPost;
      setEditor({ ...blankDraft(), ...post, tags: post.tags || [], suggested_internal_links: post.suggested_internal_links || [], ai_fact_check_notes: post.ai_fact_check_notes || [] });
      setAnalysis(data.analysis || null);
      setDirty(false);
      setRevisionsOpen(false);
      notify('success', 'نسخه انتخاب‌شده بازیابی شد.');
      await loadPosts();
    } catch (error: any) { notify('error', errorText(error, 'بازیابی نسخه انجام نشد.')); }
  };

  const createRedirect = async (event: React.FormEvent) => {
    event.preventDefault();
    setRedirectBusy(true);
    try {
      await adminMutation(() => contentService.createRedirect({ from_slug: redirectFrom, to_slug: redirectTo }));
      setRedirectFrom(''); setRedirectTo('');
      notify('success', 'ریدایرکت ۳۰۱ ثبت شد.');
      await loadRedirects();
    } catch (error: any) { notify('error', errorText(error, 'ثبت ریدایرکت انجام نشد.')); }
    finally { setRedirectBusy(false); }
  };

  const deleteRedirect = async (item: ContentRedirect) => {
    if (!window.confirm(`ریدایرکت «${item.from_slug}» حذف شود؟`)) return;
    try {
      await adminMutation(() => contentService.deleteRedirect(item.from_slug));
      setRedirects((old) => old.filter((redirect) => redirect.from_slug !== item.from_slug));
      notify('success', 'ریدایرکت حذف شد.');
    } catch (error: any) { notify('error', errorText(error, 'حذف ریدایرکت انجام نشد.')); }
  };

  const copyLink = async (value: string) => {
    try { await navigator.clipboard.writeText(value); notify('success', 'نشانی کپی شد.'); }
    catch (_) { notify('error', 'کپی خودکار در این مرورگر در دسترس نیست.'); }
  };

  const insertInternalLink = (post: ContentPost) => {
    const line = `\n\n[${post.title}](/blog/${post.slug})`;
    updateField('content_markdown', `${editor.content_markdown || ''}${line}`);
  };

  const pageCount = Math.max(1, Math.ceil(total / pageLimit));
  const score = analysis?.score ?? Number(editor.seo_score || 0);
  const publishedPosts = posts.filter((post) => post.status === 'published');
  const usage = overview?.ai_usage || generationUsage || null;

  return (
    <section className="acs-root" dir="rtl" aria-label="استودیوی محتوای آزمونیک">
      {message && <div className={`acs-toast acs-toast--${message.type}`} role="status"><span>{message.type === 'success' ? <FiCheckCircle /> : message.type === 'error' ? <FiAlertCircle /> : <FiCheck />}</span><p>{message.text}</p><button type="button" onClick={() => setMessage(null)} aria-label="بستن پیام"><FiX /></button></div>}

      <header className="acs-header">
        <div className="acs-header__title">
          <span className="acs-brand-mark"><FiFileText /></span>
          <div><span className="acs-eyebrow">استودیوی محتوای آزمونیک</span><h2>وبلاگ و SEO</h2><p>تحریریه، انتشار و کیفیت جست‌وجوی محتوای آموزشی</p></div>
        </div>
        <div className="acs-header__actions">
          <span className="acs-secure-pill"><FiShield /> متصل به دیتابیس</span>
          <button type="button" className="acs-button acs-button--soft" onClick={() => refresh()} disabled={refreshing}><FiRefreshCw /> تازه‌سازی</button>
          <button type="button" className="acs-button acs-button--ai" onClick={openGenerator}><FiCpu /> تولید پیش‌نویس</button>
          <button type="button" className="acs-button acs-button--primary" onClick={startNewPost}><FiPlus /> مقاله جدید</button>
        </div>
      </header>

      <nav className="acs-nav" aria-label="بخش‌های استودیوی محتوا">
        <button type="button" className={view === 'overview' ? 'is-active' : ''} onClick={() => view === 'editor' ? leaveEditor('overview') : setView('overview')}><FiBarChart2 /> نمای کلی</button>
        <button type="button" className={view === 'posts' ? 'is-active' : ''} onClick={() => view === 'editor' ? leaveEditor('posts') : setView('posts')}><FiBookOpen /> مقاله‌ها <b>{digits(total)}</b></button>
        <button type="button" className={view === 'redirects' ? 'is-active' : ''} onClick={() => view === 'editor' ? leaveEditor('redirects') : setView('redirects')}><FiExternalLink /> ریدایرکت‌ها</button>
        {view === 'editor' && <span className="acs-nav__current"><FiEdit3 /> ویرایشگر مقاله</span>}
      </nav>

      {loading && <div className="acs-loading"><FiLoader /><span>در حال دریافت اطلاعات واقعی از API و دیتابیس…</span></div>}

      {!loading && view === 'overview' && (
        <div className="acs-overview">
          <div className="acs-kpis">
            <Kpi icon={<FiGlobe />} label="منتشرشده" value={overview?.published} tone="teal" />
            <Kpi icon={<FiEdit3 />} label="پیش‌نویس" value={overview?.drafts} tone="violet" />
            <Kpi icon={<FiBarChart2 />} label="میانگین SEO" value={`${digits(overview?.average_seo)}٪`} tone="blue" />
            <Kpi icon={<FiAlertCircle />} label="نیازمند بهبود" value={overview?.needs_seo} tone="amber" />
          </div>
          <div className="acs-overview-grid">
            <section className="acs-panel acs-panel--recent">
              <div className="acs-panel__head"><div><span className="acs-eyebrow">آخرین تغییرها</span><h3>مقاله‌های اخیر</h3></div><button type="button" className="acs-link-button" onClick={() => setView('posts')}>همه مقاله‌ها <FiArrowLeft /></button></div>
              {(overview?.recent || []).length ? <div className="acs-recent-list">{overview.recent.map((post: any) => (
                <button type="button" className="acs-recent-row" key={post.id} onClick={() => openEditor(post)}>
                  <span className={`acs-status-dot acs-status-dot--${post.status}`} />
                  <span className="acs-recent-row__text"><strong>{post.title}</strong><small>{dateFa(post.updated_at)}</small></span>
                  <ScoreBadge score={post.seo_score} />
                  <FiChevronLeft aria-hidden="true" />
                </button>
              ))}</div> : <EmptyState title="هنوز مقاله‌ای ندارید" text="اولین پیش‌نویس را بسازید یا با brief تحریریه از هوش مصنوعی کمک بگیرید." onAction={startNewPost} action="ساخت مقاله" />}</section>
            <section className="acs-panel acs-panel--usage">
              <div className="acs-panel__head"><div><span className="acs-eyebrow">دستیار تحریریه</span><h3>تولید کنترل‌شده با AI</h3></div><span className="acs-ai-icon"><FiCpu /></span></div>
              <p>تولید فقط برای ادمین احراز هویت‌شده انجام می‌شود. کلید GapGPT در backend می‌ماند؛ خروجی پیش‌نویس است و برای انتشار باید بازبینی شود.</p>
              <div className="acs-usage-box"><div><span>سهمیه امروز</span><strong>{digits(usage?.used || 0)} <small>/ {digits(usage?.limit || 20)} درخواست</small></strong></div><div className="acs-usage-bar"><i style={{ width: `${Math.min(100, 100 * Number(usage?.used || 0) / Math.max(1, Number(usage?.limit || 20)))}%` }} /></div><small>{digits(usage?.remaining ?? Math.max(0, Number(usage?.limit || 20) - Number(usage?.used || 0)))} درخواست باقی‌مانده</small></div>
              <button type="button" className="acs-button acs-button--ai acs-full-button" onClick={openGenerator}><FiZap /> ساخت brief و تولید پیش‌نویس</button>
            </section>
          </div>
          <section className="acs-panel acs-overview-table">
            <div className="acs-panel__head"><div><span className="acs-eyebrow">مدیریت تحریریه</span><h3>صف بررسی سریع</h3></div><button type="button" className="acs-link-button" onClick={() => { setStatusFilter('draft'); setView('posts'); }}>مشاهده پیش‌نویس‌ها <FiArrowLeft /></button></div>
            <PostTable posts={posts.slice(0, 6)} onEdit={openEditor} onStatus={quickStatus} />
          </section>
          <div className="acs-seo-note"><FiShield /><span>چک‌لیست SEO برای راهنمای تحریریه است، نه وعده رتبه یا جایگزین بازبینی انسانی. انتشار خودکار و داده نمونه در این بخش وجود ندارد.</span></div>
        </div>
      )}

      {!loading && view === 'posts' && (
        <div className="acs-posts-view">
          <div className="acs-toolbar">
            <label className="acs-search"><FiSearch /><input value={searchInput} onChange={(event) => setSearchInput(event.target.value)} placeholder="جست‌وجوی عنوان، اسلاگ یا کلیدواژه" aria-label="جست‌وجو در مقاله‌ها" /><span>{digits(total)} مقاله</span></label>
            <select value={statusFilter} onChange={(event) => { setPage(1); setStatusFilter(event.target.value); }} aria-label="فیلتر وضعیت مقاله">
              <option value="">همه وضعیت‌ها</option><option value="draft">پیش‌نویس</option><option value="published">منتشرشده</option><option value="archived">بایگانی</option>
            </select>
            <button type="button" className="acs-button acs-button--primary" onClick={startNewPost}><FiPlus /> مقاله جدید</button>
          </div>
          <section className="acs-panel acs-posts-panel"><PostTable posts={posts} onEdit={openEditor} onStatus={quickStatus} /></section>
          {total > pageLimit && <div className="acs-pagination"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><FiChevronRight /> قبلی</button><span>صفحه {digits(page)} از {digits(pageCount)}</span><button type="button" disabled={page >= pageCount} onClick={() => setPage((value) => Math.min(pageCount, value + 1))}>بعدی <FiChevronLeft /></button></div>}
        </div>
      )}

      {!loading && view === 'editor' && (
        <div className="acs-editor-view">
          <div className="acs-editor-toolbar">
            <button type="button" className="acs-back-button" onClick={() => leaveEditor('posts')}><FiArrowLeft /> بازگشت به مقاله‌ها</button>
            <div className="acs-editor-toolbar__actions">
              {editor.id && <button type="button" className="acs-button acs-button--soft" onClick={addRevision}><FiClock /> تاریخچه نسخه‌ها</button>}
              {editor.status === 'published' && editor.slug && <a className="acs-button acs-button--soft" href={editorPath(editor.slug)} target="_blank" rel="noreferrer"><FiEye /> مشاهده صفحه</a>}
              <button type="button" className="acs-button acs-button--soft" onClick={() => savePost('draft')} disabled={saving}><FiSave /> ذخیره پیش‌نویس</button>
              <button type="button" className="acs-button acs-button--primary" onClick={() => savePost('published')} disabled={saving}>{saving ? <FiLoader /> : <FiSend />} انتشار مقاله</button>
            </div>
          </div>
          {editor.ai_generated && <div className="acs-ai-warning"><FiCpu /><div><strong>پیش‌نویس با کمک هوش مصنوعی ساخته شده است.</strong><span>منابع، اعداد، ادعاهای محصول و پاسخ‌ها را بازبینی کنید؛ تولید AI به‌تنهایی مجوز انتشار نیست.</span></div><button type="button" onClick={() => updateField('ai_generated', false)} aria-label="علامت‌گذاری به‌عنوان بازبینی انسانی"><FiCheck /> بازبینی شد</button></div>}
          <div className="acs-editor-grid">
            <div className="acs-editor-main">
              <section className="acs-panel acs-form-panel">
                <div className="acs-section-title"><span>۱</span><div><h3>محتوای مقاله</h3><p>عنوان، چکیده و متن Markdown مقاله را آماده کنید.</p></div></div>
                <label className="acs-field"><span>عنوان مقاله <b>*</b></span><input value={editor.title} maxLength={240} onChange={(event) => updateField('title', event.target.value)} placeholder="مثلاً راهنمای ساخت آزمون برای مرور مؤثر" /></label>
                <div className="acs-slug-field"><label className="acs-field"><span>اسلاگ / نشانی کوتاه</span><input dir="ltr" value={editor.slug} maxLength={240} onChange={(event) => updateField('slug', event.target.value)} placeholder="عنوان-کوتاه-مقاله" /></label><div><span>نشانی عمومی</span><code dir="ltr">azmoonik.ir/blog/{editor.slug || 'article-slug'}</code></div></div>
                <div className="acs-form-row"><label className="acs-field"><span>دسته‌بندی</span><input value={editor.category} maxLength={80} onChange={(event) => updateField('category', event.target.value)} placeholder="آموزش" /></label><label className="acs-field"><span>برچسب‌ها</span><input value={(editor.tags || []).join('، ')} onChange={(event) => updateField('tags', event.target.value.split(/[،,]/).map((tag) => tag.trim()).filter(Boolean).slice(0, 12))} placeholder="آزمون، مطالعه، معلم" /></label></div>
                <label className="acs-field"><span>چکیده برای کارت وبلاگ</span><textarea rows={3} maxLength={800} value={editor.excerpt} onChange={(event) => updateField('excerpt', event.target.value)} placeholder="در دو یا سه جمله بگویید این مقاله چه مسئله‌ای را حل می‌کند." /></label>
                <label className="acs-field"><span>متن مقاله <small>Markdown · {digits(analysis?.word_count || editor.content_markdown.trim().split(/\s+/).filter(Boolean).length)} واژه</small></span><textarea className="acs-markdown-input" rows={24} maxLength={180000} value={editor.content_markdown} onChange={(event) => updateField('content_markdown', event.target.value)} placeholder={'## مقدمه\n\nپرسش اصلی مخاطب را روشن و مستقیم پاسخ دهید.\n\n## گام‌های کاربردی\n\n- نکته اول\n- نکته دوم\n\n## جمع‌بندی'} spellCheck /></label>
                <div className="acs-markdown-help"><FiCheckCircle /> HTML خام هنگام ذخیره اجرا نمی‌شود؛ قالب‌بندی امن Markdown در backend ساخته می‌شود.</div>
                {editor.suggested_internal_links?.length > 0 && <div className="acs-suggested-links"><strong><FiLink /> پیشنهادهای لینک داخلی از brief</strong><div>{editor.suggested_internal_links.map((link) => <button type="button" key={link} onClick={() => updateField('content_markdown', `${editor.content_markdown}\n\n[مشاهده صفحه مرتبط](${link})`)}>{link} <FiPlus /></button>)}</div></div>}
                <div className="acs-related-links"><strong><FiBookOpen /> پیوند به مقاله منتشرشده آزمونیک</strong>{publishedPosts.length ? <div>{publishedPosts.slice(0, 5).map((post) => <button type="button" key={post.id} onClick={() => insertInternalLink(post)}>{post.title}<FiPlus /></button>)}</div> : <small>پس از انتشار مقاله‌ها، پیشنهادهای لینک داخلی اینجا ظاهر می‌شود.</small>}</div>
                {editor.ai_fact_check_notes?.length > 0 && <div className={`acs-fact-check ${factCheckExpanded ? 'is-open' : ''}`}><button type="button" onClick={() => setFactCheckExpanded((value) => !value)}><FiAlertCircle /> موارد نیازمند راستی‌آزمایی ({digits(editor.ai_fact_check_notes.length)})<FiChevronLeft /></button>{factCheckExpanded && <ul>{editor.ai_fact_check_notes.map((note, index) => <li key={`${note}-${index}`}>{note}</li>)}</ul>}</div>}
              </section>
              <section className="acs-panel acs-social-panel">
                <div className="acs-section-title"><span>۲</span><div><h3>پیش‌نمایش شبکه‌های اجتماعی</h3><p>عنوان، توضیح و تصویر Open Graph را برای اشتراک‌گذاری تنظیم کنید.</p></div></div>
                <div className="acs-form-row"><label className="acs-field"><span>عنوان OG</span><input maxLength={90} value={editor.og_title} onChange={(event) => updateField('og_title', event.target.value)} placeholder={editor.seo_title || editor.title} /></label><label className="acs-field"><span>توضیح OG</span><input maxLength={200} value={editor.og_description} onChange={(event) => updateField('og_description', event.target.value)} placeholder={editor.meta_description || editor.excerpt} /></label></div>
                <div className="acs-form-row"><label className="acs-field"><span>URL تصویر اشتراک‌گذاری (HTTPS)</span><input dir="ltr" type="url" value={editor.og_image_url} onChange={(event) => updateField('og_image_url', event.target.value)} placeholder="https://azmoonik.ir/.../cover.jpg" /></label><label className="acs-field"><span>متن جایگزین تصویر</span><input maxLength={240} value={editor.og_image_alt} onChange={(event) => updateField('og_image_alt', event.target.value)} placeholder="توضیح روشن از تصویر" /></label></div>
                <div className="acs-social-preview"><div className="acs-social-preview__image">{editor.og_image_url ? <img src={editor.og_image_url} alt={editor.og_image_alt || ''} loading="lazy" /> : <FiImage />}</div><div><span>azmoonik.ir</span><strong>{editor.og_title || editor.seo_title || editor.title || 'عنوان مقاله'}</strong><p>{editor.og_description || editor.meta_description || editor.excerpt || 'توضیح مقاله در شبکه‌های اجتماعی'}</p></div></div>
              </section>
            </div>

            <aside className="acs-editor-aside">
              <section className="acs-panel acs-seo-panel">
                <div className="acs-seo-score"><div className={`acs-score-ring ${score >= 75 ? 'is-good' : score >= 50 ? 'is-mid' : 'is-low'}`} style={{ '--score': `${score}%` } as React.CSSProperties}><strong>{digits(score)}</strong><small>/ 100</small></div><div><span className="acs-eyebrow">امتیاز راهنما</span><h3>بررسی محتوای صفحه</h3><p>{analysisLoading ? 'در حال بررسی…' : score >= 75 ? 'پایه‌های مهم صفحه بررسی شده‌اند.' : 'چند مورد برای بازبینی باقی مانده است.'}</p></div></div>
                <div className="acs-checks">{(analysis?.checks || []).map((check) => <div className={`acs-check ${check.pass ? 'is-pass' : 'is-fail'}`} key={check.id}><span>{check.pass ? <FiCheck /> : <FiAlertCircle />}</span><div><strong>{check.label}</strong>{!check.pass && <small>{check.advice}</small>}</div></div>)}{!analysis && <div className="acs-check-empty"><FiLoader />{analysisLoading ? 'در حال محاسبه چک‌لیست…' : 'برای تحلیل، عنوان مقاله را وارد کنید.'}</div>}</div>
                <small className="acs-disclaimer">این چک‌لیست راهنمای تحریریه است؛ معیار قطعی الگوریتم موتور جست‌وجو نیست.</small>
              </section>

              <section className="acs-panel acs-search-preview">
                <div className="acs-section-title acs-section-title--compact"><span><FiSearch /></span><div><h3>پیش‌نمایش نتیجه جست‌وجو</h3><p>متادیتا قبل از ذخیره</p></div></div>
                <div className="acs-google-preview"><strong>{editor.seo_title || editor.title || 'عنوان صفحه'}{(editor.seo_title || editor.title) && ' | آزمونیک'}</strong><span dir="ltr">https://azmoonik.ir › blog › {editor.slug || 'article-slug'}</span><p>{editor.meta_description || editor.excerpt || 'توضیح کوتاه و دقیق مقاله در نتایج جست‌وجو نمایش داده می‌شود.'}</p></div>
                <div className="acs-char-meter"><span>عنوان سئو</span><b className={(editor.seo_title || editor.title).length > 60 ? 'is-over' : ''}>{digits(Array.from(editor.seo_title || editor.title).length)} / ۶۰</b></div>
                <div className="acs-char-meter"><span>توضیحات متا</span><b className={(editor.meta_description || '').length > 160 ? 'is-over' : ''}>{digits(Array.from(editor.meta_description || '').length)} / ۱۶۰</b></div>
              </section>

              <section className="acs-panel acs-seo-fields">
                <div className="acs-section-title acs-section-title--compact"><span><FiGlobe /></span><div><h3>تنظیمات SEO</h3><p>متادیتا و سیاست ایندکس</p></div></div>
                <label className="acs-field"><span>کلیدواژه کانونی</span><input maxLength={120} value={editor.focus_keyword} onChange={(event) => updateField('focus_keyword', event.target.value)} placeholder="مثلاً ساخت آزمون آنلاین" /></label>
                <label className="acs-field"><span>عنوان سئو</span><input maxLength={70} value={editor.seo_title} onChange={(event) => updateField('seo_title', event.target.value)} placeholder={editor.title || 'عنوان برای نتیجه جست‌وجو'} /></label>
                <label className="acs-field"><span>توضیحات متا</span><textarea rows={4} maxLength={200} value={editor.meta_description} onChange={(event) => updateField('meta_description', event.target.value)} placeholder="خلاصه‌ای دقیق و متمایز از پاسخ مقاله" /></label>
                <label className="acs-field"><span>Canonical (دامنه آزمونیک)</span><input dir="ltr" value={editor.canonical_url} onChange={(event) => updateField('canonical_url', event.target.value)} placeholder={`https://azmoonik.ir${editorPath(editor.slug || 'article-slug')}`} /></label>
                <label className="acs-field"><span>نوع داده ساخت‌یافته</span><select value={editor.schema_type} onChange={(event) => updateField('schema_type', event.target.value as 'Article' | 'BlogPosting')}><option value="BlogPosting">BlogPosting</option><option value="Article">Article</option></select></label>
                <div className="acs-robots-options"><label><input type="checkbox" checked={editor.robots_index} onChange={(event) => updateField('robots_index', event.target.checked)} /><span>اجازه ایندکس صفحه</span></label><label><input type="checkbox" checked={editor.robots_follow} onChange={(event) => updateField('robots_follow', event.target.checked)} /><span>اجازه دنبال‌کردن لینک‌ها</span></label></div>
                <div className="acs-canonical-tip"><FiShield /> canonical فقط به HTTPS روی دامنه azmoonik.ir پذیرفته می‌شود.</div>
              </section>

              <section className="acs-panel acs-publish-panel">
                <div className="acs-section-title acs-section-title--compact"><span><FiSend /></span><div><h3>گردش‌کار انتشار</h3><p>ذخیره، انتشار یا بایگانی</p></div></div>
                <label className="acs-field"><span>وضعیت فعلی</span><select value={editor.status} onChange={(event) => updateField('status', event.target.value as ContentStatus)}><option value="draft">پیش‌نویس</option><option value="published">منتشرشده</option><option value="archived">بایگانی</option></select></label>
                <div className="acs-post-facts"><span><FiClock /> زمان مطالعه</span><strong>{digits(analysis?.read_time || editor.read_time || 1)} دقیقه</strong><span><FiFileText /> وضعیت فعلی</span><strong>{statusTitle[editor.status]}</strong></div>
                <button type="button" className="acs-button acs-button--primary acs-full-button" onClick={() => savePost(editor.status)} disabled={saving}>{saving ? <FiLoader /> : editor.status === 'published' ? <FiSend /> : <FiSave />}{editor.status === 'published' ? 'ذخیره و انتشار' : 'ذخیره تغییرها'}</button>
                {editor.status !== 'archived' && <button type="button" className="acs-button acs-button--soft acs-full-button" onClick={() => savePost('archived')} disabled={saving}><FiArchive /> بایگانی مقاله</button>}
                <div className="acs-published-at">{editor.published_at ? `منتشر شد: ${dateFa(editor.published_at)}` : 'پس از انتشار، زمان انتشار در صفحه درج می‌شود.'}</div>
              </section>
            </aside>
          </div>
        </div>
      )}

      {!loading && view === 'redirects' && (
        <div className="acs-redirects-view">
          <section className="acs-panel acs-redirect-form-panel"><div className="acs-panel__head"><div><span className="acs-eyebrow">حفظ مسیرهای ورودی</span><h3>ریدایرکت ۳۰۱ جدید</h3></div><span className="acs-redirect-icon"><FiExternalLink /></span></div><p>برای تغییر اسلاگ مقاله، ریدایرکت ۳۰۱ به‌صورت خودکار ساخته می‌شود. این فرم برای مسیرهای قدیمی دیگر است.</p>
            <form className="acs-redirect-form" onSubmit={createRedirect}><label className="acs-field"><span>اسلاگ مبدأ</span><div className="acs-inline-url"><span>/blog/</span><input dir="ltr" value={redirectFrom} onChange={(event) => setRedirectFrom(event.target.value)} placeholder="old-article" required /></div></label><span className="acs-redirect-arrow"><FiArrowLeft /></span><label className="acs-field"><span>اسلاگ مقصد منتشرشده</span><div className="acs-inline-url"><span>/blog/</span><input dir="ltr" value={redirectTo} onChange={(event) => setRedirectTo(event.target.value)} placeholder="new-article" required /></div></label><button type="submit" className="acs-button acs-button--primary" disabled={redirectBusy}>{redirectBusy ? <FiLoader /> : <FiPlus />} ثبت ۳۰۱</button></form>
          </section>
          <section className="acs-panel acs-redirect-list"><div className="acs-panel__head"><div><span className="acs-eyebrow">مدیریت مسیر</span><h3>ریدایرکت‌های فعال</h3></div><span className="acs-count-pill">{digits(redirects.length)} مسیر</span></div>
            {redirects.length ? <div className="acs-table-wrap"><table><thead><tr><th>مبدأ</th><th>مقصد</th><th>وضعیت</th><th>بازدید</th><th>کنترل</th></tr></thead><tbody>{redirects.map((item) => <tr key={item.from_slug}><td dir="ltr">/blog/{item.from_slug}</td><td dir="ltr">/blog/{item.to_slug}</td><td><span className={`acs-status-pill acs-status-pill--${item.is_active ? 'published' : 'archived'}`}>{item.status_code} · {item.is_active ? 'فعال' : 'غیرفعال'}</span></td><td>{digits(item.hit_count)}</td><td><button type="button" className="acs-icon-button is-danger" onClick={() => deleteRedirect(item)} aria-label={`حذف ریدایرکت ${item.from_slug}`}><FiTrash2 /></button></td></tr>)}</tbody></table></div> : <EmptyState title="ریدایرکتی ثبت نشده" text="با تغییر اسلاگ مقاله، مسیر قدیمی به‌صورت خودکار ثبت می‌شود." />}
          </section>
          <div className="acs-seo-note"><FiAlertCircle /><span>ریدایرکت دستی فقط به مقاله منتشرشده آزمونیک می‌تواند مقصد داشته باشد؛ حلقه یا مقصد نامعتبر پذیرفته نمی‌شود.</span></div>
        </div>
      )}

      {generateOpen && <GenerateDialog form={aiForm} setForm={setAiForm} loading={generating} onClose={() => !generating && setGenerateOpen(false)} onSubmit={generateDraft} usage={usage} />}
      {revisionsOpen && <RevisionDialog revisions={revisions} onClose={() => setRevisionsOpen(false)} onRestore={restoreRevision} />}
    </section>
  );
};

const Kpi: React.FC<{ icon: React.ReactNode; label: string; value: any; tone: string }> = ({ icon, label, value, tone }) => (
  <div className={`acs-kpi acs-kpi--${tone}`}><span className="acs-kpi__icon">{icon}</span><div><small>{label}</small><strong>{value === undefined || value === null ? '—' : typeof value === 'string' && value.includes('%') ? value : digits(value)}</strong></div></div>
);

const ScoreBadge: React.FC<{ score: number | string }> = ({ score }) => {
  const value = Math.max(0, Math.min(100, Number(score || 0)));
  return <span className={`acs-score-badge ${value >= 75 ? 'is-good' : value >= 50 ? 'is-mid' : 'is-low'}`}><FiBarChart2 /> {digits(value)}</span>;
};

const EmptyState: React.FC<{ title: string; text: string; action?: string; onAction?: () => void }> = ({ title, text, action, onAction }) => (
  <div className="acs-empty"><span><FiFileText /></span><strong>{title}</strong><p>{text}</p>{action && onAction && <button type="button" className="acs-button acs-button--primary" onClick={onAction}><FiPlus /> {action}</button>}</div>
);

const PostTable: React.FC<{ posts: ContentPost[]; onEdit: (post: ContentPost) => void; onStatus: (post: ContentPost, status: ContentStatus) => void }> = ({ posts, onEdit, onStatus }) => (
  posts.length ? <div className="acs-table-wrap"><table className="acs-post-table"><thead><tr><th>مقاله</th><th>وضعیت</th><th>SEO</th><th>آخرین تغییر</th><th>عملیات</th></tr></thead><tbody>{posts.map((post) => (
    <tr key={post.id}><td><button type="button" className="acs-post-title" onClick={() => onEdit(post)}><strong>{post.title || 'بدون عنوان'}</strong><span dir="ltr">/blog/{post.slug}</span></button></td><td><span className={`acs-status-pill acs-status-pill--${post.status}`}>{statusTitle[post.status]}</span></td><td><ScoreBadge score={post.seo_score} /></td><td>{dateFa(post.updated_at)}</td><td><div className="acs-row-actions"><button type="button" className="acs-icon-button" onClick={() => onEdit(post)} title="ویرایش" aria-label="ویرایش"><FiEdit3 /></button>{post.status !== 'published' && <button type="button" className="acs-icon-button is-publish" onClick={() => onStatus(post, 'published')} title="انتشار" aria-label="انتشار"><FiSend /></button>}{post.status === 'published' && <a className="acs-icon-button" href={editorPath(post.slug)} target="_blank" rel="noreferrer" title="مشاهده" aria-label="مشاهده"><FiEye /></a>}{post.status !== 'archived' && <button type="button" className="acs-icon-button is-danger" onClick={() => onStatus(post, 'archived')} title="بایگانی" aria-label="بایگانی"><FiArchive /></button>}</div></td></tr>
  ))}</tbody></table></div> : <EmptyState title="مقاله‌ای در این فهرست نیست" text="فهرست از دیتابیس خوانده می‌شود؛ برای شروع یک پیش‌نویس واقعی بسازید." />
);

const GenerateDialog: React.FC<{ form: any; setForm: React.Dispatch<React.SetStateAction<any>>; loading: boolean; onClose: () => void; onSubmit: (event: React.FormEvent) => void; usage: any }> = ({ form, setForm, loading, onClose, onSubmit, usage }) => {
  const update = (key: string, value: any) => setForm((old: any) => ({ ...old, [key]: value }));
  return <div className="acs-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="acs-modal acs-generate-modal" role="dialog" aria-modal="true" aria-labelledby="acs-generate-title"><header><span className="acs-modal-icon"><FiCpu /></span><div><h3 id="acs-generate-title">ساخت پیش‌نویس تحریریه</h3><p>brief را مشخص کنید؛ خروجی فقط پیش‌نویس است و پیش از انتشار نیاز به بازبینی دارد.</p></div><button type="button" className="acs-icon-button" onClick={onClose} aria-label="بستن"><FiX /></button></header>
    <form onSubmit={onSubmit}><div className="acs-generate-grid"><label className="acs-field acs-field--wide"><span>موضوع مقاله <b>*</b></span><input required minLength={4} maxLength={240} value={form.topic} onChange={(event) => update('topic', event.target.value)} placeholder="مقاله دقیقاً به چه پرسشی پاسخ می‌دهد؟" /></label><label className="acs-field"><span>کلیدواژه کانونی <b>*</b></span><input required minLength={2} maxLength={120} value={form.focus_keyword} onChange={(event) => update('focus_keyword', event.target.value)} placeholder="عبارت اصلی جست‌وجو" /></label><label className="acs-field"><span>کلیدواژه‌های مکمل</span><input value={form.secondary_keywords} onChange={(event) => update('secondary_keywords', event.target.value)} placeholder="با ویرگول جدا کنید" /></label><label className="acs-field"><span>مخاطب اصلی</span><input maxLength={180} value={form.audience} onChange={(event) => update('audience', event.target.value)} /></label><label className="acs-field"><span>قصد جست‌وجو</span><select value={form.search_intent} onChange={(event) => update('search_intent', event.target.value)}><option>اطلاعاتی</option><option>آموزشی و راهنما</option><option>مقایسه‌ای</option><option>پاسخ به یک مشکل</option></select></label><label className="acs-field"><span>دسته‌بندی</span><input maxLength={80} value={form.category} onChange={(event) => update('category', event.target.value)} /></label><label className="acs-field"><span>لحن</span><input maxLength={120} value={form.tone} onChange={(event) => update('tone', event.target.value)} /></label><label className="acs-field"><span>طول هدف (واژه)</span><select value={form.target_words} onChange={(event) => update('target_words', Number(event.target.value))}><option value={600}>حدود ۶۰۰</option><option value={900}>حدود ۹۰۰</option><option value={1200}>حدود ۱۲۰۰</option><option value={1600}>حدود ۱۶۰۰</option></select></label><label className="acs-field acs-field--wide"><span>منابع و واقعیت‌های تأییدشده آزمونیک</span><textarea rows={4} maxLength={7000} value={form.source_notes} onChange={(event) => update('source_notes', event.target.value)} placeholder="فقط نکته‌ها و قابلیت‌هایی را بنویسید که می‌خواهید نویسنده استفاده کند. اطلاعات محرمانه وارد نکنید." /></label><label className="acs-field acs-field--wide"><span>دعوت به اقدام پیشنهادی</span><input maxLength={220} value={form.call_to_action} onChange={(event) => update('call_to_action', event.target.value)} /></label></div>
      <div className="acs-ai-privacy"><FiShield /><span>کلید سرویس در backend می‌ماند. brief برای تولید به سرویس AI ارسال می‌شود؛ متن brief در لاگ مصرف ذخیره نمی‌شود. سقف روزانه: {digits(usage?.limit || 20)} درخواست.</span></div>
      <footer><button type="button" className="acs-button acs-button--soft" onClick={onClose} disabled={loading}>انصراف</button><button type="submit" className="acs-button acs-button--ai" disabled={loading}>{loading ? <><FiLoader /> در حال تولید…</> : <><FiZap /> تولید پیش‌نویس</>}</button></footer>
    </form>
  </section></div>;
};

const RevisionDialog: React.FC<{ revisions: any[]; onClose: () => void; onRestore: (revision: any) => void }> = ({ revisions, onClose, onRestore }) => (
  <div className="acs-modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose(); }}><section className="acs-modal acs-revision-modal" role="dialog" aria-modal="true" aria-labelledby="acs-revisions-title"><header><span className="acs-modal-icon"><FiClock /></span><div><h3 id="acs-revisions-title">تاریخچه مقاله</h3><p>تا ۳۰ نسخه اخیر نگهداری می‌شود؛ بازیابی نسخه فعلی را هم به تاریخچه اضافه می‌کند.</p></div><button type="button" className="acs-icon-button" onClick={onClose} aria-label="بستن"><FiX /></button></header>
    {revisions.length ? <div className="acs-revision-list">{revisions.map((revision) => <article key={revision.id}><span className="acs-revision-icon"><FiClock /></span><div><strong>{revision.title || 'بدون عنوان'}</strong><small>{dateFa(revision.created_at)} · {revision.editor_name || 'ادمین'} · SEO {digits(revision.seo_score || 0)}</small><p>{revision.change_note || 'نسخه ذخیره‌شده'}</p></div><button type="button" className="acs-button acs-button--soft" onClick={() => onRestore(revision)}><FiRotateCcw /> بازیابی</button></article>)}</div> : <EmptyState title="تاریخچه‌ای وجود ندارد" text="پس از اولین ویرایش ذخیره‌شده، نسخه‌های قبلی اینجا نمایش داده می‌شوند." />}
  </section></div>
);

export default AdminContentStudio;
