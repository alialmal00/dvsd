import React from 'react';
import type { QuestionFigure } from '../../types';
import QuestionFigureView from '../QuestionFigure';

const KINDS: { id: string; label: string }[] = [
  { id: '', label: 'بدون شکل' },
  { id: 'image', label: 'تصویر' },
  { id: 'table', label: 'جدول' },
  { id: 'passage', label: 'متن / درک مطلب' },
  { id: 'function', label: 'نمودار تابع' },
  { id: 'grid', label: 'صفحه مختصات' },
  { id: 'scatter', label: 'نقاط' },
  { id: 'line', label: 'نمودار خطی' },
  { id: 'bar', label: 'میله‌ای' },
  { id: 'pie', label: 'دایره‌ای' },
  { id: 'number_line', label: 'محور اعداد' },
  { id: 'geometry', label: 'هندسه' },
  { id: 'circuit', label: 'مدار' },
  { id: 'venn', label: 'ون' },
  { id: 'timeline', label: 'خط زمان' },
  { id: 'periodic', label: 'جدول تناوبی' },
];

export function blankFigure(kind: string): QuestionFigure | null {
  if (!kind) return null;
  if (kind === 'table') return { kind: 'table', title: '', headers: ['ستون ۱', 'ستون ۲'], rows: [['', ''], ['', '']] };
  if (kind === 'function') return { kind: 'function', fn: 'x^2', xMin: -4, xMax: 4, title: 'نمودار' };
  if (kind === 'scatter' || kind === 'grid' || kind === 'line') {
    return { kind, points: [{ x: 1, y: 2 }, { x: 2, y: 3 }, { x: 3, y: 1 }], xLabel: 'x', yLabel: 'y' };
  }
  if (kind === 'bar') return { kind: 'bar', items: [{ label: 'الف', value: 4 }, { label: 'ب', value: 7 }] };
  if (kind === 'pie') return { kind: 'pie', items: [{ label: 'الف', value: 30 }, { label: 'ب', value: 70 }] };
  if (kind === 'number_line') return { kind: 'number_line', min: -5, max: 5, marks: [{ value: 2, label: 'A' }] };
  if (kind === 'geometry') return { kind: 'geometry', shapes: [{ type: 'polygon', points: [[0, 0], [4, 0], [0, 3]], labels: ['A', 'B', 'C'] }] };
  if (kind === 'circuit') return { kind: 'circuit', arrangement: 'series', elements: [{ type: 'battery', label: 'ε', value: '12V' }, { type: 'resistor', label: 'R1', value: '4Ω' }] };
  if (kind === 'image') return { kind: 'image', src: '', title: '' };
  if (kind === 'passage') return { kind: 'passage', title: 'متن', text: '', dir: 'rtl' };
  if (kind === 'timeline') return { kind: 'timeline', events: [{ year: '۱۲۹۹', label: 'رویداد' }, { year: '۱۳۵۷', label: 'رویداد' }] };
  if (kind === 'venn') return { kind: 'venn', sets: [{ label: 'A' }, { label: 'B' }] };
  if (kind === 'periodic') return { kind: 'periodic', symbols: ['H', 'O', 'Na'] };
  return { kind };
}

function compressImage(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    if (file.size > 4 * 1024 * 1024) {
      reject(new Error('حجم تصویر حداکثر ۴ مگابایت'));
      return;
    }
    const img = new Image();
    const url = URL.createObjectURL(file);
    img.onload = () => {
      const max = 1000;
      let w = img.width;
      let h = img.height;
      if (w > max) { h = Math.round(h * max / w); w = max; }
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) { reject(new Error('canvas')); return; }
      ctx.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      resolve(canvas.toDataURL('image/jpeg', 0.72));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('خواندن تصویر')); };
    img.src = url;
  });
}

interface Props {
  value?: QuestionFigure | null;
  onChange: (next: QuestionFigure | null) => void;
}

const QuestionFigureEditor: React.FC<Props> = ({ value, onChange }) => {
  const kind = String(value?.kind || '');
  const set = (patch: Partial<QuestionFigure>) => onChange({ ...(value || { kind }), ...patch, kind: (patch.kind as string) || kind });

  const onImage = async (file?: File | null) => {
    if (!file) return;
    try {
      const src = await compressImage(file);
      set({ kind: 'image', src, title: value?.title || file.name });
    } catch (err: any) {
      window.alert(err?.message || 'بارگذاری تصویر انجام نشد');
    }
  };

  return (
    <div className="qf-ed">
      <label>شکل / جدول / نمودار / تصویر</label>
      <div className="qf-kinds">
        {KINDS.map((k) => (
          <button type="button" key={k.id || 'none'} className={kind === k.id ? 'on' : ''} onClick={() => onChange(blankFigure(k.id))}>{k.label}</button>
        ))}
      </div>

      {kind === 'image' && (
        <div className="qf-block">
          <input value={value?.title || ''} placeholder="عنوان تصویر" onChange={(e) => set({ title: e.target.value })} />
          <input type="file" accept="image/*" onChange={(e) => onImage(e.target.files?.[0])} />
          <small>تصویر فشرده می‌شود و داخل سؤال ذخیره می‌گردد.</small>
        </div>
      )}

      {kind === 'passage' && (
        <div className="qf-block">
          <input value={value?.title || ''} placeholder="عنوان متن" onChange={(e) => set({ title: e.target.value })} />
          <select value={value?.dir || 'rtl'} onChange={(e) => set({ dir: e.target.value })}>
            <option value="rtl">راست‌به‌چپ (فارسی / عربی)</option>
            <option value="ltr">چپ‌به‌راست (انگلیسی)</option>
          </select>
          <textarea rows={5} value={value?.text || ''} placeholder="متن درک مطلب، آیه، شعر یا پاراگراف..." onChange={(e) => set({ text: e.target.value })} />
        </div>
      )}

      {kind === 'table' && (
        <div className="qf-block">
          <input value={value?.title || ''} placeholder="عنوان جدول" onChange={(e) => set({ title: e.target.value })} />
          <small>سرستون‌ها را با ویرگول جدا کنید</small>
          <input
            value={(value?.headers || []).join('، ')}
            onChange={(e) => {
              const headers = e.target.value.split(/[،,]/).map((s) => s.trim());
              const cols = Math.max(headers.length, 1);
              const rows = (value?.rows || [['']]).map((r) => {
                const next = [...(r || [])];
                while (next.length < cols) next.push('');
                return next.slice(0, cols);
              });
              set({ headers, rows });
            }}
          />
          {(value?.rows || []).map((row, i) => (
            <div className="qf-row" key={i}>
              {(value?.headers || ['']).map((_, j) => (
                <input
                  key={j}
                  value={row[j] || ''}
                  placeholder={`خانه ${i + 1}-${j + 1}`}
                  onChange={(e) => {
                    const rows = (value?.rows || []).map((r) => [...r]);
                    rows[i] = rows[i] || [];
                    rows[i][j] = e.target.value;
                    set({ rows });
                  }}
                />
              ))}
              <button type="button" onClick={() => set({ rows: (value?.rows || []).filter((_, x) => x !== i) })}>حذف ردیف</button>
            </div>
          ))}
          <button type="button" className="qf-add" onClick={() => set({ rows: [...(value?.rows || []), (value?.headers || ['']).map(() => '')] })}>افزودن ردیف</button>
        </div>
      )}

      {kind === 'function' && (
        <div className="qf-block">
          <input value={value?.title || ''} placeholder="عنوان" onChange={(e) => set({ title: e.target.value })} />
          <input value={value?.fn || ''} placeholder="f(x) مثلا sin(x) یا x^2" onChange={(e) => set({ fn: e.target.value })} />
          <div className="qf-row">
            <input type="number" value={value?.xMin ?? -4} onChange={(e) => set({ xMin: Number(e.target.value) })} placeholder="x min" />
            <input type="number" value={value?.xMax ?? 4} onChange={(e) => set({ xMax: Number(e.target.value) })} placeholder="x max" />
          </div>
        </div>
      )}

      {(kind === 'scatter' || kind === 'grid' || kind === 'line') && (
        <div className="qf-block">
          <div className="qf-row">
            <input value={value?.xLabel || 'x'} onChange={(e) => set({ xLabel: e.target.value })} />
            <input value={value?.yLabel || 'y'} onChange={(e) => set({ yLabel: e.target.value })} />
          </div>
          <small>هر نقطه: x,y در یک خط</small>
          <textarea
            rows={4}
            value={(value?.points || []).map((p: any) => Array.isArray(p) ? p.join(',') : `${p.x ?? ''},${p.y ?? ''}`).join('\n')}
            onChange={(e) => {
              const points = e.target.value.split('\n').map((line) => {
                const [x, y] = line.split(/[,\s]+/).map(Number);
                return { x, y };
              }).filter((p) => Number.isFinite(p.x) && Number.isFinite(p.y));
              set({ points });
            }}
          />
        </div>
      )}

      {(kind === 'bar' || kind === 'pie') && (
        <div className="qf-block">
          <small>هر سطر: برچسب، مقدار</small>
          <textarea
            rows={4}
            value={(value?.items || []).map((it) => `${it.label || ''}، ${it.value ?? ''}`).join('\n')}
            onChange={(e) => {
              const items = e.target.value.split('\n').map((line) => {
                const parts = line.split(/[،,]/);
                return { label: (parts[0] || '').trim(), value: Number(parts[1]) || 0 };
              }).filter((it) => it.label);
              set({ items });
            }}
          />
        </div>
      )}

      {kind === 'number_line' && (
        <div className="qf-block">
          <div className="qf-row">
            <input type="number" value={value?.min ?? -5} onChange={(e) => set({ min: Number(e.target.value) })} />
            <input type="number" value={value?.max ?? 5} onChange={(e) => set({ max: Number(e.target.value) })} />
          </div>
          <small>علامت‌ها: مقدار،برچسب</small>
          <textarea
            rows={3}
            value={(value?.marks || []).map((m) => `${m.value ?? ''}، ${m.label || ''}`).join('\n')}
            onChange={(e) => {
              const marks = e.target.value.split('\n').map((line) => {
                const parts = line.split(/[،,]/);
                return { value: Number(parts[0]), label: (parts[1] || '').trim() };
              }).filter((m) => Number.isFinite(m.value));
              set({ marks });
            }}
          />
        </div>
      )}

      {kind === 'geometry' && (
        <div className="qf-block">
          <small>رأس‌های چندضلعی: x,y در هر خط — برچسب‌ها با ویرگول</small>
          <textarea
            rows={4}
            value={((value?.shapes || [])[0]?.points || []).map((p: any) => Array.isArray(p) ? p.join(',') : `${p[0]},${p[1]}`).join('\n')}
            onChange={(e) => {
              const points = e.target.value.split('\n').map((line) => line.split(/[,\s]+/).map(Number)).filter((p) => p.length >= 2 && Number.isFinite(p[0]) && Number.isFinite(p[1]));
              const sh = { ...(value?.shapes || [{ type: 'polygon' }])[0], type: 'polygon', points };
              set({ shapes: [sh] });
            }}
          />
          <input
            placeholder="برچسب رأس‌ها مثلا A، B، C"
            value={((value?.shapes || [])[0]?.labels || []).join('، ')}
            onChange={(e) => {
              const labels = e.target.value.split(/[،,]/).map((s) => s.trim()).filter(Boolean);
              const sh = { ...(value?.shapes || [{ type: 'polygon', points: [] }])[0], labels };
              set({ shapes: [sh] });
            }}
          />
        </div>
      )}

      {kind === 'circuit' && (
        <div className="qf-block">
          <select value={value?.arrangement || 'series'} onChange={(e) => set({ arrangement: e.target.value })}>
            <option value="series">سری</option>
            <option value="parallel">موازی</option>
          </select>
          <small>هر قطعه: نوع،برچسب،مقدار</small>
          <textarea
            rows={3}
            value={(value?.elements || []).map((el) => `${el.type || ''}، ${el.label || ''}، ${el.value || ''}`).join('\n')}
            onChange={(e) => {
              const elements = e.target.value.split('\n').map((line) => {
                const p = line.split(/[،,]/).map((s) => s.trim());
                return { type: p[0] || 'resistor', label: p[1] || '', value: p[2] || '' };
              }).filter((el) => el.label || el.value);
              set({ elements });
            }}
          />
        </div>
      )}

      {kind === 'timeline' && (
        <div className="qf-block">
          <small>هر سطر: سال، رویداد</small>
          <textarea
            rows={4}
            value={(value?.events || []).map((ev) => `${ev.year || ''}، ${ev.label || ''}`).join('\n')}
            onChange={(e) => {
              const events = e.target.value.split('\n').map((line) => {
                const p = line.split(/[،,]/);
                return { year: (p[0] || '').trim(), label: (p.slice(1).join('،') || '').trim() };
              }).filter((ev) => ev.year || ev.label);
              set({ events });
            }}
          />
        </div>
      )}

      {kind === 'venn' && (
        <div className="qf-block">
          <input
            placeholder="برچسب مجموعه‌ها با ویرگول"
            value={(value?.sets || []).map((s) => s.label || '').join('، ')}
            onChange={(e) => set({ sets: e.target.value.split(/[،,]/).map((s) => ({ label: s.trim() })).filter((s) => s.label).slice(0, 3) })}
          />
        </div>
      )}

      {kind === 'periodic' && (
        <div className="qf-block">
          <small>نماد عناصر برجسته، با ویرگول: H، O، Na</small>
          <input
            value={(value?.symbols || []).join('، ')}
            onChange={(e) => set({ symbols: e.target.value.split(/[،,]/).map((s) => s.trim()).filter(Boolean) })}
          />
        </div>
      )}

      {value && kind ? (
        <div className="qf-live">
          <small>پیش‌نمایش شکل</small>
          <QuestionFigureView figure={value} />
        </div>
      ) : null}

      <style>{`
        .qf-ed label{display:block;margin-bottom:8px;font-weight:800;color:#334155;font-size:.82rem}
        .qf-kinds{display:flex;flex-wrap:wrap;gap:6px;margin-bottom:10px}
        .qf-kinds button{border:1px solid #e2e8f0;background:#fff;border-radius:999px;padding:6px 10px;font-family:inherit;font-size:.75rem;font-weight:800;color:#334155;cursor:pointer}
        .qf-kinds button.on{background:#1e40af;color:#fff;border-color:#1e40af}
        .qf-block{display:flex;flex-direction:column;gap:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px}
        .qf-block input,.qf-block textarea,.qf-block select{border:1px solid #e2e8f0;border-radius:8px;padding:8px;font-family:inherit}
        .qf-row{display:flex;gap:6px;flex-wrap:wrap}
        .qf-row input{flex:1;min-width:80px}
        .qf-block small{color:#64748b;font-size:.72rem}
        .qf-add,.qf-row button{border:0;background:#eef2ff;color:#1e3a8a;border-radius:8px;padding:6px 10px;font-family:inherit;font-weight:800;cursor:pointer}
        .qf-live{margin-top:10px}
        .qf-live small{display:block;color:#64748b;font-size:.7rem;font-weight:800;margin-bottom:4px}
      `}</style>
    </div>
  );
};

export default QuestionFigureEditor;
