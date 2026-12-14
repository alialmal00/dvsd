import { sampleFunction } from '../utils/mathEval';

export type DrawnFigure = {
  svg: string;
  width: number;
  height: number;
  title: string;
};

function n(v: any, d = 0) {
  const x = Number(v);
  return Number.isFinite(x) ? x : d;
}

function esc(s: any) {
  return String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function asPt(p: any): [number, number] | null {
  if (Array.isArray(p) && p.length >= 2) return [n(p[0]), n(p[1])];
  if (p && typeof p === 'object') return [n(p.x), n(p.y)];
  return null;
}

function niceNum(range: number) {
  const r = Math.abs(range) || 1;
  const exp = Math.floor(Math.log10(r));
  const f = r / 10 ** exp;
  const nf = f < 1.5 ? 1 : f < 3 ? 2 : f < 7 ? 5 : 10;
  return nf * 10 ** exp;
}

function ticks(min: number, max: number, count = 5) {
  const span = max - min || 1;
  const step = niceNum(span / count);
  const start = Math.ceil(min / step) * step;
  const out: number[] = [];
  for (let v = start; v <= max + step * 0.01; v += step) out.push(Number(v.toFixed(8)));
  return out;
}

function fmtTick(v: number) {
  if (Math.abs(v) < 1e-9) return '0';
  const a = Math.abs(v);
  if (Math.abs(v - Math.round(v)) < 1e-6) return String(Math.round(v));
  if (a >= 10) return v.toFixed(1);
  return String(Number(v.toFixed(2)));
}

function wrapSvg(w: number, h: number, inner: string) {
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">
    <rect x="0.5" y="0.5" width="${w - 1}" height="${h - 1}" fill="#fff" stroke="#000" stroke-width="1"/>
    ${inner}
  </svg>`;
}

function axisPlot(
  w: number,
  h: number,
  pad: { l: number; r: number; t: number; b: number },
  xMin: number,
  xMax: number,
  yMin: number,
  yMax: number,
  xLabel: string,
  yLabel: string,
) {
  const iw = w - pad.l - pad.r;
  const ih = h - pad.t - pad.b;
  const sx = (x: number) => pad.l + ((x - xMin) / (xMax - xMin || 1)) * iw;
  const sy = (y: number) => pad.t + ih - ((y - yMin) / (yMax - yMin || 1)) * ih;
  const xt = ticks(xMin, xMax, 6);
  const yt = ticks(yMin, yMax, 5);
  const x0 = xMin <= 0 && xMax >= 0 ? sx(0) : null;
  const y0 = yMin <= 0 && yMax >= 0 ? sy(0) : null;
  const grid = [
    ...xt.map((v) => `<line x1="${sx(v)}" y1="${pad.t}" x2="${sx(v)}" y2="${pad.t + ih}" stroke="#000" stroke-width="0.3" stroke-dasharray="2 3" opacity="0.35"/>`),
    ...yt.map((v) => `<line x1="${pad.l}" y1="${sy(v)}" x2="${pad.l + iw}" y2="${sy(v)}" stroke="#000" stroke-width="0.3" stroke-dasharray="2 3" opacity="0.35"/>`),
  ].join('');
  const axes = `
    <line x1="${pad.l}" y1="${pad.t + ih}" x2="${pad.l + iw}" y2="${pad.t + ih}" stroke="#000" stroke-width="1.2"/>
    <line x1="${pad.l}" y1="${pad.t}" x2="${pad.l}" y2="${pad.t + ih}" stroke="#000" stroke-width="1.2"/>
    ${x0 != null ? `<line x1="${x0}" y1="${pad.t}" x2="${x0}" y2="${pad.t + ih}" stroke="#000" stroke-width="1"/>` : ''}
    ${y0 != null ? `<line x1="${pad.l}" y1="${y0}" x2="${pad.l + iw}" y2="${y0}" stroke="#000" stroke-width="1"/>` : ''}
    <polygon points="${pad.l + iw},${pad.t + ih} ${pad.l + iw - 7},${pad.t + ih - 4} ${pad.l + iw - 7},${pad.t + ih + 4}" fill="#000"/>
    <polygon points="${pad.l},${pad.t} ${pad.l - 4},${pad.t + 7} ${pad.l + 4},${pad.t + 7}" fill="#000"/>
  `;
  const labels = [
    ...xt.map((v) => `<text x="${sx(v)}" y="${h - 6}" text-anchor="middle" font-size="10" font-family="Tahoma,Arial" fill="#000">${fmtTick(v)}</text>`),
    ...yt.map((v) => `<text x="${pad.l - 5}" y="${sy(v) + 3}" text-anchor="end" font-size="10" font-family="Tahoma,Arial" fill="#000">${fmtTick(v)}</text>`),
    xLabel ? `<text x="${pad.l + iw - 4}" y="${h - 18}" text-anchor="end" font-size="11" font-family="Tahoma,Arial" fill="#000">${esc(xLabel)}</text>` : '',
    yLabel ? `<text x="${pad.l + 10}" y="${pad.t + 12}" text-anchor="start" font-size="11" font-family="Tahoma,Arial" fill="#000">${esc(yLabel)}</text>` : '',
  ].join('');
  return { sx, sy, extra: grid + axes + labels };
}

export function figureSvgMarkup(figure: any): DrawnFigure | null {
  if (!figure || typeof figure !== 'object') return null;
  const kind = String(figure.kind || '').toLowerCase();
  const title = String(figure.title || figure.label || '').trim();

  if (kind === 'function' && figure.fn) {
    const pts = sampleFunction(String(figure.fn), n(figure.xMin, -5), n(figure.xMax, 5), 100);
    if (pts.length < 2) return null;
    const w = 360;
    const h = 220;
    const pad = { l: 40, r: 18, t: 16, b: 32 };
    const xs = pts.map((p) => p.x);
    const ys = pts.map((p) => p.y);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const yMin = figure.yMin != null ? n(figure.yMin) : Math.min(...ys);
    const yMax = figure.yMax != null ? n(figure.yMax) : Math.max(...ys);
    const { sx, sy, extra } = axisPlot(w, h, pad, xMin, xMax, yMin, yMax, figure.xLabel || 'x', figure.yLabel || 'y');
    const d = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(2)},${sy(p.y).toFixed(2)}`).join(' ');
    const inner = `${extra}<path d="${d}" fill="none" stroke="#000" stroke-width="1.8"/>`;
    return { svg: wrapSvg(w, h, inner), width: w, height: h, title: title || `y = ${figure.fn}` };
  }

  if (kind === 'scatter') {
    const pts = (figure.points || []).map(asPt).filter(Boolean) as [number, number][];
    if (!pts.length) return null;
    const w = 360;
    const h = 220;
    const pad = { l: 40, r: 18, t: 16, b: 32 };
    const xs = pts.map((p) => p[0]);
    const ys = pts.map((p) => p[1]);
    const xMin = Math.min(...xs, 0);
    const xMax = Math.max(...xs, 1);
    const yMin = Math.min(...ys, 0);
    const yMax = Math.max(...ys, 1);
    const { sx, sy, extra } = axisPlot(w, h, pad, xMin, xMax, yMin, yMax, figure.xLabel || 'x', figure.yLabel || 'y');
    const dots = pts.map((p) => {
      const x = sx(p[0]);
      const y = sy(p[1]);
      const lab = pts.length <= 12 ? `<text x="${x + 6}" y="${y - 6}" font-size="9" font-family="Tahoma,Arial">(${fmtTick(p[0])}, ${fmtTick(p[1])})</text>` : '';
      return `<circle cx="${x}" cy="${y}" r="3.4" fill="#000"/>${lab}`;
    }).join('');
    return { svg: wrapSvg(w, h, extra + dots), width: w, height: h, title };
  }

  if (kind === 'bar') {
    const items = (figure.items || []).slice(0, 12).map((it: any) => ({
      label: String(it.label || ''),
      value: Math.max(0, n(it.value)),
    }));
    if (!items.length) return null;
    const w = 360;
    const rowH = 22;
    const h = Math.max(80, 24 + items.length * rowH);
    const max = Math.max(1, ...items.map((it: any) => it.value));
    const barX = 88;
    const barW = w - barX - 48;
    const rows = items.map((it: any, i: number) => {
      const y = 16 + i * rowH;
      const bw = Math.max(2, (it.value / max) * barW);
      return `<text x="8" y="${y + 12}" font-size="11" font-family="Tahoma,Arial">${esc(it.label)}</text>
        <rect x="${barX}" y="${y + 3}" width="${barW}" height="12" fill="none" stroke="#000"/>
        <rect x="${barX}" y="${y + 3}" width="${bw}" height="12" fill="#000"/>
        <text x="${barX + barW + 6}" y="${y + 13}" font-size="11" font-family="Tahoma,Arial">${fmtTick(it.value)}</text>`;
    }).join('');
    return { svg: wrapSvg(w, h, rows), width: w, height: h, title };
  }

  if (kind === 'number_line') {
    const minV = n(figure.min, -5);
    const maxV = Math.max(n(figure.max, 5), minV + 1);
    const marks = (figure.marks || []).slice(0, 12);
    const w = 380;
    const h = 84;
    const pad = 28;
    const sx = (x: number) => pad + ((x - minV) / (maxV - minV)) * (w - 2 * pad);
    const tickVals = ticks(minV, maxV, Math.min(10, Math.round(maxV - minV) || 5));
    const tickXml = tickVals.map((v) => {
      const x = sx(v);
      return `<line x1="${x}" y1="40" x2="${x}" y2="52" stroke="#000"/><text x="${x}" y="68" text-anchor="middle" font-size="10" font-family="Tahoma,Arial">${fmtTick(v)}</text>`;
    }).join('');
    const markXml = marks.map((m: any) => {
      const x = sx(n(m.value));
      return `<polygon points="${x},40 ${x - 6},28 ${x + 6},28" fill="#000"/>
        <text x="${x}" y="22" text-anchor="middle" font-size="11" font-family="Tahoma,Arial">${esc(m.label || fmtTick(n(m.value)))}</text>`;
    }).join('');
    const inner = `<line x1="${pad}" y1="46" x2="${w - pad}" y2="46" stroke="#000" stroke-width="1.6"/>
      <polygon points="${w - pad},46 ${w - pad - 8},42 ${w - pad - 8},50" fill="#000"/>${tickXml}${markXml}`;
    return { svg: wrapSvg(w, h, inner), width: w, height: h, title };
  }

  if (kind === 'geometry') {
    const shapes = Array.isArray(figure.shapes) ? figure.shapes.slice(0, 12) : [];
    const all: [number, number][] = [];
    shapes.forEach((sh: any) => {
      (sh.points || []).forEach((p: any) => { const pt = asPt(p); if (pt) all.push(pt); });
      if (sh.center) { const c = asPt(sh.center); if (c) all.push(c); }
    });
    if (!all.length) return null;
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    const xMin = Math.min(...xs) - 1;
    const xMax = Math.max(...xs) + 1;
    const yMin = Math.min(...ys) - 1;
    const yMax = Math.max(...ys) + 1;
    const w = 340;
    const h = 240;
    const pad = { l: 28, r: 16, t: 16, b: 28 };
    const { sx, sy, extra } = axisPlot(w, h, pad, xMin, xMax, yMin, yMax, 'x', 'y');
    const inner = shapes.map((sh: any) => {
      const type = String(sh.type || 'polygon');
      if (type === 'circle' && sh.center) {
        const c = asPt(sh.center);
        if (!c) return '';
        const r = Math.abs(n(sh.r, 1));
        const rx = Math.abs(sx(c[0] + r) - sx(c[0]));
        return `<circle cx="${sx(c[0])}" cy="${sy(c[1])}" r="${rx}" fill="none" stroke="#000" stroke-width="1.6"/>${sh.label ? `<text x="${sx(c[0])}" y="${sy(c[1]) - 8}" text-anchor="middle" font-size="12" font-family="Tahoma,Arial">${esc(sh.label)}</text>` : ''}`;
      }
      const pts = (sh.points || []).map(asPt).filter(Boolean) as [number, number][];
      if (type === 'line' && pts.length >= 2) {
        return `<line x1="${sx(pts[0][0])}" y1="${sy(pts[0][1])}" x2="${sx(pts[1][0])}" y2="${sy(pts[1][1])}" stroke="#000" stroke-width="1.6"/>`;
      }
      if (pts.length >= 2) {
        const d = pts.map((p, idx) => `${idx ? 'L' : 'M'}${sx(p[0])},${sy(p[1])}`).join(' ') + (type === 'polygon' ? ' Z' : '');
        const labels = (sh.labels || []).map((lb: any, li: number) => pts[li]
          ? `<text x="${sx(pts[li][0]) + 4}" y="${sy(pts[li][1]) - 6}" font-size="12" font-family="Tahoma,Arial">${esc(lb)}</text>`
          : '').join('');
        return `<path d="${d}" fill="none" stroke="#000" stroke-width="1.6"/>${labels}`;
      }
      return '';
    }).join('');
    return { svg: wrapSvg(w, h, extra + inner), width: w, height: h, title };
  }

  if (kind === 'circuit') {
    const els = (figure.elements || []).slice(0, 8);
    if (!els.length) return null;
    const parallel = String(figure.arrangement || '') === 'parallel';
    const w = 380;
    const h = parallel ? 50 + els.length * 36 : 90;
    const inner = parallel
      ? `<line x1="28" y1="16" x2="28" y2="${h - 16}" stroke="#000" stroke-width="1.6"/>
         <line x1="${w - 28}" y1="16" x2="${w - 28}" y2="${h - 16}" stroke="#000" stroke-width="1.6"/>
         ${els.map((el: any, i: number) => {
           const y = 28 + i * 36;
           return `<line x1="28" y1="${y}" x2="90" y2="${y}" stroke="#000" stroke-width="1.6"/>
             <rect x="90" y="${y - 11}" width="80" height="22" fill="#fff" stroke="#000"/>
             <text x="130" y="${y + 4}" text-anchor="middle" font-size="11" font-family="Tahoma,Arial">${esc(el.label || el.type || '')}</text>
             <line x1="170" y1="${y}" x2="${w - 28}" y2="${y}" stroke="#000" stroke-width="1.6"/>
             <text x="210" y="${y - 14}" font-size="10" font-family="Tahoma,Arial">${esc(el.value || '')}</text>`;
         }).join('')}`
      : `<line x1="16" y1="40" x2="${w - 16}" y2="40" stroke="#000" stroke-width="1.6"/>
         ${els.map((el: any, i: number) => {
           const x = 28 + i * 80;
           return `<rect x="${x}" y="28" width="64" height="24" fill="#fff" stroke="#000"/>
             <text x="${x + 32}" y="44" text-anchor="middle" font-size="11" font-family="Tahoma,Arial">${esc(el.label || el.type || '')}</text>
             <text x="${x + 32}" y="68" text-anchor="middle" font-size="10" font-family="Tahoma,Arial">${esc(el.value || '')}</text>`;
         }).join('')}`;
    return { svg: wrapSvg(w, h, inner), width: w, height: h, title };
  }

  return null;
}

export function figureTableData(figure: any) {
  if (!figure || String(figure.kind || '').toLowerCase() !== 'table') return null;
  const headers = (figure.headers || []).map((h: any) => String(h || ''));
  const rows = (figure.rows || []).slice(0, 12);
  if (!headers.length && !rows.length) return null;
  return { title: String(figure.title || figure.label || '').trim(), headers, rows };
}

export async function svgToPngBytes(svg: string, width: number, height: number) {
  const blob = new Blob([svg], { type: 'image/svg+xml;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('svg'));
      el.src = url;
    });
    const scale = 2;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(width * scale));
    canvas.height = Math.max(1, Math.round(height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('canvas');
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob((b) => (b ? resolve(b) : reject(new Error('png'))), 'image/png');
    });
    return { bytes: new Uint8Array(await png.arrayBuffer()), w: width, h: height };
  } finally {
    URL.revokeObjectURL(url);
  }
}
