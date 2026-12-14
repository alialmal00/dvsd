const SITE_ORIGIN = 'https://azmoonik.ir';

function plainText(value, max = 200000) {
  return String(value == null ? '' : value)
    .replace(/\u0000/g, ' ')
    .replace(/[\u0001-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .trim()
    .slice(0, max);
}

function escapeHtml(value) {
  return String(value == null ? '' : value)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function normalizeWords(value) {
  return plainText(value, 200000)
    .toLocaleLowerCase('fa')
    .replace(/[\u200c\u200d\u200e\u200f\u0640]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function slugify(value) {
  return plainText(value, 500)
    .normalize('NFKC')
    .toLocaleLowerCase('fa')
    .replace(/[\u200c\u200d\u200e\u200f\u0640]/g, ' ')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 240)
    .replace(/-+$/g, '');
}

function safeUrl(value, { image = false } = {}) {
  const raw = String(value || '').trim();
  if (!raw || raw.length > 2000 || /[\u0000-\u0020<>"'`]/.test(raw)) return null;
  if (raw.startsWith('#')) return raw;
  if (raw.startsWith('/') && !raw.startsWith('//')) return raw;
  try {
    const url = new URL(raw);
    if (!['http:', 'https:'].includes(url.protocol)) return null;
    if (image && url.protocol !== 'https:') return null;
    return url.toString();
  } catch (_) {
    return null;
  }
}

function inlineMarkdown(source) {
  const text = String(source || '');
  const tokenPattern = /(!?)\[([^\]]{0,500})\]\(([^\s)]+)(?:\s+"([^"]{0,240})")?\)|\*\*([^*\n]+)\*\*|__([^_\n]+)__|`([^`\n]+)`|\*([^*\n]+)\*|_([^_\n]+)_/g;
  let out = '';
  let cursor = 0;
  let match;
  while ((match = tokenPattern.exec(text))) {
    out += escapeHtml(text.slice(cursor, match.index));
    if (match[1] === '!') {
      const src = safeUrl(match[3], { image: true });
      const alt = plainText(match[2], 240);
      if (src && alt) out += `<img src="${escapeHtml(src)}" alt="${escapeHtml(alt)}" loading="lazy" decoding="async">`;
      else out += escapeHtml(match[2]);
    } else if (match[2] !== undefined && match[3] !== undefined) {
      const href = safeUrl(match[3]);
      const label = escapeHtml(match[2]);
      if (href) {
        let external = false;
        try { external = new URL(href, SITE_ORIGIN).hostname !== new URL(SITE_ORIGIN).hostname; } catch (_) {}
        const rel = external ? ' rel="nofollow noopener noreferrer" target="_blank"' : '';
        out += `<a href="${escapeHtml(href)}"${rel}>${label}</a>`;
      } else out += label;
    } else if (match[5] !== undefined || match[6] !== undefined) {
      out += `<strong>${escapeHtml(match[5] ?? match[6])}</strong>`;
    } else if (match[7] !== undefined) {
      out += `<code>${escapeHtml(match[7])}</code>`;
    } else {
      out += `<em>${escapeHtml(match[8] ?? match[9] ?? '')}</em>`;
    }
    cursor = tokenPattern.lastIndex;
  }
  out += escapeHtml(text.slice(cursor));
  return out.replace(/\n/g, '<br>');
}

function markdownToHtml(markdown) {
  const source = String(markdown || '').replace(/\r\n?/g, '\n').slice(0, 250000);
  const lines = source.split('\n');
  const html = [];
  const usedIds = new Set();
  let paragraph = [];
  let list = null;
  let quote = [];
  let code = null;

  const flushParagraph = () => {
    if (!paragraph.length) return;
    html.push(`<p>${inlineMarkdown(paragraph.join(' ').trim())}</p>`);
    paragraph = [];
  };
  const flushList = () => {
    if (!list) return;
    html.push(`<${list.type}>${list.items.map((item) => `<li>${inlineMarkdown(item)}</li>`).join('')}</${list.type}>`);
    list = null;
  };
  const flushQuote = () => {
    if (!quote.length) return;
    html.push(`<blockquote><p>${inlineMarkdown(quote.join(' '))}</p></blockquote>`);
    quote = [];
  };
  const flushCode = () => {
    if (!code) return;
    const cls = code.language ? ` class="language-${escapeHtml(code.language.slice(0, 30))}"` : '';
    html.push(`<pre><code${cls}>${escapeHtml(code.lines.join('\n'))}</code></pre>`);
    code = null;
  };
  const flushTextBlocks = () => { flushParagraph(); flushList(); flushQuote(); };

  for (const line of lines) {
    const fence = line.match(/^\s*```\s*([\w+-]{0,30})\s*$/);
    if (fence) {
      flushTextBlocks();
      if (code) flushCode();
      else code = { language: fence[1] || '', lines: [] };
      continue;
    }
    if (code) { code.lines.push(line); continue; }
    if (!line.trim()) { flushTextBlocks(); continue; }

    const heading = line.match(/^\s{0,3}(#{1,6})\s+(.+?)\s*#*\s*$/);
    if (heading) {
      flushTextBlocks();
      flushQuote();
      const level = Math.min(4, Math.max(2, heading[1].length));
      const text = heading[2].trim();
      let id = slugify(text) || `section-${html.length + 1}`;
      const base = id;
      let n = 2;
      while (usedIds.has(id)) id = `${base}-${n++}`;
      usedIds.add(id);
      html.push(`<h${level} id="${escapeHtml(id)}">${inlineMarkdown(text)}</h${level}>`);
      continue;
    }
    if (/^\s{0,3}([-*_])\1\1+\s*$/.test(line)) {
      flushTextBlocks(); flushQuote(); html.push('<hr>'); continue;
    }
    const quoteLine = line.match(/^\s{0,3}>\s?(.*)$/);
    if (quoteLine) { flushParagraph(); flushList(); quote.push(quoteLine[1]); continue; }
    flushQuote();

    const unordered = line.match(/^\s{0,3}[-*+]\s+(.+)$/);
    const ordered = line.match(/^\s{0,3}\d{1,4}[.)]\s+(.+)$/);
    if (unordered || ordered) {
      flushParagraph();
      const type = unordered ? 'ul' : 'ol';
      if (list && list.type !== type) flushList();
      if (!list) list = { type, items: [] };
      list.items.push((unordered || ordered)[1]);
      continue;
    }
    flushList();
    paragraph.push(line.trim());
  }
  flushTextBlocks();
  flushQuote();
  flushCode();
  return html.join('\n');
}

function markdownText(markdown) {
  return String(markdown || '')
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/!?(\[([^\]]*)\])\([^)]*\)/g, '$2')
    .replace(/^\s{0,3}#{1,6}\s+/gm, '')
    .replace(/^\s{0,3}>\s?/gm, '')
    .replace(/[*_`~>#|]/g, ' ')
    .replace(/<[^>]*>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function analyzeSeo(post = {}) {
  const title = plainText(post.title, 240);
  const seoTitle = plainText(post.seo_title || title, 90);
  const description = plainText(post.meta_description, 240);
  const excerpt = plainText(post.excerpt, 1000);
  const keyword = normalizeWords(post.focus_keyword || '');
  const slug = normalizeWords(post.slug || '');
  const content = String(post.content_markdown || '');
  const bodyText = normalizeWords(markdownText(content));
  const words = bodyText ? bodyText.split(' ').filter(Boolean) : [];
  const firstHundred = words.slice(0, 100).join(' ');
  const h2Count = (content.match(/^\s{0,3}##\s+/gm) || []).length;
  const internalLinks = (content.match(/\]\(\s*\/(?!\/)/g) || []).length;
  const externalLinks = (content.match(/\]\(\s*https:\/\//gi) || []).length;
  const images = content.match(/!\[([^\]]*)\]\(([^)]+)\)/g) || [];
  const imagesWithAlt = images.filter((image) => {
    const m = image.match(/^!\[([^\]]+)\]\(/);
    return Boolean(m && plainText(m[1], 240));
  }).length;
  const seoTitleLength = Array.from(seoTitle).length;
  const descriptionLength = Array.from(description).length;
  const titleKeyword = keyword && normalizeWords(seoTitle).includes(keyword);
  const descriptionKeyword = keyword && normalizeWords(description).includes(keyword);
  const slugKeyword = keyword && slug.includes(keyword);
  const introKeyword = keyword && firstHundred.includes(keyword);

  const checks = [
    { id: 'focus-keyword', label: 'کلیدواژه کانونی تعیین شده', pass: keyword.length >= 2, weight: 4, advice: 'یک عبارت مشخص و مرتبط با نیاز جست‌وجوی مخاطب تعیین کن.' },
    { id: 'title-length', label: 'عنوان سئو در بازه پیشنهادی ۳۰ تا ۶۰ نویسه است', pass: seoTitleLength >= 30 && seoTitleLength <= 60, weight: 9, advice: 'عنوان سئو را کوتاه، روشن و حدود ۳۰ تا ۶۰ نویسه نگه دار.' },
    { id: 'keyword-title', label: 'کلیدواژه در عنوان سئو آمده', pass: Boolean(titleKeyword), weight: 10, advice: 'کلیدواژه را طبیعی در عنوان سئو قرار بده.' },
    { id: 'description-length', label: 'توضیحات متا در بازه پیشنهادی است', pass: descriptionLength >= 120 && descriptionLength <= 160, weight: 9, advice: 'توضیحات متا را حدود ۱۲۰ تا ۱۶۰ نویسه بنویس.' },
    { id: 'keyword-description', label: 'کلیدواژه در توضیحات متا آمده', pass: Boolean(descriptionKeyword), weight: 7, advice: 'کلیدواژه را در توضیحات متا به‌صورت خوانا بیاور.' },
    { id: 'keyword-slug', label: 'کلیدواژه در نشانی مقاله دیده می‌شود', pass: Boolean(slugKeyword), weight: 6, advice: 'در صورت طبیعی بودن، بخشی از کلیدواژه را در اسلاگ بیاور.' },
    { id: 'content-depth', label: 'محتوا عمق کافی دارد (حداقل ۶۰۰ واژه)', pass: words.length >= 600, weight: 10, advice: 'موضوع را کامل پاسخ بده؛ طول بیشتر به‌تنهایی رتبه بهتر را تضمین نمی‌کند.' },
    { id: 'subheadings', label: 'محتوا دست‌کم دو زیرعنوان H2 دارد', pass: h2Count >= 2, weight: 8, advice: 'مقاله را با دو یا چند زیرعنوان روشن بخش‌بندی کن.' },
    { id: 'intro-keyword', label: 'کلیدواژه در ابتدای متن آمده', pass: Boolean(introKeyword), weight: 7, advice: 'موضوع و کلیدواژه را در ابتدای مقاله، طبیعی معرفی کن.' },
    { id: 'internal-links', label: 'حداقل یک پیوند داخلی وجود دارد', pass: internalLinks >= 1, weight: 6, advice: 'به یک صفحه مرتبط داخل آزمونیک پیوند بده.' },
    { id: 'external-links', label: 'منبع معتبر بیرونی در محتوا ارجاع شده', pass: externalLinks >= 1, weight: 5, advice: 'برای ادعاهای factual، در صورت نیاز به منبع معتبر بیرونی ارجاع بده.' },
    { id: 'image-alt', label: 'تصاویر دارای متن جایگزین هستند', pass: images.length === 0 || imagesWithAlt === images.length, weight: 5, advice: 'برای هر تصویر، متن جایگزین دقیق و توصیفی بنویس.' },
    { id: 'excerpt', label: 'خلاصه مقاله برای فهرست و اشتراک‌گذاری آماده است', pass: Array.from(excerpt).length >= 80, weight: 5, advice: 'یک خلاصه جذاب و روشن با دست‌کم ۸۰ نویسه بنویس.' },
    { id: 'canonical', label: 'نشانی canonical مشخص است', pass: Boolean(String(post.canonical_url || '').trim()), weight: 5, advice: 'canonical پیش‌فرض صفحه را بررسی یا نشانی اصلی را مشخص کن.' },
    { id: 'social-preview', label: 'عنوان و توضیح اشتراک‌گذاری تکمیل است', pass: Boolean(String(post.og_title || '').trim() && String(post.og_description || '').trim()), weight: 4, advice: 'عنوان و توضیح Open Graph را برای شبکه‌های اجتماعی کامل کن.' },
  ];
  const score = Math.max(0, Math.min(100, checks.reduce((sum, check) => sum + (check.pass ? check.weight : 0), 0)));
  return {
    score,
    word_count: words.length,
    read_time: Math.max(1, Math.ceil(words.length / 200)),
    h2_count: h2Count,
    checks: checks.map(({ id, label, pass, weight, advice }) => ({ id, label, pass, weight, advice })),
  };
}

function canonicalize(value, slug) {
  const raw = String(value || '').trim();
  if (!raw) return `${SITE_ORIGIN}/blog/${encodeURIComponent(String(slug || ''))}`;
  if (raw.startsWith('//') || /[\u0000-\u0020<>"'`]/.test(raw)) return null;
  try {
    const url = raw.startsWith('/') ? new URL(raw, SITE_ORIGIN) : new URL(raw);
    const host = url.hostname.toLowerCase();
    if (url.protocol !== 'https:' || !(host === 'azmoonik.ir' || host.endsWith('.azmoonik.ir'))) return null;
    url.hash = '';
    return url.toString();
  } catch (_) {
    return null;
  }
}

module.exports = {
  SITE_ORIGIN,
  plainText,
  escapeHtml,
  normalizeWords,
  slugify,
  safeUrl,
  markdownToHtml,
  markdownText,
  analyzeSeo,
  canonicalize,
};
