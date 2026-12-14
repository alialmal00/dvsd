const test = require('node:test');
const assert = require('node:assert/strict');
const seo = require('../services/contentSeoService');

test('slugify supports Persian and produces a stable URL segment', () => {
  assert.equal(seo.slugify('راهنمای ساخت آزمون آنلاین'), 'راهنمای-ساخت-آزمون-آنلاین');
  assert.equal(seo.slugify('  SEO: On-page / basics  '), 'seo-on-page-basics');
});

test('markdown conversion escapes raw HTML and rejects executable links', () => {
  const html = seo.markdownToHtml([
    '# عنوان امن',
    '',
    '<script>alert(1)</script>',
    '',
    '[پیوند نامعتبر](javascript:alert(1))',
    '',
    '[منبع بیرونی](https://example.org/source)',
  ].join('\n'));
  assert.match(html, /&lt;script&gt;alert\(1\)&lt;\/script&gt;/);
  assert.doesNotMatch(html, /<script/i);
  assert.doesNotMatch(html, /href="javascript:/i);
  assert.match(html, /rel="nofollow noopener noreferrer"/);
});

test('canonical URLs are forced to HTTPS on the Azmoonik domain', () => {
  assert.equal(seo.canonicalize('', 'آزمون-آنلاین'), 'https://azmoonik.ir/blog/%D8%A2%D8%B2%D9%85%D9%88%D9%86-%D8%A2%D9%86%D9%84%D8%A7%DB%8C%D9%86');
  assert.equal(seo.canonicalize('http://azmoonik.ir/blog/post', 'post'), null);
  assert.equal(seo.canonicalize('https://example.org/blog/post', 'post'), null);
  assert.equal(seo.canonicalize('/blog/post', 'post'), 'https://azmoonik.ir/blog/post');
});

test('on-page analysis returns stable weighted checks and content metrics', () => {
  const analysis = seo.analyzeSeo({
    title: 'راهنمای ساخت آزمون آنلاین برای معلمان',
    slug: 'ساخت-آزمون-آنلاین',
    seo_title: 'راهنمای ساخت آزمون آنلاین برای معلمان',
    meta_description: 'ساخت آزمون آنلاین را با نکته‌های کاربردی و روش‌های روشن برای معلمان بیاموزید. در این راهنما، برنامه‌ریزی، طراحی پرسش و بازبینی پاسخ‌ها را مرور می‌کنیم.',
    excerpt: 'در این راهنمای کاربردی، روش ساخت آزمون آنلاین و مرور بهتر برای کلاس را با نکته‌های روشن و مرحله‌به‌مرحله بررسی می‌کنیم.',
    focus_keyword: 'آزمون آنلاین',
    canonical_url: 'https://azmoonik.ir/blog/ساخت-آزمون-آنلاین',
    og_title: 'راهنمای ساخت آزمون آنلاین',
    og_description: 'نکته‌های کاربردی برای ساخت آزمون آنلاین',
    content_markdown: 'آزمون آنلاین برای معلمان\n\n## طراحی پرسش\n\n' + ('تمرین یادگیری آزمون کلاس معلم دانش‌آموز. '.repeat(150)) + '\n\n## مرور پاسخ\n\n[راهنمای آزمون](/blog/guide) [منبع](https://example.org)',
  });
  assert.equal(analysis.score, 100);
  assert.ok(analysis.word_count > 600);
  assert.ok(analysis.read_time >= 1);
  assert.ok(analysis.checks.every((check) => Number.isFinite(check.weight)));
  assert.equal(analysis.checks.reduce((sum, check) => sum + check.weight, 0), 100);
});
