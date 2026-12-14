import React, { ReactNode, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  FiArrowLeft, FiBookOpen, FiCalendar, FiChevronLeft, FiChevronRight, FiClock,
  FiExternalLink, FiFileText, FiHelpCircle, FiLink, FiSearch, FiShare2, FiX,
} from 'react-icons/fi';
import PublicSiteLayout from '../components/PublicSiteLayout';
import { contentService } from '../services/contentService';

type PublicPost = {
  id: number | string;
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
  schema_type: 'Article' | 'BlogPosting';
  word_count: number;
  read_time: number;
  author_name?: string;
  published_at?: string;
  updated_at?: string;
};

type Category = { category: string; posts_count: number };
const SITE = 'https://azmoonik.ir';
const faDigits = (value: number | string) => String(value).replace(/[0-9]/g, (digit) => '۰۱۲۳۴۵۶۷۸۹'[Number(digit)]);
const dateFa = (value?: string) => value ? new Date(value).toLocaleDateString('fa-IR', { year: 'numeric', month: 'long', day: 'numeric' }) : '';

function safeLink(raw: string, image = false): string | null {
  const value = String(raw || '').trim();
  if (!value || value.length > 2000 || /[\u0000-\u0020<>"'`]/.test(value)) return null;
  if (value.startsWith('#')) return value;
  if (value.startsWith('/') && !value.startsWith('//')) return value;
  try {
    const url = new URL(value);
    if (!['https:', 'http:'].includes(url.protocol) || (image && url.protocol !== 'https:')) return null;
    return url.toString();
  } catch (_) { return null; }
}

function slugId(value: string) {
  return String(value || '').normalize('NFKC').toLocaleLowerCase('fa')
    .replace(/[\u200c\u200d\u200e\u200f\u0640]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '') || 'section';
}

function renderInline(source: string, keyPrefix: string): ReactNode[] {
  const pattern = /(!?)\[([^\]]{0,500})\]\(([^\s)]+)(?:\s+"([^"]{0,240})")?\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`|\*([^*\n]+)\*|_([^_\n]+)_/g;
  const result: ReactNode[] = [];
  let cursor = 0;
  let match: RegExpExecArray | null;
  let index = 0;
  while ((match = pattern.exec(source))) {
    if (match.index > cursor) result.push(source.slice(cursor, match.index));
    const key = `${keyPrefix}-${index++}`;
    if (match[1] === '!') {
      const src = safeLink(match[3], true);
      if (src && match[2].trim()) result.push(<img key={key} src={src} alt={match[2].slice(0, 240)} loading="lazy" decoding="async" />);
      else result.push(match[2]);
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const href = safeLink(match[3]);
      if (!href) result.push(match[2]);
      else if (href.startsWith('/') || href.startsWith('#')) result.push(<a key={key} href={href}>{match[2]}</a>);
      else result.push(<a key={key} href={href} target="_blank" rel="nofollow noopener noreferrer">{match[2]}<FiExternalLink aria-label="پیوند بیرونی" /></a>);
    } else if (match[5] !== undefined || match[6] !== undefined) result.push(<strong key={key}>{match[5] ?? match[6]}</strong>);
    else if (match[7] !== undefined) result.push(<code key={key}>{match[7]}</code>);
    else result.push(<em key={key}>{match[8] ?? match[9] ?? ''}</em>);
    cursor = pattern.lastIndex;
  }
  if (cursor < source.length) result.push(source.slice(cursor));
  return result;
}

function renderMarkdown(markdown: string): ReactNode[] {
  const lines = String(markdown || '').replace(/\r\n?/g, '\n').slice(0, 180000).split('\n');
  const nodes: ReactNode[] = [];
  let paragraph: string[] = [];
  let list: { ordered: boolean; items: string[] } | null = null;
  let quote: string[] = [];
  let code: { language: string; lines: string[] } | null = null;
  let serial = 0;
  const flushParagraph = () => {
    if (!paragraph.length) return;
    nodes.push(<p key={`p-${serial++}`}>{renderInline(paragraph.join(' ').trim(), `p-${serial}`)}</p>);
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    const Tag = list.ordered ? 'ol' : 'ul';
    nodes.push(<Tag key={`list-${serial++}`}>{list.items.map((item, index) => <li key={index}>{renderInline(item, `li-${serial}-${index}`)}</li>)}</Tag>);
    list = null;
  };
  const flushQuote = () => {
    if (!quote.length) return;
    nodes.push(<blockquote key={`quote-${serial++}`}>{renderInline(quote.join(' '), `quote-${serial}`)}</blockquote>);
    quote = [];
  };
  const flushCode = () => {
    if (!code) return;
    nodes.push(<pre key={`code-${serial++}`}><code className={code.language ? `language-${code.language}` : undefined}>{code.lines.join('\n')}</code></pre>);
    code = null;
  };
  const flushBlocks = () => { flushParagraph(); flushList(); flushQuote(); };

  for (const line of lines) {
    const fence = line.match(/^\s*```\s*([\w+-]{0,30})\s*$/);
    if (fence) {
      flushBlocks();
      if (code) flushCode(); else code = { language: fence[1] || '', lines: [] };
      continue;
    }
    if (code) { code.lines.push(line); continue; }
    if (!line.trim()) { flushBlocks(); continue; }
    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flushBlocks();
      const level = Math.max(2, Math.min(4, heading[1].length));
      const text = heading[2].trim();
      const Tag = `h${level}` as 'h2' | 'h3' | 'h4';
      nodes.push(<Tag key={`h-${serial++}`} id={slugId(text)}>{renderInline(text, `h-${serial}`)}</Tag>);
      continue;
    }
    if (/^\s{0,3}([-*_])\1\1+\s*$/.test(line)) { flushBlocks(); nodes.push(<hr key={`hr-${serial++}`} />); continue; }
    const quoteMatch = line.match(/^\s{0,3}>\s?(.*)$/);
    if (quoteMatch) { flushParagraph(); flushList(); quote.push(quoteMatch[1]); continue; }
    flushQuote();
    const unordered = line.match(/^\s{0,3}[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s{0,3}\d{1,4}[.)]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const isOrdered = Boolean(ordered);
      if (list && list.ordered !== isOrdered) flushList();
      if (!list) list = { ordered: isOrdered, items: [] };
      list.items.push((unordered || ordered)![1]);
      continue;
    }
    flushList();
    paragraph.push(line.trim());
  }
  flushBlocks(); flushQuote(); flushCode();
  return nodes;
}

function setHeadMeta(attribute: 'name' | 'property', key: string, content: string) {
  let tag = document.head.querySelector<HTMLMetaElement>(`meta[${attribute}="${key}"]`);
  if (!tag) {
    tag = document.createElement('meta');
    tag.setAttribute(attribute, key);
    document.head.appendChild(tag);
  }
  tag.content = content;
}

function updateHead(post: PublicPost | null, isArticle: boolean, slug?: string) {
  const title = isArticle ? (post ? (post.seo_title || post.title) : 'مقاله پیدا نشد') : 'وبلاگ آزمونیک | یادگیری، آزمون و آموزش';
  const description = isArticle && post
    ? (post.meta_description || post.excerpt || '')
    : isArticle ? 'این مقاله در دسترس نیست.' : 'راهنماها و یادداشت‌های آموزشی آزمونیک درباره مطالعه، آزمون و یادگیری؛ محتوای منتشرشده توسط تحریریه آزمونیک.';
  const canonical = isArticle ? (post?.canonical_url || `${SITE}/blog/${encodeURIComponent(slug || '')}`) : `${SITE}/blog`;
  const ogTitle = isArticle && post ? (post.og_title || title) : title;
  const ogDescription = isArticle && post ? (post.og_description || description) : description;
  document.title = `${title} | آزمونیک`;
  setHeadMeta('name', 'description', description);
  setHeadMeta('property', 'og:title', ogTitle);
  setHeadMeta('property', 'og:description', ogDescription);
  setHeadMeta('property', 'og:type', isArticle ? 'article' : 'website');
  setHeadMeta('property', 'og:url', canonical);
  setHeadMeta('name', 'twitter:card', isArticle && post?.og_image_url ? 'summary_large_image' : 'summary');
  setHeadMeta('name', 'twitter:title', ogTitle);
  setHeadMeta('name', 'twitter:description', ogDescription);
  if (isArticle && post?.og_image_url) {
    setHeadMeta('property', 'og:image', post.og_image_url);
    setHeadMeta('name', 'twitter:image', post.og_image_url);
  } else {
    document.head.querySelector('meta[property="og:image"]')?.remove();
    document.head.querySelector('meta[name="twitter:image"]')?.remove();
  }
  setHeadMeta('name', 'robots', isArticle
    ? post ? `${post.robots_index ? 'index' : 'noindex'},${post.robots_follow ? 'follow' : 'nofollow'}` : 'noindex,nofollow'
    : 'index,follow');
  let canonicalTag = document.head.querySelector<HTMLLinkElement>('link[rel="canonical"]');
  if (!canonicalTag) { canonicalTag = document.createElement('link'); canonicalTag.rel = 'canonical'; document.head.appendChild(canonicalTag); }
  canonicalTag.href = canonical;

  document.getElementById('azmoonik-blog-structured-data')?.remove();
  if (isArticle && post) {
    const schema: Record<string, any> = {
      '@context': 'https://schema.org',
      '@type': post.schema_type || 'BlogPosting',
      headline: post.title,
      description,
      mainEntityOfPage: canonical,
      datePublished: post.published_at,
      dateModified: post.updated_at || post.published_at,
      author: { '@type': post.author_name ? 'Person' : 'Organization', name: post.author_name || 'تحریریه آزمونیک' },
      publisher: { '@type': 'Organization', name: 'آزمونیک', url: SITE },
    };
    if (post.og_image_url) schema.image = [post.og_image_url];
    const script = document.createElement('script');
    script.id = 'azmoonik-blog-structured-data';
    script.type = 'application/ld+json';
    script.textContent = JSON.stringify(schema).replace(/</g, '\\u003c');
    document.head.appendChild(script);
  }
}

const BlogPage: React.FC = () => {
  const { slug } = useParams<{ slug: string }>();
  const navigate = useNavigate();
  const isArticle = Boolean(slug);
  const [posts, setPosts] = useState<PublicPost[]>([]);
  const [categories, setCategories] = useState<Category[]>([]);
  const [post, setPost] = useState<PublicPost | null>(null);
  const [relatedPosts, setRelatedPosts] = useState<PublicPost[]>([]);
  const [searchTerm, setSearchTerm] = useState('');
  const [debouncedSearch, setDebouncedSearch] = useState('');
  const [activeCategory, setActiveCategory] = useState('');
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [copyDone, setCopyDone] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => { setDebouncedSearch(searchTerm.trim()); setPage(1); }, 300);
    return () => window.clearTimeout(timer);
  }, [searchTerm]);

  useEffect(() => {
    if (isArticle) return;
    const controller = new AbortController();
    contentService.getPublicCategories(controller.signal).then((response) => {
      setCategories(response.data?.data?.categories || []);
    }).catch(() => {});
    return () => controller.abort();
  }, [isArticle]);

  useEffect(() => {
    if (isArticle) return;
    const controller = new AbortController();
    setLoading(true); setError('');
    contentService.getPublicPosts({ q: debouncedSearch || undefined, category: activeCategory || undefined, page, limit: 9 }, controller.signal)
      .then((response) => {
        const data = response.data?.data || {};
        setPosts(Array.isArray(data.posts) ? data.posts : []);
        setTotal(Number(data.total || 0));
        setHasMore(Boolean(data.has_more));
      })
      .catch((requestError: any) => {
        if (requestError?.code === 'ERR_CANCELED') return;
        setError(requestError?.response?.data?.message || 'اتصال به وبلاگ برقرار نشد. لطفاً دوباره تلاش کنید.');
        setPosts([]);
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [isArticle, debouncedSearch, activeCategory, page, reloadKey]);

  useEffect(() => {
    if (!isArticle || !slug) { setPost(null); setRelatedPosts([]); return; }
    const controller = new AbortController();
    setLoading(true); setError(''); setPost(null); setRelatedPosts([]);
    contentService.getPublicPost(slug, controller.signal)
      .then(async (response) => {
        const data = response.data?.data || {};
        if (data.redirectTo) {
          navigate(data.redirectTo, { replace: true });
          return;
        }
        if (!data.post) throw new Error('این مقاله منتشر نشده یا وجود ندارد.');
        setPost(data.post as PublicPost);
      })
      .catch((requestError: any) => {
        if (requestError?.code === 'ERR_CANCELED') return;
        setError(requestError?.response?.status === 404 ? 'این مقاله پیدا نشد یا دیگر منتشر نیست.' : requestError?.response?.data?.message || 'دریافت مقاله با مشکل روبه‌رو شد.');
      })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [isArticle, slug, navigate]);

  useEffect(() => {
    if (!isArticle || !post?.category) return;
    const controller = new AbortController();
    contentService.getPublicPosts({ category: post.category, limit: 5 }, controller.signal)
      .then((response) => setRelatedPosts((response.data?.data?.posts || []).filter((item: PublicPost) => String(item.id) !== String(post.id)).slice(0, 3)))
      .catch(() => setRelatedPosts([]));
    return () => controller.abort();
  }, [isArticle, post?.category, post?.id]);

  useEffect(() => {
    updateHead(post, isArticle, slug);
  }, [post, isArticle, slug]);

  const featured = useMemo(() => !activeCategory && !debouncedSearch && page === 1 ? posts[0] : null, [activeCategory, debouncedSearch, page, posts]);
  const cardPosts = featured ? posts.filter((item) => String(item.id) !== String(featured.id)) : posts;

  const copyArticleLink = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopyDone(true);
      window.setTimeout(() => setCopyDone(false), 1800);
    } catch (_) { setError('کپی پیوند در این مرورگر ممکن نیست.'); }
  };

  return (
    <PublicSiteLayout>
      {!isArticle ? (
        <main id="main-content" className="az-content-page azp-blog-page">
          <div className="az-public-container">
            <nav className="azp-breadcrumb" aria-label="مسیر صفحه"><Link to="/">خانه</Link><span aria-hidden="true">/</span><span>وبلاگ</span></nav>
            <header className="azp-blog-heading azp-cms-blog-heading">
              <div><span className="azp-eyebrow azp-eyebrow--soft"><FiBookOpen aria-hidden="true" /> مجله آزمونیک</span><h1>یادگیری بهتر، <em>قدم‌به‌قدم</em></h1><p>راهنماهای کاربردی درباره مطالعه، آزمون و تجربه یادگیری؛ از تحریریه آزمونیک.</p></div>
              <label className="azp-blog-search"><FiSearch aria-hidden="true" /><input type="search" value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="جست‌وجو در مقاله‌های منتشرشده" aria-label="جست‌وجو در مقاله‌های وبلاگ" />{searchTerm && <button type="button" onClick={() => setSearchTerm('')} aria-label="پاک کردن جست‌وجو"><FiX /></button>}</label>
            </header>

            {featured && <section className="azp-featured-post azp-cms-featured" aria-labelledby="featured-post-title">
              <div className="azp-featured-post__art azp-cms-featured-art" aria-hidden="true">{featured.og_image_url ? <img src={featured.og_image_url} alt="" loading="lazy" /> : <div className="azp-featured-post__art-orbit"><span><FiBookOpen /></span></div>}<div className="azp-featured-post__art-label">مجله آزمونیک</div></div>
              <div className="azp-featured-post__copy"><span className="azp-post-category">پیشنهاد تحریریه <i /> {featured.category}</span><h2 id="featured-post-title"><Link to={`/blog/${encodeURIComponent(featured.slug)}`}>{featured.title}</Link></h2><p>{featured.excerpt}</p><div className="azp-post-meta"><span><FiClock aria-hidden="true" /> {faDigits(featured.read_time || 1)} دقیقه مطالعه</span><span>{featured.published_at ? dateFa(featured.published_at) : 'تحریریه آزمونیک'}</span></div><Link to={`/blog/${encodeURIComponent(featured.slug)}`} className="azp-text-link">خواندن مقاله <FiArrowLeft aria-hidden="true" /></Link></div>
            </section>}

            <section className="azp-blog-list" aria-labelledby="blog-list-title">
              <div className="azp-blog-list__top"><div><span className="azp-eyebrow azp-eyebrow--soft">مقاله‌های منتشرشده</span><h2 id="blog-list-title">مطالب وبلاگ</h2></div><span className="azp-blog-count">{faDigits(total)} مقاله</span></div>
              <div className="azp-blog-categories" role="group" aria-label="دسته‌بندی مقاله‌ها"><button type="button" className={!activeCategory ? 'is-active' : undefined} aria-pressed={!activeCategory} onClick={() => { setPage(1); setActiveCategory(''); }}>همه</button>{categories.map((item) => <button type="button" key={item.category} className={activeCategory === item.category ? 'is-active' : undefined} aria-pressed={activeCategory === item.category} onClick={() => { setPage(1); setActiveCategory(item.category); }}>{item.category}<small>{faDigits(item.posts_count)}</small></button>)}</div>

              {loading ? <div className="azp-blog-state" role="status"><span className="azp-state-spinner" /><strong>در حال دریافت مقاله‌های منتشرشده…</strong></div> : error ? <div className="azp-blog-empty"><span><FiSearch aria-hidden="true" /></span><h3>دریافت وبلاگ ممکن نشد</h3><p>{error}</p><button type="button" onClick={() => setReloadKey((value) => value + 1)}>تلاش دوباره</button></div> : cardPosts.length ? <div className="azp-blog-grid azp-cms-blog-grid">{cardPosts.map((item) => <article className="azp-blog-card" key={item.id}><Link className="azp-blog-card__art azp-cms-card-art" to={`/blog/${encodeURIComponent(item.slug)}`} aria-label={`خواندن مقاله ${item.title}`}>{item.og_image_url ? <img src={item.og_image_url} alt={item.og_image_alt || ''} loading="lazy" /> : <span className="azp-blog-card__art-icon"><FiFileText /></span>}<span className="azp-blog-card__art-category">{item.category}</span></Link><div className="azp-blog-card__body"><span className="azp-post-category">{item.category}</span><h3><Link to={`/blog/${encodeURIComponent(item.slug)}`}>{item.title}</Link></h3><p>{item.excerpt}</p><div className="azp-post-meta azp-card-meta"><span><FiClock aria-hidden="true" /> {faDigits(item.read_time || 1)} دقیقه</span><span>{dateFa(item.published_at)}</span></div><div className="azp-blog-card__bottom"><span><FiCalendar aria-hidden="true" /> {dateFa(item.published_at)}</span><Link to={`/blog/${encodeURIComponent(item.slug)}`} aria-label={`ادامه مطلب: ${item.title}`}>ادامه مطلب <FiArrowLeft aria-hidden="true" /></Link></div></div></article>)}</div> : <div className="azp-blog-empty"><span><FiBookOpen aria-hidden="true" /></span><h3>{total === 0 && !activeCategory && !debouncedSearch ? 'مقاله‌ای برای نمایش منتشر نشده است' : 'مقاله‌ای پیدا نشد'}</h3><p>{total === 0 && !activeCategory && !debouncedSearch ? 'به‌زودی مقاله‌های تحریریه آزمونیک در همین صفحه منتشر می‌شوند.' : 'جست‌وجو یا دسته‌بندی دیگری را امتحان کنید.'}</p>{(activeCategory || debouncedSearch) && <button type="button" onClick={() => { setSearchTerm(''); setActiveCategory(''); setPage(1); }}>نمایش همه مقاله‌ها</button>}</div>}

              {!loading && !error && total > 0 && <div className="azp-blog-pagination"><button type="button" disabled={page <= 1} onClick={() => setPage((value) => Math.max(1, value - 1))}><FiChevronRight /> قبلی</button><span>صفحه {faDigits(page)}</span><button type="button" disabled={!hasMore} onClick={() => setPage((value) => value + 1)}>مقاله‌های بیشتر <FiChevronLeft /></button></div>}
            </section>
            <section className="azp-blog-contact"><div><span className="azp-eyebrow azp-eyebrow--inverse">راهنمای استفاده</span><h2>پرسشی درباره آزمونیک دارید؟</h2><p>پاسخ سؤال‌های رایج را در صفحه پرسش‌های متداول پیدا کنید.</p></div><Link to="/faq" className="azp-button azp-button--light">رفتن به پرسش‌های متداول <FiArrowLeft aria-hidden="true" /></Link></section>
          </div>
        </main>
      ) : (
        <main id="main-content" className="az-content-page azp-article-page">
          <div className="az-public-container">
            <nav className="azp-breadcrumb" aria-label="مسیر صفحه"><Link to="/">خانه</Link><span aria-hidden="true">/</span><Link to="/blog">وبلاگ</Link>{post && <><span aria-hidden="true">/</span><span>{post.title}</span></>}</nav>
            {loading ? <div className="azp-article-state"><span className="azp-state-spinner" /><strong>در حال دریافت مقاله…</strong></div> : error || !post ? <div className="azp-article-not-found"><span><FiFileText /></span><h1>مقاله در دسترس نیست</h1><p>{error || 'این مقاله پیدا نشد یا دیگر منتشر نیست.'}</p><Link to="/blog" className="azp-button">بازگشت به وبلاگ <FiArrowLeft /></Link></div> : <>
              <article className="azp-article">
                <header className="azp-article__header"><span className="azp-post-category">{post.category}</span><h1>{post.title}</h1>{post.excerpt && <p className="azp-article__lead">{post.excerpt}</p>}<div className="azp-article__meta"><span><FiClock /> {faDigits(post.read_time || 1)} دقیقه مطالعه</span>{post.published_at && <span><FiCalendar /> {dateFa(post.published_at)}</span>}<span>{post.author_name || 'تحریریه آزمونیک'}</span><button type="button" onClick={copyArticleLink}><FiShare2 /> {copyDone ? 'پیوند کپی شد' : 'اشتراک‌گذاری'}</button></div></header>
                {post.og_image_url && <figure className="azp-article__cover"><img src={post.og_image_url} alt={post.og_image_alt || post.title} loading="eager" /><figcaption>{post.og_image_alt || post.title}</figcaption></figure>}
                <div className="azp-article__layout"><div className="azp-article__body">{renderMarkdown(post.content_markdown)}</div><aside className="azp-article__aside"><div><span><FiBookOpen /></span><strong>مجله آزمونیک</strong><p>راهنماهای کاربردی برای مطالعه، آزمون و یادگیری.</p><Link to="/blog">همه مقاله‌ها <FiArrowLeft /></Link></div><div><span><FiHelpCircle /></span><strong>پرسشی دارید؟</strong><p>پاسخ‌های پرتکرار درباره استفاده از آزمونیک.</p><Link to="/faq">مشاهده پرسش‌های متداول <FiArrowLeft /></Link></div></aside></div>
                <footer className="azp-article__footer"><Link to="/blog"><FiArrowLeft /> بازگشت به وبلاگ</Link><button type="button" onClick={copyArticleLink}><FiLink /> {copyDone ? 'پیوند کپی شد' : 'کپی پیوند مقاله'}</button></footer>
              </article>
              {relatedPosts.length > 0 && <section className="azp-article-related"><div className="azp-blog-list__top"><div><span className="azp-eyebrow azp-eyebrow--soft">ادامه مطالعه</span><h2>مقاله‌های مرتبط</h2></div><Link to="/blog" className="azp-text-link">همه مقاله‌ها <FiArrowLeft /></Link></div><div className="azp-related-list">{relatedPosts.map((related) => <Link key={related.id} to={`/blog/${encodeURIComponent(related.slug)}`}><span>{related.category}</span><strong>{related.title}</strong><small><FiClock /> {faDigits(related.read_time || 1)} دقیقه <FiArrowLeft /></small></Link>)}</div></section>}
            </>}
          </div>
        </main>
      )}
    </PublicSiteLayout>
  );
};

export default BlogPage;
