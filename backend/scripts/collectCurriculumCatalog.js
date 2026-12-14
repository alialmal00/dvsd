#!/usr/bin/env node
// یک‌بار فهرست رسمی عنوان کتاب‌ها را از chap.sch.ir می‌گیرد و با فهرست فصل‌های ذخیره‌شده ادغام می‌کند.
// PDF کتاب را دانلود نمی‌کند.

const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');

const DATA_DIR = path.join(__dirname, '..', 'data');
const TOC_PATH = path.join(DATA_DIR, 'public-toc.json');
const OUT_PATH = path.join(DATA_DIR, 'curriculum-catalog.json');

const GRADE_PAGES = {
  7: 'http://www.chap.sch.ir/category/%D8%AF%D9%88%D8%B1%D9%87/%D8%AF%D9%88%D8%B1%D9%87-%D8%A7%D9%88%D9%84-%D9%85%D8%AA%D9%88%D8%B3%D8%B7%D9%87-%D8%AC%D8%AF%DB%8C%D8%AF/%D9%BE%D8%A7%DB%8C%D9%87-%D9%87%D9%81%D8%AA%D9%85',
};

function fetchText(url) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https') ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'AzmoonikCatalog/1.0' } }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        return fetchText(res.headers.location).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        return reject(new Error('HTTP ' + res.statusCode + ' ' + url));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    });
    req.on('error', reject);
    req.setTimeout(20000, () => { req.destroy(); reject(new Error('timeout')); });
  });
}

function parseChapBooks(html, grade) {
  const books = [];
  const re = /<a href="[^"]*\/books\/(\d+)"[^>]*>\s*([^<]+)\s*<\/a>[\s\S]{0,200}?کد کتاب:\s*<br>\s*(\d+)/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    books.push({
      grade,
      chap_id: m[1],
      title: m[2].replace(/\s+/g, ' ').trim(),
      code: m[3],
      source: 'chap.sch.ir',
    });
  }
  return books;
}

function normalizeChapters(raw) {
  return (raw || []).map((ch, i) => {
    if (typeof ch === 'string') return { chapter_number: i + 1, title: ch, topics: [] };
    return {
      chapter_number: ch.chapter_number || i + 1,
      title: ch.title,
      topics: (ch.topics || []).map((t) => (typeof t === 'string' ? { title: t } : t)),
    };
  });
}

async function main() {
  const toc = JSON.parse(fs.readFileSync(TOC_PATH, 'utf8'));
  const official = [];
  for (const [grade, url] of Object.entries(GRADE_PAGES)) {
    try {
      const html = await fetchText(url);
      official.push(...parseChapBooks(html, Number(grade)));
      console.log('chap.sch.ir پایه', grade, '→', official.filter((b) => b.grade === Number(grade)).length, 'عنوان کتاب');
    } catch (e) {
      console.warn('نتوانست صفحه رسمی پایه', grade, 'را بگیرد:', e.message);
    }
  }

  const catalog = {
    collected_at: new Date().toISOString(),
    kind: 'outline_only',
    official_books: official,
    books: toc.books.map((b) => ({
      grade: b.grade,
      subject: b.subject,
      track: b.track || null,
      chapters: normalizeChapters(b.chapters),
    })),
  };
  fs.mkdirSync(DATA_DIR, { recursive: true });
  fs.writeFileSync(OUT_PATH, JSON.stringify(catalog, null, 2), 'utf8');
  console.log('نوشته شد:', OUT_PATH);
  console.log('تعداد کتاب با فهرست فصل:', catalog.books.length);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
