import jsPDF from 'jspdf';
import html2canvas from 'html2canvas';
import 'katex/dist/katex.min.css';
import { renderLatexHtml, escapeHtml } from '../utils/renderLatex';
import { buildExamDocxBlob } from './examPaperDocx';
import { figureSvgMarkup, figureTableData } from './examPaperFigures';

export type PaperKind = 'questions' | 'answers' | 'offline';
export type PaperFormat = 'pdf' | 'doc';

export interface ExamPaperMeta {
  title?: string;
  subject?: string;
  grade?: string;
  className?: string;
  school?: string;
  studentName?: string;
  designer?: string;
  durationMin?: number | string;
  date?: string;
}

const TYPE_ORDER: Record<string, number> = { tf: 1, mcq: 2, fitb: 3, short: 4 };
const TYPE_FA: Record<string, string> = {
  tf: 'درست / نادرست',
  mcq: 'چهارگزینه‌ای',
  fitb: 'جای‌خالی',
  short: 'پاسخ‌کوتاه / تشریحی',
};
const ORD = ['اول', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم'];
const LETTERS = ['الف', 'ب', 'ج', 'د', 'هـ', 'و'];

export function faNum(n: number | string) {
  return String(n).replace(/\./g, '٫').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

function fileSafe(name: string) {
  return String(name || 'آزمون').replace(/[\\/:*?"<>|]+/g, ' ').trim().slice(0, 60);
}

function asQuestions(raw: any): any[] {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw;
  if (Array.isArray(raw.questions)) return raw.questions;
  if (raw.exam && Array.isArray(raw.exam.questions)) return raw.exam.questions;
  return [];
}

function sortQuestions(questions: any[]) {
  return questions.slice().sort((a, b) => {
    const ta = TYPE_ORDER[a.type] || 9;
    const tb = TYPE_ORDER[b.type] || 9;
    if (ta !== tb) return ta - tb;
    return Number(a.difficulty || 3) - Number(b.difficulty || 3);
  });
}

function pointsOf(q: any) {
  const p = Number(q.points);
  return Number.isFinite(p) && p > 0 ? p : 1;
}

function totalPoints(qs: any[]) {
  const s = qs.reduce((a, q) => a + pointsOf(q), 0);
  return Math.round(s * 10) / 10;
}

function correctText(q: any) {
  if (q.type === 'mcq' || q.type === 'tf') {
    const opt = (q.options || []).find((o: any) => o && o.is_correct);
    if (opt) {
      const idx = (q.options || []).indexOf(opt);
      const letter = LETTERS[idx] || '';
      return letter ? `${letter}) ${opt.text || ''}` : String(opt.text || '');
    }
  }
  return String(q.correct_answer || '').trim();
}

function kindTitle(kind: PaperKind) {
  return kind === 'answers' ? 'پاسخ‌نامه' : (kind === 'offline' ? 'برگه آزمون' : 'دفترچه سؤال');
}

function dots(value: string) {
  const v = String(value || '').trim();
  return v || '........................';
}

function figureHtml(figure: any): string {
  if (!figure || typeof figure !== 'object') return '';
  const table = figureTableData(figure);
  if (table) {
    const cols = Math.max(table.headers.length, ...table.rows.map((r: any) => (Array.isArray(r) ? r.length : 0)), 1);
    const cap = table.title ? `<div class="fig-cap">${escapeHtml(table.title)}</div>` : '';
    const thead = table.headers.length
      ? `<tr>${Array.from({ length: cols }, (_, i) => `<th>${escapeHtml(table.headers[i] || '')}</th>`).join('')}</tr>`
      : '';
    const tbody = table.rows.map((r: any) =>
      `<tr>${Array.from({ length: cols }, (_, j) => `<td>${escapeHtml(String((r || [])[j] ?? ''))}</td>`).join('')}</tr>`,
    ).join('');
    return `<div class="fig">${cap}<table class="fig-table">${thead}${tbody}</table></div>`;
  }
  const drawn = figureSvgMarkup(figure);
  if (!drawn) return '';
  const cap = drawn.title ? `<div class="fig-cap">${escapeHtml(drawn.title)}</div>` : '';
  return `<div class="fig">${cap}${drawn.svg}</div>`;
}

function writingBox(lines: number, minMm: number) {
  const rows = Array.from({ length: Math.max(3, lines) }, () => '<div class="line"></div>').join('');
  return `<div class="write-label">محل پاسخ</div><div class="writebox" style="min-height:${minMm}mm">${rows}</div>`;
}

function optionsHtml(q: any) {
  if (q.type === 'tf') {
    return `<table class="opts"><tr><td>○ درست</td><td>○ نادرست</td></tr></table>`;
  }
  if (q.type !== 'mcq' || !Array.isArray(q.options)) return '';
  const items = q.options.map((o: any, i: number) => ({
    html: `<span class="bub">○</span> ${LETTERS[i] || ''} ) ${renderLatexHtml(o.text || '')}`,
    len: String(o.text || '').length,
  }));
  const twoCol = items.length >= 2 && items.every((it) => it.len < 42);
  if (twoCol) {
    let rows = '';
    for (let i = 0; i < items.length; i += 2) {
      rows += `<tr><td>${items[i].html}</td><td>${items[i + 1] ? items[i + 1].html : ''}</td></tr>`;
    }
    return `<table class="opts">${rows}</table>`;
  }
  return `<div class="opts-stack">${items.map((it) => `<div class="opt">${it.html}</div>`).join('')}</div>`;
}

function baramHtml(pts: number | string) {
  return `<td class="baram"><div class="baram-lab">بارم</div><div class="baram-num">${faNum(pts)}</div></td>`;
}

function earnedHtml() {
  return `<td class="earned"><div class="earned-lab">نمره</div><div class="earned-box"></div></td>`;
}

function questionHtml(q: any, kind: PaperKind) {
  const nFa = faNum(q._n || 1);
  const pts = pointsOf(q);
  const prompt = renderLatexHtml(q.prompt || '');
  const fig = figureHtml(q.figure);

  if (kind === 'answers') {
    const ans = renderLatexHtml(correctText(q) || '—');
    const why = String(q.explanation || q.solution_steps || '').trim();
    const whyHtml = why ? `<div class="why"><b>توضیح کوتاه:</b> ${renderLatexHtml(why)}</div>` : '';
    return `<div class="q">
      <table class="qtbl"><tr>
        <td class="qmain">
          <div class="stem"><span class="qno">پاسخ سؤال ${nFa}</span></div>
          <div class="q-body">${ans}</div>${whyHtml}${fig}
        </td>
        ${baramHtml(pts)}
      </tr></table>
    </div>`;
  }

  const sec = q._section
    ? `<div class="sec">بخش ${ORD[(q._secNo || 1) - 1] || faNum(q._secNo)} — ${q._section}</div>`
    : '';

  let extra = fig;
  if (q.type === 'mcq' || q.type === 'tf') extra += optionsHtml(q);
  else if (q.type === 'fitb') extra += writingBox(kind === 'offline' ? 5 : 3, kind === 'offline' ? 28 : 16);
  else {
    const score = pointsOf(q);
    const nLines = kind === 'offline' ? Math.max(10, Math.min(16, 7 + score * 2)) : 4;
    const minMm = kind === 'offline' ? Math.max(48, score * 16) : 22;
    extra += writingBox(nLines, minMm);
  }

  return `${sec}<div class="q">
    <table class="qtbl">
      <tr>
        <td class="qmain">
          <div class="stem"><span class="qno">${nFa}.</span><span class="prompt">${prompt}</span></div>
          ${extra}
        </td>
        ${baramHtml(pts)}
        ${kind === 'offline' ? earnedHtml() : ''}
      </tr>
    </table>
  </div>`;
}

function paperCss() {
  return `
    * { box-sizing: border-box; }
    body { margin: 0; background: #fff; color: #000; font-family: Vazirmatn, Tahoma, sans-serif; }
    .sheet {
      width: 210mm; height: 297mm; padding: 8mm 9mm 10mm;
      background: #fff; color: #000; position: relative; overflow: hidden;
    }
    .frame {
      border: 2.5px double #000; height: 100%; padding: 5mm 5.5mm 9mm;
      position: relative;
    }
    .banner { width: 100%; border-collapse: collapse; margin-bottom: 3mm; }
    .banner td { border: 2px double #000; vertical-align: middle; }
    .banner-title { text-align: center; padding: 4mm 3mm; }
    .kind { font-size: 16px; font-weight: 800; margin: 0 0 2px; }
    .exam-title { font-size: 13.5px; margin: 0; }
    .score-cell { width: 28mm; text-align: center; padding: 3mm 2mm; }
    .score-lab { font-size: 11px; font-weight: 800; }
    .score-empty { height: 14mm; }
    .score-den { font-size: 12px; font-weight: 700; }
    .info { width: 100%; border-collapse: collapse; margin-bottom: 3mm; }
    .info td { border: 1px solid #000; padding: 3.2mm 3mm; font-size: 11.5px; width: 50%; }
    .lbl { font-weight: 800; }
    .guide { border: 1px solid #000; padding: 2.4mm 3mm; font-size: 10.5px; line-height: 1.7; margin-bottom: 3.5mm; }
    .sec {
      text-align: center; font-size: 12.5px; font-weight: 800;
      border-top: 2px double #000; border-bottom: 1px solid #000;
      padding: 2.2mm 0; margin: 3.5mm 0 3mm; background: #f2f2f2;
    }
    .q { margin: 0 0 3.2mm; page-break-inside: avoid; }
    .qtbl { width: 100%; border-collapse: collapse; table-layout: fixed; }
    .qtbl td { vertical-align: top; }
    .qmain { border: 1px solid #000; padding: 2.2mm 2.6mm; }
    .stem { margin-bottom: 1.5mm; }
    .qno { font-weight: 800; font-size: 13.5px; margin-left: 6px; }
    .baram, .earned {
      width: 14mm; border: 1px solid #000; text-align: center;
      vertical-align: middle; padding: 1.5mm 1mm;
    }
    .baram-lab, .earned-lab { font-size: 9px; font-weight: 800; margin-bottom: 1mm; }
    .baram-num {
      font-size: 16px; font-weight: 800; line-height: 1.1;
      white-space: nowrap; direction: ltr; unicode-bidi: isolate;
    }
    .earned-box { min-height: 10mm; }
    .prompt, .q-body { font-size: 12.6px; line-height: 1.85; }
    .opts { width: 100%; border-collapse: collapse; margin-top: 2mm; }
    .opts td { border: 0; padding: 1.4mm 1mm; font-size: 12.2px; width: 50%; }
    .opts-stack { margin-top: 2mm; }
    .opt { margin: 1.3mm 0; font-size: 12.2px; }
    .bub { margin-left: 4px; }
    .write-label { font-size: 10.5px; font-weight: 800; margin: 2.2mm 0 1mm; }
    .writebox { border: 1px solid #000; padding: 1mm 2.5mm 0; }
    .line { border-bottom: 1px solid #111; height: 8.2mm; }
    .writebox .line:last-child { border-bottom: 0; }
    .why { font-size: 11.5px; margin-top: 1.5mm; line-height: 1.7; }
    .fig { margin: 2.5mm 0 1mm; text-align: center; }
    .fig svg { max-width: 100%; height: auto; display: block; margin: 0 auto; }
    .fig-cap { font-size: 11px; font-weight: 700; margin-bottom: 1mm; }
    .fig-table { margin: 0 auto; border-collapse: collapse; font-size: 11px; }
    .fig-table th, .fig-table td { border: 1px solid #000; padding: 1.5mm 2.5mm; }
    .fig-bar { width: 100%; border-collapse: collapse; font-size: 11px; }
    .fig-bar td { padding: 1mm 1.5mm; }
    .bar-l { width: 28mm; text-align: right; }
    .bar-t { background: #fff; }
    .bar-f { display: inline-block; height: 3.2mm; background: #000; vertical-align: middle; }
    .bar-v { width: 12mm; text-align: center; }
    .katex { font-size: 1.05em; direction: ltr; display: inline-block; color: #000; unicode-bidi: isolate; }
    .katex-display { margin: 2mm 0; text-align: center; }
    .pagebar { border-bottom: 1.5px solid #000; padding-bottom: 2mm; margin-bottom: 3.5mm; font-size: 11.5px; font-weight: 800; display: flex; justify-content: space-between; }
    .sheet-foot {
      position: absolute; bottom: 3.2mm; left: 5.5mm; right: 5.5mm;
      border-top: 1px solid #000; padding-top: 1.6mm;
      font-size: 10.5px; display: flex; justify-content: space-between; font-weight: 700;
    }
    .endband { border: 2px double #000; text-align: center; padding: 2.5mm; margin-top: 4mm; font-weight: 800; font-size: 13px; }
    .luck { text-align: center; font-weight: 800; margin-top: 3mm; font-size: 13px; }
  `;
}

function headerBlock(meta: ExamPaperMeta, kind: PaperKind, sum: number) {
  const nameVal = kind === 'offline' ? '........................' : dots(meta.studentName || '');
  const scoreInner = kind === 'answers'
    ? `<div class="score-lab">ویژهٔ تصحیح</div>`
    : `<div class="score-lab">نمره کل</div><div class="score-empty"></div><div class="score-den">/ ${faNum(sum)}</div>`;
  const guide = kind === 'answers'
    ? `این برگه ویژهٔ مصحح است. پاسخ درست هر سؤال و توضیح کوتاه آن آمده است. جمع بارم این آزمون ${faNum(sum)} نمره است.`
    : `پاسخ را با خودکار آبی یا مشکی بنویسید. در پرسش‌های چهارگزینه‌ای فقط یک گزینه درست است. پاسخ تشریحی را فقط داخل کادر و روی خط‌ها بنویسید. جمع بارم این آزمون ${faNum(sum)} نمره است.`;
  return `
    <table class="banner">
      <tr>
        <td class="banner-title">
          <p class="kind">${kindTitle(kind)}</p>
          <p class="exam-title">${escapeHtml(dots(meta.title || ''))}</p>
        </td>
        <td class="score-cell">${scoreInner}</td>
      </tr>
    </table>
    <table class="info">
      <tr>
        <td><span class="lbl">نام و نام خانوادگی: </span>${escapeHtml(nameVal)}</td>
        <td><span class="lbl">آموزشگاه: </span>${escapeHtml(dots(meta.school || ''))}</td>
      </tr>
      <tr>
        <td><span class="lbl">پایه: </span>${escapeHtml(dots(meta.grade || ''))}</td>
        <td><span class="lbl">کلاس: </span>${escapeHtml(dots(meta.className || ''))}</td>
      </tr>
      <tr>
        <td><span class="lbl">تاریخ: </span>${escapeHtml(meta.date ? faNum(meta.date) : '........................')}</td>
        <td><span class="lbl">مدت پاسخ‌گویی: </span>${escapeHtml(meta.durationMin ? `${faNum(meta.durationMin)} دقیقه` : '........................')}</td>
      </tr>
      <tr>
        <td><span class="lbl">طراح: </span>${escapeHtml(dots(meta.designer || ''))}</td>
        <td><span class="lbl">عنوان آزمون: </span>${escapeHtml(dots(meta.title || ''))}</td>
      </tr>
    </table>
    <div class="guide"><b>راهنما: </b>${guide}</div>`;
}

function pageBar(meta: ExamPaperMeta, page: number, total: number, kind: PaperKind) {
  return `<div class="pagebar"><span>${kindTitle(kind)} — ${escapeHtml(meta.title || 'آزمون')}</span><span>صفحه ${faNum(page)} از ${faNum(total)}</span></div>`;
}

function footerBar(page: number, total: number, kind: PaperKind, last: boolean, sum: number) {
  const left = last && kind !== 'answers' ? `جمع بارم: ${faNum(sum)}` : kindTitle(kind);
  const mid = last && kind !== 'answers' ? 'موفق باشید' : (last && kind === 'answers' ? 'پایان پاسخ‌نامه' : '');
  return `<div class="sheet-foot"><span>${left}</span><span>${mid}</span><span>صفحه ${faNum(page)} از ${faNum(total)}</span></div>`;
}

function buildHtml(kind: PaperKind, questions: any[], meta: ExamPaperMeta, page: number, total: number, sum: number, last: boolean) {
  const body = questions.map((q) => questionHtml(q, kind)).join('');
  const top = page === 1 ? headerBlock(meta, kind, sum) : pageBar(meta, page, total, kind);
  const end = last && kind !== 'answers' && page === total
    ? `<div class="endband">جمع بارم: ${faNum(sum)}</div><div class="luck">موفق باشید</div>`
    : (last && kind === 'answers' ? `<div class="luck">پایان پاسخ‌نامه</div>` : '');
  return `<div class="sheet" dir="rtl"><div class="frame">${top}${body}${end}${footerBar(page, total, kind, last, sum)}</div></div>`;
}

function estimateHeight(q: any, kind: PaperKind) {
  if (kind === 'answers') {
    const why = String(q.explanation || q.solution_steps || '').length;
    return 70 + Math.ceil(why / 90) * 18 + (q.figure ? 150 : 0);
  }
  let h = 58 + Math.ceil(String(q.prompt || '').length / 70) * 18;
  if (q._section) h += 46;
  if (q.type === 'mcq') {
    const long = (q.options || []).some((o: any) => String(o.text || '').length >= 42);
    h += long ? (q.options?.length || 4) * 24 : Math.ceil((q.options?.length || 4) / 2) * 26;
  } else if (q.type === 'tf') h += 36;
  else if (q.type === 'fitb') h += kind === 'offline' ? 150 : 70;
  else h += kind === 'offline' ? Math.max(240, pointsOf(q) * 70) : 110;
  if (q.figure) h += 160;
  return h;
}

function paginate(questions: any[], kind: PaperKind) {
  const pages: any[][] = [];
  let cur: any[] = [];
  let h = kind === 'answers' ? 250 : 280;
  const limitFirst = 920;
  const limitNext = 980;
  questions.forEach((q) => {
    const qh = estimateHeight(q, kind);
    const limit = pages.length === 0 && cur.length === 0 ? limitFirst : (pages.length ? limitNext : limitFirst);
    if (cur.length && h + qh > limit) {
      pages.push(cur);
      cur = [];
      h = 90;
    }
    cur.push(q);
    h += qh;
  });
  if (cur.length) pages.push(cur);
  return pages.length ? pages : [[]];
}

function numberQuestions(questions: any[]) {
  return questions.map((q, i) => ({ ...q, _n: i + 1 }));
}

export function preparePaperQuestions(raw: any, kind: PaperKind) {
  const numbered = numberQuestions(sortQuestions(asQuestions(raw)));
  if (kind === 'answers') return numbered;
  let last = '';
  let sec = 0;
  return numbered.map((q) => {
    const t = q.type || 'short';
    if (t === last) return q;
    last = t;
    sec += 1;
    return { ...q, _section: TYPE_FA[t] || 'سؤال‌ها', _secNo: sec };
  });
}

function mount(htmlPages: string[]) {
  const wrap = document.createElement('div');
  wrap.id = 'exam-paper-root';
  wrap.style.cssText = 'position:fixed;left:-12000px;top:0;z-index:-1;background:#fff;';
  wrap.innerHTML = `<style>${paperCss()}</style>${htmlPages.join('')}`;
  document.body.appendChild(wrap);
  return wrap;
}

async function toPdf(wrap: HTMLElement, filename: string) {
  const sheets = Array.from(wrap.querySelectorAll('.sheet')) as HTMLElement[];
  const pdf = new jsPDF({ unit: 'mm', format: 'a4', orientation: 'portrait' });
  for (let i = 0; i < sheets.length; i++) {
    const canvas = await html2canvas(sheets[i], {
      scale: 2,
      backgroundColor: '#ffffff',
      useCORS: true,
      logging: false,
      width: sheets[i].offsetWidth,
      height: sheets[i].offsetHeight,
    });
    const img = canvas.toDataURL('image/png');
    if (i > 0) pdf.addPage();
    const ratio = canvas.width / canvas.height;
    const pageRatio = 210 / 297;
    let w = 210;
    let h = 297;
    let x = 0;
    let y = 0;
    if (ratio > pageRatio) {
      h = 210 / ratio;
      y = (297 - h) / 2;
    } else {
      w = 297 * ratio;
      x = (210 - w) / 2;
    }
    pdf.addImage(img, 'PNG', x, y, w, h);
  }
  pdf.save(filename);
}

function prefixName(kind: PaperKind) {
  return kind === 'answers' ? 'پاسخنامه' : (kind === 'offline' ? 'آزمون-آفلاین' : 'سؤالات');
}

function downloadBlob(blob: Blob, filename: string) {
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1500);
}

async function downloadDoc(kind: PaperKind, rawQuestions: any, meta: ExamPaperMeta) {
  const qs = preparePaperQuestions(rawQuestions, kind);
  const blob = await buildExamDocxBlob(kind, qs, meta);
  downloadBlob(blob, `${prefixName(kind)}-${fileSafe(meta.title || 'آزمون')}.docx`);
}

export async function downloadExamPaper(kind: PaperKind, rawQuestions: any, meta: ExamPaperMeta, format: PaperFormat = 'pdf') {
  if (format === 'doc') {
    await downloadDoc(kind, rawQuestions, meta);
    return;
  }
  const qs = preparePaperQuestions(rawQuestions, kind);
  const sum = totalPoints(qs) || 20;
  const pages = paginate(qs, kind);
  const htmlPages = pages.map((items, i) => buildHtml(kind, items, meta, i + 1, pages.length, sum, i === pages.length - 1));
  const wrap = mount(htmlPages);
  try {
    if ((document as any).fonts?.ready) await (document as any).fonts.ready;
    await new Promise((r) => setTimeout(r, 120));
    await toPdf(wrap, `${prefixName(kind)}-${fileSafe(meta.title || 'آزمون')}.pdf`);
  } finally {
    wrap.remove();
  }
}

export function printExamPaper(kind: PaperKind, rawQuestions: any, meta: ExamPaperMeta) {
  const qs = preparePaperQuestions(rawQuestions, kind);
  const sum = totalPoints(qs) || 20;
  const pages = paginate(qs, kind);
  const htmlPages = pages.map((items, i) => buildHtml(kind, items, meta, i + 1, pages.length, sum, i === pages.length - 1));
  const w = window.open('', '_blank');
  if (!w) throw new Error('پنجره چاپ باز نشد. مسدودکننده پنجره را خاموش کنید.');
  w.document.write(`<!DOCTYPE html><html lang="fa" dir="rtl"><head><meta charset="utf-8"><title>${escapeHtml(meta.title || 'آزمون')}</title>
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/gh/rastikerdar/vazirmatn@v33.003/Vazirmatn-font-face.css">
    <link rel="stylesheet" href="https://cdn.jsdelivr.net/npm/katex@0.16.21/dist/katex.min.css">
    <style>${paperCss()}
      @media print {
        .toolbar{display:none!important}
        .sheet{box-shadow:none;margin:0;page-break-after:always}
        body{background:#fff}
      }
    </style>
    </head><body>
    <div class="toolbar" style="padding:10px;text-align:center;border-bottom:1px solid #000">
      <button onclick="window.print()">چاپ</button>
    </div>
    ${htmlPages.join('')}
    </body></html>`);
  w.document.close();
}

export function examMetaFromConfig(config: any, extra: ExamPaperMeta = {}): ExamPaperMeta {
  return {
    title: extra.title || config?.title || '',
    subject: extra.subject || config?.subject || '',
    grade: extra.grade || '',
    className: extra.className || '',
    school: extra.school || '',
    studentName: extra.studentName || config?.user_name || '',
    designer: extra.designer || config?.user_name || '',
    durationMin: extra.durationMin ?? config?.exam_duration ?? '',
    date: extra.date || '',
  };
}
