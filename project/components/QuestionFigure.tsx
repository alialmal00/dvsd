// components/QuestionFigure.tsx
import React, { useMemo } from 'react';
import { sampleFunction } from '../utils/mathEval';

export type QuestionFigureData = {
  kind?: string;
  fn?: string;
  xMin?: number;
  xMax?: number;
  yMin?: number;
  yMax?: number;
  label?: string;
  title?: string;
  xLabel?: string;
  yLabel?: string;
  points?: Array<{ x?: number; y?: number } | number[]>;
  items?: Array<{ label?: string; value?: number }>;
  headers?: string[];
  rows?: string[][];
  min?: number;
  max?: number;
  marks?: Array<{ value?: number; label?: string }>;
  arrangement?: string;
  elements?: Array<{ type?: string; label?: string; value?: string }>;
  shapes?: Array<{
    type?: string;
    points?: number[][];
    center?: number[];
    r?: number;
    label?: string;
    labels?: string[];
  }>;
  src?: string;
  text?: string;
  dir?: string;
  symbols?: string[];
  events?: Array<{ year?: string; label?: string }>;
  sets?: Array<{ label?: string }>;
};

function num(v: any, fallback = 0) {
  const n = Number(v);
  return Number.isFinite(n) ? n : fallback;
}

function asPoint(p: any): [number, number] | null {
  if (Array.isArray(p) && p.length >= 2) return [num(p[0]), num(p[1])];
  if (p && typeof p === 'object') return [num(p.x), num(p.y)];
  return null;
}

const QuestionFigure: React.FC<{ figure: QuestionFigureData }> = ({ figure }) => {
  const kind = String(figure?.kind || '').toLowerCase();
  const title = figure?.title || figure?.label || '';

  const functionPlot = useMemo(() => {
    if (kind !== 'function' || !figure.fn) return null;
    const pts = sampleFunction(figure.fn, num(figure.xMin, -5), num(figure.xMax, 5), 90);
    if (pts.length < 2) return null;
    return pts;
  }, [kind, figure.fn, figure.xMin, figure.xMax]);

  if (kind === 'function' && functionPlot) {
    const xs = functionPlot.map((p) => p.x);
    const ys = functionPlot.map((p) => p.y);
    const xMin = Math.min(...xs);
    const xMax = Math.max(...xs);
    const yMin = figure.yMin != null ? num(figure.yMin) : Math.min(...ys);
    const yMax = figure.yMax != null ? num(figure.yMax) : Math.max(...ys);
    const w = 320;
    const h = 200;
    const pad = 28;
    const sx = (x: number) => pad + ((x - xMin) / (xMax - xMin || 1)) * (w - 2 * pad);
    const sy = (y: number) => h - pad - ((y - yMin) / (yMax - yMin || 1)) * (h - 2 * pad);
    const d = functionPlot.map((p, i) => `${i ? 'L' : 'M'}${sx(p.x).toFixed(1)},${sy(p.y).toFixed(1)}`).join(' ');
    const x0 = xMin <= 0 && xMax >= 0 ? sx(0) : null;
    const y0 = yMin <= 0 && yMax >= 0 ? sy(0) : null;
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: 360, background: '#f8fafc', borderRadius: 12 }}>
          {x0 != null ? <line x1={x0} y1={pad} x2={x0} y2={h - pad} stroke="#94a3b8" strokeWidth="1" /> : null}
          {y0 != null ? <line x1={pad} y1={y0} x2={w - pad} y2={y0} stroke="#94a3b8" strokeWidth="1" /> : null}
          <path d={d} fill="none" stroke="#2563eb" strokeWidth="2.2" />
        </svg>
      </div>
    );
  }

  if (kind === 'scatter' || kind === 'grid' || kind === 'line') {
    const pts = (figure.points || []).map(asPoint).filter(Boolean) as [number, number][];
    if (pts.length < 1 && kind !== 'grid') return null;
    const xs = pts.length ? pts.map((p) => p[0]) : [0, 5];
    const ys = pts.length ? pts.map((p) => p[1]) : [0, 5];
    const xMin = Math.min(...xs, 0);
    const xMax = Math.max(...xs, 1);
    const yMin = Math.min(...ys, 0);
    const yMax = Math.max(...ys, 1);
    const w = 320;
    const h = 220;
    const pad = 28;
    const sx = (x: number) => pad + ((x - xMin) / (xMax - xMin || 1)) * (w - 2 * pad);
    const sy = (y: number) => h - pad - ((y - yMin) / (yMax - yMin || 1)) * (h - 2 * pad);
    const xTicks = Array.from({ length: 6 }, (_, i) => xMin + (i * (xMax - xMin)) / 5);
    const yTicks = Array.from({ length: 6 }, (_, i) => yMin + (i * (yMax - yMin)) / 5);
    const path = pts.map((p, i) => `${i ? 'L' : 'M'}${sx(p[0]).toFixed(1)},${sy(p[1]).toFixed(1)}`).join(' ');
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: 360, background: '#f8fafc', borderRadius: 12 }}>
          {xTicks.map((t, i) => <line key={`vx${i}`} x1={sx(t)} y1={pad} x2={sx(t)} y2={h - pad} stroke="#e2e8f0" />)}
          {yTicks.map((t, i) => <line key={`hy${i}`} x1={pad} y1={sy(t)} x2={w - pad} y2={sy(t)} stroke="#e2e8f0" />)}
          <line x1={pad} y1={h - pad} x2={w - pad} y2={h - pad} stroke="#334155" />
          <line x1={pad} y1={pad} x2={pad} y2={h - pad} stroke="#334155" />
          {kind === 'line' && pts.length >= 2 ? <path d={path} fill="none" stroke="#1e40af" strokeWidth="2.2" /> : null}
          {pts.map((p, i) => (
            <g key={i}>
              <circle cx={sx(p[0])} cy={sy(p[1])} r="4" fill="#1e40af" />
              <text x={sx(p[0]) + 6} y={sy(p[1]) - 6} fontSize="10" fill="#334155">({p[0]},{p[1]})</text>
            </g>
          ))}
        </svg>
        <div className="q-figure-axis">{figure.xLabel || 'x'} / {figure.yLabel || 'y'}</div>
      </div>
    );
  }

  if (kind === 'pie') {
    const items = (figure.items || []).slice(0, 10).map((it) => ({
      label: String(it.label || ''),
      value: Math.max(0, num(it.value)),
    })).filter((it) => it.value > 0);
    if (!items.length) return null;
    const total = items.reduce((s, it) => s + it.value, 0) || 1;
    const colors = ['#1e40af', '#0f766e', '#b45309', '#7c3aed', '#be123c', '#0369a1', '#4d7c0f', '#c2410c'];
    const cx = 90;
    const cy = 90;
    const r = 70;
    let acc = 0;
    const slices = items.map((it, i) => {
      const start = acc / total;
      acc += it.value;
      const end = acc / total;
      const a1 = start * Math.PI * 2 - Math.PI / 2;
      const a2 = end * Math.PI * 2 - Math.PI / 2;
      const large = end - start > 0.5 ? 1 : 0;
      const x1 = cx + r * Math.cos(a1);
      const y1 = cy + r * Math.sin(a1);
      const x2 = cx + r * Math.cos(a2);
      const y2 = cy + r * Math.sin(a2);
      return { d: `M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${large} 1 ${x2} ${y2} Z`, color: colors[i % colors.length], label: it.label, value: it.value };
    });
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <div className="q-pie">
          <svg viewBox="0 0 180 180" width="180" height="180">
            {slices.map((s, i) => <path key={i} d={s.d} fill={s.color} />)}
          </svg>
          <ul>
            {slices.map((s, i) => (
              <li key={i}><i style={{ background: s.color }} />{s.label} — {s.value}</li>
            ))}
          </ul>
        </div>
      </div>
    );
  }

  if (kind === 'bar') {
    const items = (figure.items || []).slice(0, 12).map((it) => ({
      label: String(it.label || ''),
      value: Math.max(0, num(it.value)),
    }));
    if (!items.length) return null;
    const max = Math.max(...items.map((i) => i.value), 1);
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <div className="q-bars">
          {items.map((it, i) => (
            <div key={i} className="q-bar-row">
              <span>{it.label}</span>
              <div className="q-bar-track"><div className="q-bar-fill" style={{ width: `${(it.value / max) * 100}%` }} /></div>
              <b>{it.value}</b>
            </div>
          ))}
        </div>
      </div>
    );
  }

  if (kind === 'table') {
    const headers = (figure.headers || []).map((h) => String(h || ''));
    const rows = (figure.rows || []).slice(0, 10).map((r) => (Array.isArray(r) ? r.map((c) => String(c ?? '')) : []));
    if (!headers.length && !rows.length) return null;
    const cols = Math.max(headers.length, ...rows.map((r) => r.length), 1);
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <div className="q-table-wrap">
          <table className="q-table">
            {headers.length ? <thead><tr>{Array.from({ length: cols }).map((_, i) => <th key={i}>{headers[i] || ''}</th>)}</tr></thead> : null}
            <tbody>
              {rows.map((r, i) => <tr key={i}>{Array.from({ length: cols }).map((_, j) => <td key={j}>{r[j] || ''}</td>)}</tr>)}
            </tbody>
          </table>
        </div>
      </div>
    );
  }

  if (kind === 'number_line') {
    const minV = num(figure.min, -5);
    const maxV = Math.max(num(figure.max, 5), minV + 1);
    const marks = (figure.marks || []).slice(0, 12);
    const w = 340;
    const h = 70;
    const pad = 24;
    const sx = (x: number) => pad + ((x - minV) / (maxV - minV)) * (w - 2 * pad);
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: 380 }}>
          <line x1={pad} y1={36} x2={w - pad} y2={36} stroke="#334155" strokeWidth="2" />
          <polygon points={`${w - pad},36 ${w - pad - 8},32 ${w - pad - 8},40`} fill="#334155" />
          {Array.from({ length: Math.floor(maxV - minV) + 1 }).map((_, i) => {
            const v = minV + i;
            const x = sx(v);
            return <g key={i}><line x1={x} y1={30} x2={x} y2={42} stroke="#64748b" /><text x={x} y={58} textAnchor="middle" fontSize="10" fill="#64748b">{v}</text></g>;
          })}
          {marks.map((m, i) => {
            const x = sx(num(m.value));
            return <g key={`m${i}`}><circle cx={x} cy={36} r="5" fill="#dc2626" /><text x={x} y={18} textAnchor="middle" fontSize="11" fill="#b91c1c">{m.label || ''}</text></g>;
          })}
        </svg>
      </div>
    );
  }

  if (kind === 'circuit') {
    const els = (figure.elements || []).slice(0, 8);
    if (!els.length) return null;
    const parallel = String(figure.arrangement || '') === 'parallel';
    const w = 360;
    const h = parallel ? 70 + els.length * 36 : 90;
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: 400, background: '#f8fafc', borderRadius: 12 }}>
          {parallel ? (
            <>
              <line x1="30" y1="20" x2="30" y2={h - 20} stroke="#334155" strokeWidth="2" />
              <line x1={w - 30} y1="20" x2={w - 30} y2={h - 20} stroke="#334155" strokeWidth="2" />
              {els.map((el, i) => {
                const y = 28 + i * 36;
                return (
                  <g key={i}>
                    <line x1="30" y1={y} x2="80" y2={y} stroke="#334155" strokeWidth="2" />
                    <rect x="80" y={y - 10} width="70" height="20" rx="3" fill="#fff" stroke="#2563eb" />
                    <text x="115" y={y + 4} textAnchor="middle" fontSize="10" fill="#1e3a8a">{el.label || el.type}</text>
                    <line x1="150" y1={y} x2={w - 30} y2={y} stroke="#334155" strokeWidth="2" />
                    <text x="200" y={y - 14} fontSize="10" fill="#475569">{el.value || ''}</text>
                  </g>
                );
              })}
            </>
          ) : (
            <>
              <line x1="20" y1="45" x2={w - 20} y2="45" stroke="#334155" strokeWidth="2" />
              {els.map((el, i) => {
                const x = 40 + i * 70;
                return (
                  <g key={i}>
                    <rect x={x} y="33" width="54" height="24" rx="3" fill="#fff" stroke="#2563eb" />
                    <text x={x + 27} y="49" textAnchor="middle" fontSize="10" fill="#1e3a8a">{el.label || el.type}</text>
                    <text x={x + 27} y="72" textAnchor="middle" fontSize="10" fill="#475569">{el.value || ''}</text>
                  </g>
                );
              })}
            </>
          )}
        </svg>
      </div>
    );
  }

  if (kind === 'geometry') {
    const shapes = Array.isArray(figure.shapes) ? figure.shapes.slice(0, 12) : [];
    const all: [number, number][] = [];
    shapes.forEach((sh) => {
      (sh.points || []).forEach((p) => {
        const pt = asPoint(p);
        if (pt) all.push(pt);
      });
      if (sh.center) {
        const c = asPoint(sh.center);
        if (c) all.push(c);
      }
    });
    if (!all.length) return null;
    const xs = all.map((p) => p[0]);
    const ys = all.map((p) => p[1]);
    const xMin = Math.min(...xs) - 1;
    const xMax = Math.max(...xs) + 1;
    const yMin = Math.min(...ys) - 1;
    const yMax = Math.max(...ys) + 1;
    const w = 320;
    const h = 220;
    const pad = 24;
    const sx = (x: number) => pad + ((x - xMin) / (xMax - xMin || 1)) * (w - 2 * pad);
    const sy = (y: number) => h - pad - ((y - yMin) / (yMax - yMin || 1)) * (h - 2 * pad);
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <svg viewBox={`0 0 ${w} ${h}`} width="100%" style={{ maxWidth: 360, background: '#f8fafc', borderRadius: 12 }}>
          {shapes.map((sh, i) => {
            const type = String(sh.type || 'polygon');
            if (type === 'circle' && sh.center) {
              const c = asPoint(sh.center);
              if (!c) return null;
              const r = Math.abs(num(sh.r, 1));
              const rx = Math.abs(sx(c[0] + r) - sx(c[0]));
              return <g key={i}><circle cx={sx(c[0])} cy={sy(c[1])} r={rx} fill="none" stroke="#2563eb" strokeWidth="2" />{sh.label ? <text x={sx(c[0])} y={sy(c[1]) - 8} textAnchor="middle" fontSize="12" fill="#334155">{sh.label}</text> : null}</g>;
            }
            const pts = (sh.points || []).map(asPoint).filter(Boolean) as [number, number][];
            if (type === 'line' && pts.length >= 2) {
              return <line key={i} x1={sx(pts[0][0])} y1={sy(pts[0][1])} x2={sx(pts[1][0])} y2={sy(pts[1][1])} stroke="#0f766e" strokeWidth="2" />;
            }
            if (pts.length >= 2) {
              const d = pts.map((p, idx) => `${idx ? 'L' : 'M'}${sx(p[0])},${sy(p[1])}`).join(' ') + (type === 'polygon' ? ' Z' : '');
              return (
                <g key={i}>
                  <path d={d} fill="rgba(37,99,235,.08)" stroke="#2563eb" strokeWidth="2" />
                  {(sh.labels || []).map((lb, li) => pts[li] ? <text key={li} x={sx(pts[li][0])} y={sy(pts[li][1]) - 6} fontSize="12" fill="#1e293b">{lb}</text> : null)}
                </g>
              );
            }
            return null;
          })}
        </svg>
      </div>
    );
  }

  if (kind === 'image' && figure.src) {
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <img src={figure.src} alt={title || 'شکل سؤال'} className="q-img" />
      </div>
    );
  }

  if (kind === 'passage' && figure.text) {
    return (
      <div className="q-figure q-passage" dir={figure.dir || 'rtl'}>
        {title ? <div className="q-figure-title">{title}</div> : null}
        <p>{figure.text}</p>
      </div>
    );
  }

  if (kind === 'timeline') {
    const events = (figure.events || []).slice(0, 10);
    if (!events.length) return null;
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <ol className="q-time">
          {events.map((ev, i) => (
            <li key={i}><b>{ev.year || ''}</b><span>{ev.label || ''}</span></li>
          ))}
        </ol>
      </div>
    );
  }

  if (kind === 'venn') {
    const sets = (figure.sets || [{ label: 'A' }, { label: 'B' }]).slice(0, 3);
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <svg viewBox="0 0 260 160" width="100%" style={{ maxWidth: 320 }}>
          <circle cx="100" cy="80" r="58" fill="rgba(30,64,175,.18)" stroke="#1e40af" />
          <circle cx="160" cy="80" r="58" fill="rgba(15,118,110,.18)" stroke="#0f766e" />
          {sets[2] ? <circle cx="130" cy="120" r="52" fill="rgba(180,83,9,.14)" stroke="#b45309" /> : null}
          <text x="70" y="80" fontSize="12" fill="#1e3a8a">{sets[0]?.label || 'A'}</text>
          <text x="175" y="80" fontSize="12" fill="#115e59">{sets[1]?.label || 'B'}</text>
        </svg>
      </div>
    );
  }

  if (kind === 'periodic') {
    const hi = new Set((figure.symbols || []).map((s) => String(s).trim()));
    const cells = ['H','He','Li','Be','B','C','N','O','F','Ne','Na','Mg','Al','Si','P','S','Cl','Ar','K','Ca','Fe','Cu','Zn','Br','Ag','I','Au','Pb'];
    return (
      <div className="q-figure">
        {title ? <div className="q-figure-title">{title}</div> : null}
        <div className="q-periodic">
          {cells.map((el) => <span key={el} className={hi.has(el) ? 'on' : ''}>{el}</span>)}
        </div>
      </div>
    );
  }

  return null;
};

export default QuestionFigure;

export const figureStyles = `
.q-figure{margin:12px 0;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px}
.q-figure-title{font-size:.82rem;color:#475569;margin-bottom:6px;font-weight:700}
.q-figure-axis{font-size:.72rem;color:#64748b;margin-top:4px;text-align:center}
.q-bars{display:flex;flex-direction:column;gap:8px}
.q-bar-row{display:grid;grid-template-columns:72px 1fr 36px;gap:8px;align-items:center;font-size:.8rem}
.q-bar-track{height:10px;background:#e2e8f0;border-radius:99px;overflow:hidden}
.q-bar-fill{height:100%;background:linear-gradient(90deg,#2563eb,#7c3aed);border-radius:99px}
.q-table-wrap{overflow-x:auto}
.q-table{width:100%;border-collapse:collapse;font-size:.82rem}
.q-table th,.q-table td{border:1px solid #cbd5e1;padding:6px 8px;text-align:center}
.q-table th{background:#e2e8f0;font-weight:800}
.q-pie{display:flex;gap:14px;align-items:center;flex-wrap:wrap}
.q-pie ul{list-style:none;margin:0;padding:0;font-size:.8rem;color:#334155}
.q-pie li{display:flex;align-items:center;gap:6px;margin:4px 0}
.q-pie i{width:10px;height:10px;border-radius:99px;display:inline-block}
.q-img{max-width:100%;border-radius:10px;display:block}
.q-passage p{margin:0;white-space:pre-wrap;line-height:1.9;font-size:.92rem;color:#1e293b}
.q-time{list-style:none;margin:0;padding:0;border-right:2px solid #1e40af}
.q-time li{padding:6px 12px;display:flex;gap:10px}
.q-time b{color:#1e40af;min-width:64px}
.q-periodic{display:flex;flex-wrap:wrap;gap:6px}
.q-periodic span{width:36px;height:36px;border:1px solid #cbd5e1;border-radius:8px;display:flex;align-items:center;justify-content:center;font-size:.75rem;font-weight:800;color:#334155;background:#fff}
.q-periodic span.on{background:#1e40af;color:#fff;border-color:#1e40af}
`;

