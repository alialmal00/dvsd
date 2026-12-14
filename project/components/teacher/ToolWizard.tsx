import React, { useMemo, useState } from 'react';
import { FiX } from 'react-icons/fi';
import RichContent from '../RichContent';
import type { QuestionTool, WizardId } from '../../utils/questionTools';

const B = String.fromCharCode(92);

function dollar(inner: string) {
  return `$${inner}$`;
}

function build(id: WizardId, f: Record<string, string>): string {
  const g = (k: string, d = '') => String(f[k] ?? d).trim();
  switch (id) {
    case 'frac': return dollar(`${B}dfrac{${g('a', 'a')}}{${g('b', 'b')}}`);
    case 'pow': return dollar(`${g('base', 'x')}^{${g('exp', '2')}}`);
    case 'sub': return dollar(`${g('base', 'a')}_{${g('n', 'n')}}`);
    case 'sqrt': return dollar(`${B}sqrt{${g('x', 'x')}}`);
    case 'nroot': return dollar(`${B}sqrt[${g('n', 'n')}]{${g('x', 'x')}}`);
    case 'lim': return dollar(`${B}displaystyle ${B}lim_{${g('var', 'x')} ${B}to ${g('to', '0')}} ${g('expr', 'f(x)')}`);
    case 'int': return dollar(`${B}displaystyle ${B}int_{${g('a', 'a')}}^{${g('b', 'b')}} ${g('expr', 'f(x)')}\\,d${g('var', 'x')}`);
    case 'sum': return dollar(`${B}displaystyle ${B}sum_{${g('i', 'n')}=${g('a', '1')}}^{${g('b', `${B}infty`)}} ${g('expr', 'a_n')}`);
    case 'prod': return dollar(`${B}displaystyle ${B}prod_{${g('i', 'i')}=${g('a', '1')}}^{${g('b', 'n')}} ${g('expr', 'a_i')}`);
    case 'log': return dollar(`${B}log_{${g('base', '10')}} ${g('x', 'x')}`);
    case 'mat': {
      const r = Math.max(1, Math.min(5, Number(g('rows', '2')) || 2));
      const c = Math.max(1, Math.min(5, Number(g('cols', '2')) || 2));
      const cells = g('cells', Array.from({ length: r * c }, (_, i) => String.fromCharCode(97 + i)).join(' ')).split(/[\s,]+/);
      const rows: string[] = [];
      for (let i = 0; i < r; i++) rows.push(Array.from({ length: c }, (_, j) => cells[i * c + j] || '0').join(' & '));
      return dollar(`${B}begin{pmatrix}${rows.join(` ${B}${B} `)}${B}end{pmatrix}`);
    }
    case 'binom': return dollar(`${B}binom{${g('n', 'n')}}{${g('k', 'k')}}`);
    case 'piece': {
      const lines = g('rows', 'x^2 , x>=0\n-x , x<0').split('\n').map((ln) => {
        const [a, b] = ln.split(/[,،]/);
        return `${(a || '').trim()} & ${(b || '').trim()}`;
      });
      return dollar(`f(x)=${B}begin{cases} ${lines.join(` ${B}${B} `)} ${B}end{cases}`);
    }
    case 'system': {
      const lines = g('rows', 'x+y=1\n2x-y=0').split('\n').map((ln) => ln.trim()).filter(Boolean);
      return dollar(`${B}begin{cases} ${lines.join(` ${B}${B} `)} ${B}end{cases}`);
    }
    case 'vec': return dollar(`${B}vec{${g('v', 'a')}}`);
    case 'chem': return dollar(`${B}ce{${g('f', 'H2O')}}`);
    case 'react': return dollar(`${B}ce{${g('left', 'H2 + Cl2')} ${g('arrow', '->')} ${g('right', '2HCl')}}`);
    case 'unit': return dollar(`${B}mathrm{${g('u', 'm/s')}}`);
    default: return '';
  }
}

const FIELDS: Record<WizardId, { key: string; label: string; placeholder?: string; area?: boolean }[]> = {
  frac: [{ key: 'a', label: 'صورت' }, { key: 'b', label: 'مخرج' }],
  pow: [{ key: 'base', label: 'پایه', placeholder: 'x' }, { key: 'exp', label: 'توان', placeholder: '2' }],
  sub: [{ key: 'base', label: 'نماد' }, { key: 'n', label: 'اندیس' }],
  sqrt: [{ key: 'x', label: 'زیر رادیکال' }],
  nroot: [{ key: 'n', label: 'شاخص ریشه' }, { key: 'x', label: 'عدد' }],
  lim: [{ key: 'var', label: 'متغیر', placeholder: 'x' }, { key: 'to', label: 'میل به', placeholder: '0' }, { key: 'expr', label: 'عبارت' }],
  int: [{ key: 'a', label: 'از' }, { key: 'b', label: 'تا' }, { key: 'expr', label: 'انتگرال‌ده' }, { key: 'var', label: 'd؟', placeholder: 'x' }],
  sum: [{ key: 'i', label: 'شاخص' }, { key: 'a', label: 'از' }, { key: 'b', label: 'تا' }, { key: 'expr', label: 'جمله' }],
  prod: [{ key: 'i', label: 'شاخص' }, { key: 'a', label: 'از' }, { key: 'b', label: 'تا' }, { key: 'expr', label: 'جمله' }],
  log: [{ key: 'base', label: 'پایه' }, { key: 'x', label: 'آرگومان' }],
  mat: [{ key: 'rows', label: 'تعداد سطر', placeholder: '2' }, { key: 'cols', label: 'تعداد ستون', placeholder: '2' }, { key: 'cells', label: 'خانه‌ها با فاصله', placeholder: 'a b c d', area: true }],
  binom: [{ key: 'n', label: 'n' }, { key: 'k', label: 'k' }],
  piece: [{ key: 'rows', label: 'هر سطر: عبارت، شرط', area: true, placeholder: 'x^2 , x>=0\n-x , x<0' }],
  system: [{ key: 'rows', label: 'هر معادله یک سطر', area: true, placeholder: 'x+y=1\n2x-y=0' }],
  vec: [{ key: 'v', label: 'نماد بردار' }],
  chem: [{ key: 'f', label: 'فرمول', placeholder: 'H2SO4' }],
  react: [{ key: 'left', label: 'طرف چپ' }, { key: 'arrow', label: 'پیکان', placeholder: '-> یا <=>' }, { key: 'right', label: 'طرف راست' }],
  unit: [{ key: 'u', label: 'واحد', placeholder: 'm/s^2' }],
};

interface Props {
  tool: QuestionTool;
  onInsert: (latex: string) => void;
  onClose: () => void;
}

const ToolWizard: React.FC<Props> = ({ tool, onInsert, onClose }) => {
  const id = tool.wizard as WizardId;
  const fields = FIELDS[id] || [];
  const [vals, setVals] = useState<Record<string, string>>({});
  const latex = useMemo(() => build(id, vals), [id, vals]);

  return (
    <div className="tw-back" onClick={onClose}>
      <div className="tw" onClick={(e) => e.stopPropagation()}>
        <header>
          <strong>{tool.label}</strong>
          <button type="button" onClick={onClose}><FiX /></button>
        </header>
        <p>مقدارها را پر کنید؛ پیش‌نمایش زنده است. لازم نیست لاتک بلد باشید.</p>
        <div className="tw-fields">
          {fields.map((f) => (
            <label key={f.key}>
              {f.label}
              {f.area
                ? <textarea rows={4} placeholder={f.placeholder} value={vals[f.key] || ''} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} />
                : <input placeholder={f.placeholder} value={vals[f.key] || ''} onChange={(e) => setVals((v) => ({ ...v, [f.key]: e.target.value }))} />}
            </label>
          ))}
        </div>
        <div className="tw-prev">
          <small>پیش‌نمایش</small>
          <RichContent text={latex} />
        </div>
        <footer>
          <button type="button" onClick={onClose}>انصراف</button>
          <button type="button" className="ok" disabled={!latex} onClick={() => latex && onInsert(latex)}>درج در محل انتخاب‌شده</button>
        </footer>
      </div>
      <style>{`
        .tw-back{position:fixed;inset:0;background:rgba(15,23,42,.45);display:flex;align-items:center;justify-content:center;z-index:80;padding:16px}
        .tw{background:#fff;border-radius:18px;max-width:460px;width:100%;padding:16px;box-shadow:0 20px 50px rgba(15,23,42,.2)}
        .tw header{display:flex;justify-content:space-between;align-items:center}
        .tw header strong{color:#1e3a8a}
        .tw header button{border:0;background:none;cursor:pointer}
        .tw p{color:#64748b;font-size:.82rem;margin:8px 0 12px}
        .tw-fields{display:flex;flex-direction:column;gap:8px}
        .tw-fields label{display:flex;flex-direction:column;gap:4px;font-size:.78rem;font-weight:800;color:#334155}
        .tw-fields input,.tw-fields textarea{border:1px solid #e2e8f0;border-radius:10px;padding:8px;font-family:inherit}
        .tw-prev{margin:12px 0;padding:10px;background:#f8fafc;border-radius:12px;min-height:48px}
        .tw-prev small{display:block;color:#64748b;font-weight:800;margin-bottom:4px}
        .tw footer{display:flex;justify-content:flex-end;gap:8px}
        .tw footer button{border:1px solid #e2e8f0;background:#fff;border-radius:10px;padding:8px 12px;font-family:inherit;font-weight:800;cursor:pointer}
        .tw footer .ok{background:#1e40af;color:#fff;border-color:#1e40af}
      `}</style>
    </div>
  );
};

export default ToolWizard;
