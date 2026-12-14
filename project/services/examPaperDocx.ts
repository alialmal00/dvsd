import type { ExamPaperMeta, PaperKind } from './examPaper';
import { figureSvgMarkup, figureTableData, svgToPngBytes } from './examPaperFigures';

const LETTERS = ['الف', 'ب', 'ج', 'د', 'هـ', 'و'];
const ORD = ['اول', 'دوم', 'سوم', 'چهارم', 'پنجم', 'ششم', 'هفتم', 'هشتم'];

function faNum(n: number | string) {
  return String(n).replace(/\./g, '٫').replace(/[0-9]/g, (d) => '۰۱۲۳۴۵۶۷۸۹'[Number(d)]);
}

function xmlEsc(s: string) {
  return String(s || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function pointsOf(q: any) {
  const p = Number(q.points);
  return Number.isFinite(p) && p > 0 ? p : 1;
}

function totalPoints(qs: any[]) {
  const s = qs.reduce((a, q) => a + pointsOf(q), 0);
  return Math.round(s * 10) / 10;
}

function kindTitle(kind: PaperKind) {
  return kind === 'answers' ? 'پاسخ‌نامه' : (kind === 'offline' ? 'برگه آزمون' : 'دفترچه سؤال');
}

function dots(value: string) {
  const v = String(value || '').trim();
  return v || '........................';
}

function rPr(opts: { bold?: boolean; size?: number; rtl?: boolean } = {}) {
  const sz = opts.size ?? 22;
  const rtl = opts.rtl !== false;
  return `<w:rPr>
      <w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma" w:eastAsia="Tahoma" w:hint="${rtl ? 'cs' : 'default'}"/>
      ${opts.bold ? '<w:b/><w:bCs/>' : ''}
      <w:sz w:val="${sz}"/><w:szCs w:val="${sz}"/>
      ${rtl ? '<w:rtl/>' : ''}
      <w:lang w:val="${rtl ? 'fa-IR' : 'en-US'}" w:bidi="fa-IR"/>
    </w:rPr>`;
}

function run(text: string, opts: { bold?: boolean; size?: number; rtl?: boolean } = {}) {
  const chunks = String(text ?? '').split(/\n/);
  return chunks.map((part, i) => {
    const t = part.length ? xmlEsc(part) : ' ';
    return `<w:r>${rPr(opts)}<w:t xml:space="preserve">${t}</w:t></w:r>${i < chunks.length - 1 ? '<w:r><w:br/></w:r>' : ''}`;
  }).join('');
}

function textRuns(text: string, opts: { bold?: boolean; size?: number } = {}) {
  const s = String(text || '');
  if (!s) return run(' ', { ...opts, rtl: true });
  const re = /([\u0600-\u06FF\u200c\u200d\u064B-\u065F۰-۹،؛؟‌ ]+)|([^\u0600-\u06FF]+)/g;
  let out = '';
  let m: RegExpExecArray | null;
  while ((m = re.exec(s))) {
    if (m[1]) out += run(m[1], { ...opts, rtl: true });
    else if (m[2] && m[2].trim()) out += run(m[2], { ...opts, rtl: false });
    else if (m[2]) out += run(m[2], { ...opts, rtl: true });
  }
  return out || run(s, { ...opts, rtl: true });
}

function mRun(text: string) {
  if (!text) return '';
  return `<m:r><m:rPr><m:sty m:val="p"/></m:rPr><m:t xml:space="preserve">${xmlEsc(text)}</m:t></m:r>`;
}

function takeBrace(src: string, i: number) {
  if (src[i] !== '{') return { arg: '', next: i };
  let depth = 0;
  for (let j = i; j < src.length; j++) {
    if (src[j] === '{') depth += 1;
    else if (src[j] === '}') {
      depth -= 1;
      if (depth === 0) return { arg: src.slice(i + 1, j), next: j + 1 };
    }
  }
  return { arg: src.slice(i + 1), next: src.length };
}

function prettifyMath(s: string) {
  return String(s || '')
    .replace(/\\times/g, '×').replace(/\\div/g, '÷').replace(/\\pm/g, '±')
    .replace(/\\cdot/g, '·').replace(/\\leq/g, '≤').replace(/\\geq/g, '≥')
    .replace(/\\neq/g, '≠').replace(/\\approx/g, '≈').replace(/\\infty/g, '∞')
    .replace(/\\pi/g, 'π').replace(/\\alpha/g, 'α').replace(/\\beta/g, 'β')
    .replace(/\\gamma/g, 'γ').replace(/\\theta/g, 'θ').replace(/\\lambda/g, 'λ')
    .replace(/\\omega/g, 'ω').replace(/\\sigma/g, 'σ').replace(/\\Delta/g, 'Δ')
    .replace(/\\sum/g, '∑').replace(/\\int/g, '∫').replace(/\\to/g, '→')
    .replace(/\\rightarrow/g, '→').replace(/\\leftarrow/g, '←')
    .replace(/\\degree/g, '°').replace(/\\circ/g, '°').replace(/\\%/g, '%')
    .replace(/\\left|\\right/g, '')
    .replace(/\\,/g, ' ').replace(/\\;/g, ' ').replace(/\\!/g, '');
}

function ceToOmml(body: string) {
  let out = '';
  const s = String(body || '').replace(/->/g, '→').replace(/<-/g, '←');
  let i = 0;
  while (i < s.length) {
    const ch = s[i];
    if (/[A-Za-z]/.test(ch)) {
      let name = ch;
      i += 1;
      if (i < s.length && /[a-z]/.test(s[i])) { name += s[i]; i += 1; }
      let sub = '';
      while (i < s.length && /[0-9]/.test(s[i])) { sub += s[i]; i += 1; }
      out += sub
        ? `<m:sSub><m:e>${mRun(name)}</m:e><m:sub>${mRun(sub)}</m:sub></m:sSub>`
        : mRun(name);
      continue;
    }
    if (/[0-9]/.test(ch)) {
      let num = ch;
      i += 1;
      while (i < s.length && /[0-9]/.test(s[i])) { num += s[i]; i += 1; }
      out += mRun(num);
      continue;
    }
    out += mRun(ch);
    i += 1;
  }
  return out || mRun(s);
}

function ommlExpr(raw: string): string {
  const src = prettifyMath(raw).replace(/\$/g, '').trim();
  if (!src) return mRun(' ');
  const parts: string[] = [];
  let i = 0;
  const pushAtom = (xml: string) => { parts.push(xml); };

  const applyScript = (kind: '^' | '_') => {
    i += 1;
    let arg = '';
    if (src[i] === '{') {
      const b = takeBrace(src, i);
      arg = b.arg;
      i = b.next;
    } else {
      arg = src[i] || '';
      i += 1;
    }
    const last = parts.pop() || mRun(' ');
    const scr = ommlExpr(arg);
    if (kind === '^') parts.push(`<m:sSup><m:e>${last}</m:e><m:sup>${scr}</m:sup></m:sSup>`);
    else parts.push(`<m:sSub><m:e>${last}</m:e><m:sub>${scr}</m:sub></m:sSub>`);
  };

  while (i < src.length) {
    if (src.startsWith('\\frac', i)) {
      i += 5;
      while (src[i] === ' ') i += 1;
      const a = takeBrace(src, i); i = a.next;
      while (src[i] === ' ') i += 1;
      const b = takeBrace(src, i); i = b.next;
      pushAtom(`<m:f><m:num>${ommlExpr(a.arg)}</m:num><m:den>${ommlExpr(b.arg)}</m:den></m:f>`);
      continue;
    }
    if (src.startsWith('\\sqrt', i)) {
      i += 5;
      let deg = '';
      if (src[i] === '[') {
        const end = src.indexOf(']', i);
        deg = src.slice(i + 1, end);
        i = end + 1;
      }
      while (src[i] === ' ') i += 1;
      let arg = src[i] || '';
      if (src[i] === '{') { const b = takeBrace(src, i); arg = b.arg; i = b.next; } else i += 1;
      pushAtom(deg
        ? `<m:rad><m:deg>${ommlExpr(deg)}</m:deg><m:e>${ommlExpr(arg)}</m:e></m:rad>`
        : `<m:rad><m:radPr><m:degHide m:val="1"/></m:radPr><m:deg/><m:e>${ommlExpr(arg)}</m:e></m:rad>`);
      continue;
    }
    if (src.startsWith('\\ce', i)) {
      i += 3;
      while (src[i] === ' ') i += 1;
      const b = takeBrace(src, i); i = b.next;
      pushAtom(ceToOmml(b.arg));
      continue;
    }
    if (src.startsWith('\\mathrm', i) || src.startsWith('\\text', i) || src.startsWith('\\mathbf', i)) {
      i = src.indexOf('{', i);
      const b = takeBrace(src, i); i = b.next;
      pushAtom(mRun(b.arg));
      continue;
    }
    if (src[i] === '\\' && /[a-zA-Z]/.test(src[i + 1] || '')) {
      i += 1;
      while (i < src.length && /[a-zA-Z]/.test(src[i])) i += 1;
      if (src[i] === '*') i += 1;
      continue;
    }
    if (src[i] === '^') { applyScript('^'); continue; }
    if (src[i] === '_') { applyScript('_'); continue; }
    if (src[i] === '{') {
      const b = takeBrace(src, i); i = b.next;
      pushAtom(ommlExpr(b.arg));
      continue;
    }
    let lit = '';
    while (i < src.length && !'\\{}^_'.includes(src[i])) {
      lit += src[i];
      i += 1;
    }
    if (lit) pushAtom(mRun(lit));
  }
  return parts.join('') || mRun(src);
}

function oMath(latex: string, display = false) {
  const inner = `<m:oMath>${ommlExpr(latex)}</m:oMath>`;
  return display ? `<m:oMathPara>${inner}</m:oMathPara>` : inner;
}

function mixedInner(text: string, opts: { bold?: boolean; size?: number } = {}) {
  const src = String(text || '');
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
  let out = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    out += textRuns(src.slice(last, m.index), opts);
    const latex = m[1] ?? m[2] ?? m[3] ?? m[4] ?? '';
    out += oMath(latex, !!(m[1] || m[3]));
    last = m.index + m[0].length;
  }
  out += textRuns(src.slice(last), opts);
  return out || textRuns(' ', opts);
}

function para(content: string, opts: {
  bold?: boolean;
  size?: number;
  align?: 'right' | 'left' | 'center' | 'both';
  before?: number;
  after?: number;
  line?: number;
} = {}) {
  const inner = (content.includes('<w:r') || content.includes('<m:oMath') || content.includes('<w:drawing'))
    ? content
    : mixedInner(content, { bold: opts.bold, size: opts.size });
  return `<w:p>
    <w:pPr>
      <w:bidi w:val="1"/>
      <w:jc w:val="${opts.align || 'right'}"/>
      <w:spacing w:before="${opts.before ?? 0}" w:after="${opts.after ?? 80}" w:line="${opts.line ?? 276}" w:lineRule="auto"/>
      ${rPr({ bold: opts.bold, size: opts.size, rtl: true })}
    </w:pPr>
    ${inner || run(' ')}
  </w:p>`;
}

function emptyPara() {
  return para(' ', { after: 40, size: 10 });
}

function tblBorders(sz: number, val = 'single') {
  if (sz <= 0) {
    return `<w:tblBorders>
      <w:top w:val="nil"/><w:left w:val="nil"/><w:bottom w:val="nil"/>
      <w:right w:val="nil"/><w:insideH w:val="nil"/><w:insideV w:val="nil"/>
    </w:tblBorders>`;
  }
  const e = (name: string) => `<w:${name} w:val="${val}" w:sz="${sz}" w:space="0" w:color="000000"/>`;
  return `<w:tblBorders>${e('top')}${e('left')}${e('bottom')}${e('right')}${e('insideH')}${e('insideV')}</w:tblBorders>`;
}

function tc(inner: string, opts: { widthPct?: number; fill?: string; vCenter?: boolean } = {}) {
  const w = opts.widthPct != null ? `<w:tcW w:w="${Math.round(opts.widthPct * 50)}" w:type="pct"/>` : '<w:tcW w:w="0" w:type="auto"/>';
  const fill = opts.fill ? `<w:shd w:val="clear" w:color="auto" w:fill="${opts.fill}"/>` : '';
  const vAlign = opts.vCenter ? '<w:vAlign w:val="center"/>' : '';
  const body = (inner.includes('<w:p') || inner.includes('<w:tbl')) ? inner : para(inner, { after: 0 });
  return `<w:tc><w:tcPr>${w}${fill}${vAlign}<w:tcMar>
    <w:top w:w="60" w:type="dxa"/><w:left w:w="80" w:type="dxa"/>
    <w:bottom w:w="60" w:type="dxa"/><w:right w:w="80" w:type="dxa"/>
  </w:tcMar></w:tcPr>${body}</w:tc>`;
}

function table(rows: string[][], opts: { borderSz?: number; borderVal?: string } = {}) {
  const sz = opts.borderSz ?? 8;
  const cols = Math.max(1, ...rows.map((r) => r.length));
  const colW = Math.round(9360 / cols);
  const grid = `<w:tblGrid>${Array.from({ length: cols }, () => `<w:gridCol w:w="${colW}"/>`).join('')}</w:tblGrid>`;
  const trs = rows.map((cells) => `<w:tr><w:trPr><w:cantSplit/></w:trPr>${cells.join('')}</w:tr>`).join('');
  return `<w:tbl>
    <w:tblPr>
      <w:tblW w:w="5000" w:type="pct"/>
      <w:bidiVisual w:val="1"/>
      <w:jc w:val="right"/>
      ${tblBorders(sz, opts.borderVal || 'single')}
      <w:tblLayout w:type="fixed"/>
    </w:tblPr>
    ${grid}
    ${trs}
  </w:tbl>`;
}

function writingLines(count: number) {
  const nLines = Math.max(2, count);
  let xml = '';
  for (let i = 0; i < nLines; i++) {
    xml += `<w:p>
      <w:pPr>
        <w:bidi w:val="1"/>
        <w:pBdr><w:bottom w:val="single" w:sz="6" w:space="1" w:color="000000"/></w:pBdr>
        <w:spacing w:before="60" w:after="60" w:line="420" w:lineRule="atLeast"/>
      </w:pPr>
      ${run(' ', { rtl: true })}
    </w:p>`;
  }
  return xml;
}

function sectionHead(secNo: number, name: string) {
  const ord = ORD[secNo - 1] || faNum(secNo);
  return emptyPara() + table([[
    tc(para(`بخش ${ord} — ${name}`, { bold: true, align: 'center', size: 22, after: 0 }), { fill: 'F2F2F2', vCenter: true }),
  ]], { borderSz: 12, borderVal: 'double' }) + emptyPara();
}

function baramCell(pts: number | string) {
  return tc(
    para('بارم', { bold: true, align: 'center', size: 14, after: 40 })
    + para(faNum(pts), { bold: true, align: 'center', size: 28, after: 0 }),
    { widthPct: 12, vCenter: true },
  );
}

function earnedCell() {
  return tc(
    para('نمره', { bold: true, align: 'center', size: 14, after: 40 })
    + para(' ', { align: 'center', size: 28, after: 0 }),
    { widthPct: 12, vCenter: true },
  );
}

function drawingRun(relId: string, name: string, cx: number, cy: number, id: number) {
  return `<w:r>
    <w:drawing>
      <wp:inline distT="0" distB="0" distL="0" distR="0">
        <wp:extent cx="${cx}" cy="${cy}"/>
        <wp:effectExtent l="0" t="0" r="0" b="0"/>
        <wp:docPr id="${id}" name="${xmlEsc(name)}"/>
        <wp:cNvGraphicFramePr>
          <a:graphicFrameLocks xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main" noChangeAspect="1"/>
        </wp:cNvGraphicFramePr>
        <a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
          <a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture">
            <pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture">
              <pic:nvPicPr>
                <pic:cNvPr id="0" name="${xmlEsc(name)}"/>
                <pic:cNvPicPr/>
              </pic:nvPicPr>
              <pic:blipFill>
                <a:blip r:embed="${relId}"/>
                <a:stretch><a:fillRect/></a:stretch>
              </pic:blipFill>
              <pic:spPr>
                <a:xfrm>
                  <a:off x="0" y="0"/>
                  <a:ext cx="${cx}" cy="${cy}"/>
                </a:xfrm>
                <a:prstGeom prst="rect"><a:avLst/></a:prstGeom>
              </pic:spPr>
            </pic:pic>
          </a:graphicData>
        </a:graphic>
      </wp:inline>
    </w:drawing>
  </w:r>`;
}

function tableFigureDocx(figure: any) {
  const data = figureTableData(figure);
  if (!data) return '';
  const cols = Math.max(data.headers.length, ...data.rows.map((r: any) => (Array.isArray(r) ? r.length : 0)), 1);
  const pct = 100 / cols;
  const head = data.headers.length
    ? [Array.from({ length: cols }, (_, i) => tc(para(data.headers[i] || ' ', { bold: true, align: 'center', size: 18, after: 0 }), { widthPct: pct, fill: 'F2F2F2' }))]
    : [];
  const body = data.rows.map((r: any) =>
    Array.from({ length: cols }, (_, j) => tc(para(String((r || [])[j] ?? ' '), { align: 'center', size: 18, after: 0 }), { widthPct: pct })),
  );
  return emptyPara()
    + (data.title ? para(data.title, { bold: true, align: 'center', size: 18 }) : '')
    + table([...head, ...body], { borderSz: 6 });
}

function headerDocx(meta: ExamPaperMeta, kind: PaperKind, sum: number) {
  const title = kindTitle(kind);
  const scoreInner = kind === 'answers'
    ? para('ویژهٔ تصحیح', { bold: true, align: 'center', size: 18, after: 0 })
    : para('نمره کل', { bold: true, align: 'center', size: 16, after: 40 })
      + para(' ', { align: 'center', size: 32, after: 40 })
      + para(`/ ${faNum(sum)}`, { align: 'center', size: 20, after: 0 });

  const top = table([[
    tc(
      para(title, { bold: true, align: 'center', size: 32, after: 60 })
      + para(dots(meta.title || ''), { align: 'center', size: 24, after: 0 }),
      { widthPct: 78, vCenter: true },
    ),
    tc(scoreInner, { widthPct: 22, vCenter: true }),
  ]], { borderSz: 16, borderVal: 'double' });

  const nameVal = kind === 'offline' ? '........................' : dots(meta.studentName || '');
  const info = table([
    [
      tc(para(run('نام و نام خانوادگی: ', { bold: true, size: 20 }) + run(nameVal, { size: 20 }), { after: 0, size: 20 }), { widthPct: 50 }),
      tc(para(run('آموزشگاه: ', { bold: true, size: 20 }) + run(dots(meta.school || ''), { size: 20 }), { after: 0, size: 20 }), { widthPct: 50 }),
    ],
    [
      tc(para(run('پایه: ', { bold: true, size: 20 }) + run(dots(meta.grade || ''), { size: 20 }), { after: 0, size: 20 })),
      tc(para(run('کلاس: ', { bold: true, size: 20 }) + run(dots(meta.className || ''), { size: 20 }), { after: 0, size: 20 })),
    ],
    [
      tc(para(run('تاریخ: ', { bold: true, size: 20 }) + run(meta.date ? faNum(meta.date) : '........................', { size: 20 }), { after: 0, size: 20 })),
      tc(para(run('مدت پاسخ‌گویی: ', { bold: true, size: 20 }) + run(meta.durationMin ? `${faNum(meta.durationMin)} دقیقه` : '........................', { size: 20 }), { after: 0, size: 20 })),
    ],
    [
      tc(para(run('طراح: ', { bold: true, size: 20 }) + run(dots(meta.designer || ''), { size: 20 }), { after: 0, size: 20 })),
      tc(para(run('عنوان آزمون: ', { bold: true, size: 20 }) + run(dots(meta.title || ''), { size: 20 }), { after: 0, size: 20 })),
    ],
  ], { borderSz: 8 });

  const guideText = kind === 'answers'
    ? 'این برگه ویژهٔ مصحح است. پاسخ درست هر سؤال و توضیح کوتاه آن آمده است.'
    : 'پاسخ را با خودکار آبی یا مشکی بنویسید. در پرسش‌های چهارگزینه‌ای فقط یک گزینه درست است. پاسخ تشریحی را فقط داخل کادر و روی خط‌ها بنویسید.';

  const guide = table([[
    tc(
      para(run('راهنما: ', { bold: true, size: 18 }) + run(`${guideText} جمع بارم این آزمون ${faNum(sum)} نمره است.`, { size: 18 }), { after: 0, size: 18, align: 'both' }),
    ),
  ]], { borderSz: 6 });

  return top + emptyPara() + info + emptyPara() + guide + emptyPara();
}

function correctText(q: any) {
  if (q.type === 'mcq' || q.type === 'tf') {
    const opt = (q.options || []).find((o: any) => o && o.is_correct);
    if (opt) {
      const idx = (q.options || []).indexOf(opt);
      const letter = LETTERS[idx] || '';
      const txt = String(opt.text || '');
      return letter ? `${letter}) ${txt}` : txt;
    }
  }
  return String(q.correct_answer || '').trim();
}

function questionDocx(q: any, kind: PaperKind, figXml: string) {
  const nFa = faNum(q._n || 1);
  const pts = pointsOf(q);

  if (kind === 'answers') {
    const why = String(q.explanation || q.solution_steps || '').trim();
    return table([[
      tc(
        para(
          run(`پاسخ سؤال ${nFa}`, { bold: true, size: 22, rtl: true }),
          { after: 40 },
        )
        + mixedParaBlock(correctText(q) || '—', { size: 22, after: 60 })
        + (why ? para(run('توضیح کوتاه: ', { bold: true, size: 20 }) + mixedInner(why, { size: 20 }), { size: 20, after: 0 }) : para(' ', { after: 0 }))
        + figXml,
        { widthPct: 88 },
      ),
      baramCell(pts),
    ]], { borderSz: 8 }) + emptyPara();
  }

  const head = q._section ? sectionHead(q._secNo || 1, q._section) : '';
  const stem = para(
    run(`${nFa}.  `, { bold: true, size: 24, rtl: true }) + mixedInner(q.prompt || '', { size: 22 }),
    { after: 80, size: 22 },
  );

  let extra = figXml;
  if (q.type === 'mcq' && Array.isArray(q.options)) {
    extra += q.options.map((o: any, i: number) =>
      para(run(`○  ${LETTERS[i] || ''})  `, { size: 21, rtl: true }) + mixedInner(o.text || '', { size: 21 }), { size: 21, after: 40 }),
    ).join('');
  } else if (q.type === 'tf') {
    extra += table([[
      tc(para('○   درست', { align: 'center', size: 22, after: 0 }), { widthPct: 50 }),
      tc(para('○   نادرست', { align: 'center', size: 22, after: 0 }), { widthPct: 50 }),
    ]], { borderSz: 0 });
  } else {
    const score = pointsOf(q);
    const nLines = kind === 'offline'
      ? (q.type === 'fitb' ? 5 : Math.max(7, Math.min(14, 5 + score * 2)))
      : (q.type === 'fitb' ? 3 : 5);
    extra += para('محل پاسخ:', { bold: true, size: 18, after: 40 })
      + table([[tc(writingLines(nLines))]], { borderSz: 8 });
  }

  const mainPct = kind === 'offline' ? 76 : 88;
  const cells = [
    tc(stem + extra + emptyPara(), { widthPct: mainPct }),
    baramCell(pts),
  ];
  if (kind === 'offline') cells.push(earnedCell());

  return head + table([cells], { borderSz: 8 }) + emptyPara();
}

function mixedParaBlock(text: string, opts: { size?: number; after?: number; bold?: boolean } = {}) {
  return para(mixedInner(text, { size: opts.size, bold: opts.bold }), { size: opts.size, after: opts.after, bold: opts.bold });
}

function closingDocx(kind: PaperKind, sum: number) {
  if (kind === 'answers') {
    return emptyPara() + para('پایان پاسخ‌نامه', { bold: true, align: 'center', size: 22, before: 120 });
  }
  return emptyPara()
    + table([[
      tc(para(`جمع بارم: ${faNum(sum)}`, { bold: true, align: 'center', size: 24, after: 0 }), { vCenter: true }),
    ]], { borderSz: 12, borderVal: 'double' })
    + para('موفق باشید', { bold: true, align: 'center', size: 26, before: 200, after: 40 });
}

type DocImage = { name: string; data: Uint8Array; relId: string };

function documentXml(kind: PaperKind, questions: any[], meta: ExamPaperMeta, figXml: string[]) {
  const sum = totalPoints(questions) || 20;
  const body = questions.map((q, i) => questionDocx(q, kind, figXml[i] || '')).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:m="http://schemas.openxmlformats.org/officeDocument/2006/math" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing" xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main">
  <w:body>
    ${headerDocx(meta, kind, sum)}
    ${body}
    ${closingDocx(kind, sum)}
    <w:sectPr>
      <w:pgSz w:w="11906" w:h="16838"/>
      <w:pgMar w:top="680" w:right="794" w:bottom="794" w:left="794" w:header="284" w:footer="340" w:gutter="0"/>
      <w:bidi w:val="on"/>
      <w:rtlGutter/>
      <w:docGrid w:linePitch="360"/>
    </w:sectPr>
  </w:body>
</w:document>`;
}

const STYLES_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:docDefaults>
    <w:rPrDefault><w:rPr>
      <w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma" w:eastAsia="Tahoma" w:hint="cs"/>
      <w:sz w:val="22"/><w:szCs w:val="22"/><w:rtl/>
      <w:lang w:val="fa-IR" w:bidi="fa-IR"/>
    </w:rPr></w:rPrDefault>
    <w:pPrDefault><w:pPr>
      <w:bidi w:val="1"/><w:jc w:val="right"/>
      <w:spacing w:after="80" w:line="276" w:lineRule="auto"/>
    </w:pPr></w:pPrDefault>
  </w:docDefaults>
  <w:style w:type="paragraph" w:default="1" w:styleId="Normal">
    <w:name w:val="Normal"/><w:qFormat/>
    <w:pPr><w:bidi w:val="1"/><w:jc w:val="right"/></w:pPr>
    <w:rPr>
      <w:rFonts w:ascii="Tahoma" w:hAnsi="Tahoma" w:cs="Tahoma" w:hint="cs"/>
      <w:sz w:val="22"/><w:szCs w:val="22"/><w:rtl/>
      <w:lang w:val="fa-IR" w:bidi="fa-IR"/>
    </w:rPr>
  </w:style>
  <w:style w:type="table" w:default="1" w:styleId="TableNormal">
    <w:name w:val="Normal Table"/>
    <w:tblPr>
      <w:bidiVisual w:val="1"/>
      <w:tblCellMar>
        <w:top w:w="40" w:type="dxa"/><w:left w:w="80" w:type="dxa"/>
        <w:bottom w:w="40" w:type="dxa"/><w:right w:w="80" w:type="dxa"/>
      </w:tblCellMar>
    </w:tblPr>
  </w:style>
</w:styles>`;

const SETTINGS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:settings xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:view w:val="print"/>
  <w:zoom w:percent="100"/>
  <w:defaultTabStop w:val="720"/>
  <w:characterSpacingControl w:val="doNotCompress"/>
  <w:hideSpellingErrors/>
  <w:hideGrammaticalErrors/>
  <w:themeFontLang w:val="fa-IR" w:eastAsia="en-US" w:bidi="fa-IR"/>
</w:settings>`;

const FONTS_XML = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<w:fonts xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">
  <w:font w:name="Tahoma"><w:charset w:val="00"/><w:family w:val="swiss"/><w:pitch w:val="variable"/></w:font>
  <w:font w:name="Cambria Math"><w:charset w:val="00"/><w:family w:val="roman"/><w:pitch w:val="variable"/></w:font>
</w:fonts>`;

function contentTypesXml(hasPng: boolean) {
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">
  <Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>
  <Default Extension="xml" ContentType="application/xml"/>
  ${hasPng ? '<Default Extension="png" ContentType="image/png"/>' : ''}
  <Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/>
  <Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/>
  <Override PartName="/word/settings.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.settings+xml"/>
  <Override PartName="/word/fontTable.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.fontTable+xml"/>
</Types>`;
}

const RELS = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/>
</Relationships>`;

function docRelsXml(images: DocImage[]) {
  const extra = images.map((img) =>
    `<Relationship Id="${img.relId}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${img.name.split('/').pop()}"/>`,
  ).join('');
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>
<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">
  <Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>
  <Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/settings" Target="settings.xml"/>
  <Relationship Id="rId3" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/fontTable" Target="fontTable.xml"/>
  ${extra}
</Relationships>`;
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xEDB88320 ^ (c >>> 1)) : (c >>> 1);
    t[i] = c >>> 0;
  }
  return t;
})();

function crc32(data: Uint8Array) {
  let c = 0xFFFFFFFF;
  for (let i = 0; i < data.length; i++) c = CRC_TABLE[(c ^ data[i]) & 0xFF] ^ (c >>> 8);
  return (c ^ 0xFFFFFFFF) >>> 0;
}

function u16(n: number) {
  const b = new Uint8Array(2);
  b[0] = n & 255;
  b[1] = (n >>> 8) & 255;
  return b;
}

function u32(n: number) {
  const b = new Uint8Array(4);
  b[0] = n & 255;
  b[1] = (n >>> 8) & 255;
  b[2] = (n >>> 16) & 255;
  b[3] = (n >>> 24) & 255;
  return b;
}

function concat(parts: Uint8Array[]) {
  const len = parts.reduce((s, p) => s + p.length, 0);
  const out = new Uint8Array(len);
  let o = 0;
  parts.forEach((p) => { out.set(p, o); o += p.length; });
  return out;
}

function zipStore(files: { name: string; data: Uint8Array }[]) {
  const enc = new TextEncoder();
  const locals: Uint8Array[] = [];
  const centrals: Uint8Array[] = [];
  let offset = 0;
  files.forEach((f) => {
    const name = enc.encode(f.name);
    const crc = crc32(f.data);
    const local = concat([
      u32(0x04034b50), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
      u32(crc), u32(f.data.length), u32(f.data.length), u16(name.length), u16(0),
      name, f.data,
    ]);
    locals.push(local);
    centrals.push(concat([
      u32(0x02014b50), u16(20), u16(20), u16(0x0800), u16(0), u16(0), u16(0),
      u32(crc), u32(f.data.length), u32(f.data.length), u16(name.length),
      u16(0), u16(0), u16(0), u16(0), u32(0), u32(offset), name,
    ]));
    offset += local.length;
  });
  const central = concat(centrals);
  const end = concat([
    u32(0x06054b50), u16(0), u16(0), u16(files.length), u16(files.length),
    u32(central.length), u32(offset), u16(0),
  ]);
  return concat([...locals, central, end]);
}

function xmlBytes(s: string) {
  return new TextEncoder().encode(s.replace(/\n\s+/g, '').replace(/>\s+</g, '><'));
}

async function figureXmlFor(q: any, index: number, images: DocImage[]) {
  if (!q?.figure) return '';
  if (String(q.figure.kind || '').toLowerCase() === 'table') return tableFigureDocx(q.figure);
  const drawn = figureSvgMarkup(q.figure);
  if (!drawn) return '';
  try {
    const png = await svgToPngBytes(drawn.svg, drawn.width, drawn.height);
    const relId = `rIdImg${index + 1}`;
    const fileName = `word/media/fig${index + 1}.png`;
    images.push({ name: fileName, data: png.bytes, relId });
    const maxCx = 12 * 360000;
    const naturalCx = Math.round((png.w / 96) * 914400);
    const scale = Math.min(1, maxCx / Math.max(1, naturalCx));
    const cx = Math.round(naturalCx * scale);
    const cy = Math.round((png.h / 96) * 914400 * scale);
    return emptyPara()
      + para(drawingRun(relId, `fig${index + 1}.png`, cx, cy, index + 1), { align: 'center', after: 40 })
      + (drawn.title ? para(drawn.title, { align: 'center', size: 16, after: 40 }) : '');
  } catch {
    return emptyPara() + para(drawn.title || 'شکل', { align: 'center', size: 18 });
  }
}

export async function buildExamDocxBlob(kind: PaperKind, questions: any[], meta: ExamPaperMeta) {
  const images: DocImage[] = [];
  const figXml: string[] = [];
  for (let i = 0; i < questions.length; i++) {
    figXml.push(await figureXmlFor(questions[i], i, images));
  }
  const files: { name: string; data: Uint8Array }[] = [
    { name: '[Content_Types].xml', data: xmlBytes(contentTypesXml(images.length > 0)) },
    { name: '_rels/.rels', data: xmlBytes(RELS) },
    { name: 'word/document.xml', data: new TextEncoder().encode(documentXml(kind, questions, meta, figXml)) },
    { name: 'word/_rels/document.xml.rels', data: xmlBytes(docRelsXml(images)) },
    { name: 'word/styles.xml', data: xmlBytes(STYLES_XML) },
    { name: 'word/settings.xml', data: xmlBytes(SETTINGS_XML) },
    { name: 'word/fontTable.xml', data: xmlBytes(FONTS_XML) },
    ...images.map((img) => ({ name: img.name, data: img.data })),
  ];
  return new Blob([zipStore(files)], {
    type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  });
}
