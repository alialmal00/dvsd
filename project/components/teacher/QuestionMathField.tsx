import React, { useRef, useState } from 'react';
import RichContent from '../RichContent';

type Snip = { id: string; label: string; pre: string; post?: string; fill?: string };

const PACKS: { id: string; title: string; items: Snip[] }[] = [
  {
    id: 'base',
    title: 'پایه',
    items: [
      { id: 'frac', label: 'کسر', pre: '$\\frac{', post: '}$', fill: 'a}{b' },
      { id: 'pow', label: 'توان', pre: '$', post: '^{2}$', fill: 'x' },
      { id: 'sub', label: 'اندیس', pre: '$', post: '_{n}$', fill: 'a' },
      { id: 'sqrt', label: 'رادیکال', pre: '$\\sqrt{', post: '}$', fill: 'x' },
      { id: 'root', label: 'ریشه n', pre: '$\\sqrt[n]{', post: '}$', fill: 'x' },
      { id: 'abs', label: '|x|', pre: '$|', post: '|$', fill: 'x' },
      { id: 'times', label: '×', pre: '$\\times$', post: '' },
      { id: 'div', label: '÷', pre: '$\\div$', post: '' },
      { id: 'pm', label: '±', pre: '$\\pm$', post: '' },
      { id: 'neq', label: '≠', pre: '$\\neq$', post: '' },
      { id: 'leq', label: '≤', pre: '$\\leq$', post: '' },
      { id: 'geq', label: '≥', pre: '$\\geq$', post: '' },
      { id: 'approx', label: '≈', pre: '$\\approx$', post: '' },
      { id: 'deg', label: 'درجه', pre: '$^{\\circ}$', post: '' },
      { id: 'pi', label: 'π', pre: '$\\pi$', post: '' },
      { id: 'sin', label: 'sin', pre: '$\\sin(', post: ')$', fill: '\\theta' },
      { id: 'cos', label: 'cos', pre: '$\\cos(', post: ')$', fill: '\\theta' },
      { id: 'tan', label: 'tan', pre: '$\\tan(', post: ')$', fill: '\\theta' },
      { id: 'blank', label: 'جای‌خالی', pre: ' ______ ', post: '' },
    ],
  },
  {
    id: 'calc',
    title: 'حسابان',
    items: [
      { id: 'lim', label: 'حد', pre: '$\\lim_{x \\to 0} ', post: '$', fill: 'f(x)' },
      { id: 'dydx', label: 'مشتق', pre: '$\\dfrac{d}{dx}', post: '$', fill: 'f(x)' },
      { id: 'partial', label: '∂', pre: '$\\dfrac{\\partial }{\\partial x}$', post: '' },
      { id: 'int', label: 'انتگرال', pre: '$\\int_{a}^{b} ', post: '\\,dx$', fill: 'f(x)' },
      { id: 'oint', label: 'بسته', pre: '$\\oint ', post: '$', fill: 'P\\,dx+Q\\,dy' },
      { id: 'sum', label: 'مجموع', pre: '$\\sum_{n=1}^{\\infty} ', post: '$', fill: 'a_n' },
      { id: 'prod', label: 'حاصل‌ضرب', pre: '$\\prod_{i=1}^{n} ', post: '$', fill: 'a_i' },
      { id: 'inf', label: '∞', pre: '$\\infty$', post: '' },
      { id: 'to', label: '→', pre: '$\\to$', post: '' },
      { id: 'piece', label: 'چندضابطه‌ای', pre: '$f(x)=\\begin{cases} ', post: ' \\end{cases}$', fill: 'x^2 & x\\ge 0 \\\\ -x & x<0' },
      { id: 'mat', label: 'ماتریس', pre: '$\\begin{pmatrix} ', post: ' \\end{pmatrix}$', fill: 'a & b \\\\ c & d' },
      { id: 'vec', label: 'بردار', pre: '$\\vec{', post: '}$', fill: 'v' },
      { id: 'hat', label: 'یکّه', pre: '$\\hat{', post: '}$', fill: 'i' },
      { id: 'ln', label: 'ln', pre: '$\\ln(', post: ')$', fill: 'x' },
      { id: 'log', label: 'log', pre: '$\\log_{', post: '}$', fill: '10} x' },
    ],
  },
  {
    id: 'discrete',
    title: 'گسسته',
    items: [
      { id: 'land', label: '∧', pre: '$\\land$', post: '' },
      { id: 'lor', label: '∨', pre: '$\\lor$', post: '' },
      { id: 'lnot', label: '¬', pre: '$\\lnot$', post: '' },
      { id: 'imp', label: '→', pre: '$\\Rightarrow$', post: '' },
      { id: 'iff', label: '↔', pre: '$\\Leftrightarrow$', post: '' },
      { id: 'xor', label: '⊕', pre: '$\\oplus$', post: '' },
      { id: 'forall', label: '∀', pre: '$\\forall ', post: '$', fill: 'x' },
      { id: 'exists', label: '∃', pre: '$\\exists ', post: '$', fill: 'x' },
      { id: 'in', label: '∈', pre: '$\\in$', post: '' },
      { id: 'subset', label: '⊆', pre: '$\\subseteq$', post: '' },
      { id: 'cup', label: '∪', pre: '$\\cup$', post: '' },
      { id: 'cap', label: '∩', pre: '$\\cap$', post: '' },
      { id: 'empty', label: '∅', pre: '$\\emptyset$', post: '' },
      { id: 'nCr', label: 'ترکیب', pre: '$\\binom{', post: '}$', fill: 'n}{k' },
      { id: 'nPr', label: 'ترتیب', pre: '$P(', post: ')$', fill: 'n,k' },
      { id: 'fact', label: 'n!', pre: '$', post: '!$', fill: 'n' },
      { id: 'mod', label: 'mod', pre: '$', post: '\\bmod ', fill: 'a \\equiv b' },
    ],
  },
  {
    id: 'phys',
    title: 'فیزیک',
    items: [
      { id: 'delta', label: 'Δ', pre: '$\\Delta$', post: '' },
      { id: 'theta', label: 'θ', pre: '$\\theta$', post: '' },
      { id: 'omega', label: 'ω', pre: '$\\omega$', post: '' },
      { id: 'lambda', label: 'λ', pre: '$\\lambda$', post: '' },
      { id: 'mu', label: 'μ', pre: '$\\mu$', post: '' },
      { id: 'rho', label: 'ρ', pre: '$\\rho$', post: '' },
      { id: 'phi', label: 'φ', pre: '$\\phi$', post: '' },
      { id: 'vecp', label: 'بردار', pre: '$\\vec{', post: '}$', fill: 'F' },
      { id: 'avg', label: 'میانگین', pre: '$\\overline{', post: '}$', fill: 'v' },
      { id: 'newton', label: 'N', pre: '$\\mathrm{N}$', post: '' },
      { id: 'joule', label: 'J', pre: '$\\mathrm{J}$', post: '' },
      { id: 'watt', label: 'W', pre: '$\\mathrm{W}$', post: '' },
      { id: 'volt', label: 'V', pre: '$\\mathrm{V}$', post: '' },
      { id: 'amp', label: 'A', pre: '$\\mathrm{A}$', post: '' },
      { id: 'ohm', label: 'Ω', pre: '$\\Omega$', post: '' },
      { id: 'ms', label: 'm/s', pre: '$\\mathrm{m/s}$', post: '' },
      { id: 'ms2', label: 'm/s²', pre: '$\\mathrm{m/s^2}$', post: '' },
      { id: 'kg', label: 'kg', pre: '$\\mathrm{kg}$', post: '' },
    ],
  },
  {
    id: 'chem',
    title: 'شیمی',
    items: [
      { id: 'ce', label: 'فرمول', pre: '$\\ce{', post: '}$', fill: 'H2O' },
      { id: 'react', label: 'واکنش', pre: '$\\ce{', post: '}$', fill: 'H2 + Cl2 -> 2HCl' },
      { id: 'eq', label: 'تعادل', pre: '$\\ce{', post: '}$', fill: 'N2 + 3H2 <=> 2NH3' },
      { id: 'up', label: '↑', pre: '$\\ce{', post: '}$', fill: 'H2 ^' },
      { id: 'down', label: '↓', pre: '$\\ce{', post: '}$', fill: 'AgCl v' },
      { id: 'aq', label: '(aq)', pre: '$\\ce{', post: '}$', fill: 'NaCl(aq)' },
      { id: 'ion', label: 'یون', pre: '$\\ce{', post: '}$', fill: 'SO4^{2-}' },
      { id: 'e', label: 'e⁻', pre: '$e^{-}$', post: '' },
      { id: 'plus', label: 'بار+', pre: '$^{+}$', post: '' },
      { id: 'heat', label: 'Δ', pre: '$\\ce{', post: '}$', fill: 'CaCO3 ->[\\Delta] CaO + CO2' },
      { id: 'mol', label: 'mol', pre: '$\\mathrm{mol}$', post: '' },
      { id: 'M', label: 'M', pre: '$\\mathrm{M}$', post: '' },
    ],
  },
  {
    id: 'gen',
    title: 'عمومی',
    items: [
      { id: 'quote', label: 'نقل‌قول', pre: '«', post: '»', fill: '' },
      { id: 'en', label: 'انگلیسی', pre: ' ', post: ' ', fill: 'the ____' },
      { id: 'ar', label: 'عربی', pre: ' ', post: ' ', fill: 'الْ' },
      { id: 'line', label: 'خط', pre: '\n————————\n', post: '' },
      { id: 'dots', label: 'نقطه‌چین', pre: ' ……………… ', post: '' },
      { id: 'paren', label: '()', pre: '(', post: ')', fill: '' },
      { id: 'star', label: 'ستاره', pre: ' * ', post: '' },
      { id: 'disp', label: 'نمایشی', pre: '$$', post: '$$', fill: 'x = \\frac{-b \\pm \\sqrt{b^2-4ac}}{2a}' },
    ],
  },
];

const COMPACT: Snip[] = [
  { id: 'frac', label: 'کسر', pre: '$\\frac{', post: '}$', fill: 'a}{b' },
  { id: 'pow', label: 'توان', pre: '$', post: '^{2}$', fill: 'x' },
  { id: 'sqrt', label: 'رادیکال', pre: '$\\sqrt{', post: '}$', fill: 'x' },
  { id: 'times', label: '×', pre: '$\\times$', post: '' },
  { id: 'sin', label: 'sin', pre: '$\\sin(', post: ')$', fill: '\\theta' },
  { id: 'ce', label: 'شیمی', pre: '$\\ce{', post: '}$', fill: 'H2O' },
  { id: 'pi', label: 'π', pre: '$\\pi$', post: '' },
  { id: 'blank', label: 'جای‌خالی', pre: ' ______ ', post: '' },
];

interface Props {
  label?: string;
  value: string;
  onChange: (next: string) => void;
  rows?: number;
  placeholder?: string;
  preview?: boolean;
  compact?: boolean;
}

const QuestionMathField: React.FC<Props> = ({ label, value, onChange, rows = 4, placeholder, preview = true, compact = false }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const [pack, setPack] = useState('base');

  const insert = (snip: Snip) => {
    const el = ref.current;
    const text = String(value || '');
    const start = el?.selectionStart ?? text.length;
    const end = el?.selectionEnd ?? text.length;
    const selected = text.slice(start, end) || snip.fill || '';
    const next = text.slice(0, start) + (snip.pre || '') + selected + (snip.post || '') + text.slice(end);
    onChange(next);
    requestAnimationFrame(() => {
      if (!el) return;
      el.focus();
      const pos = start + (snip.pre || '').length + selected.length;
      el.setSelectionRange(pos, pos);
    });
  };

  const items = PACKS.find((p) => p.id === pack)?.items || PACKS[0].items;

  return (
    <div className="qm-field">
      {label ? <label>{label}</label> : null}
      <div className="qm-bar" role="toolbar" aria-label="نوار فرمول">
        {compact ? (
          <div className="qm-group">
            {COMPACT.map((it) => (
              <button type="button" key={it.id} title={it.label} onClick={() => insert(it)}>{it.label}</button>
            ))}
          </div>
        ) : (
          <>
            <div className="qm-packs">
              {PACKS.map((p) => (
                <button type="button" key={p.id} className={pack === p.id ? 'on' : ''} onClick={() => setPack(p.id)}>{p.title}</button>
              ))}
            </div>
            <div className="qm-group">
              {items.map((it) => (
                <button type="button" key={it.id} title={it.label} onClick={() => insert(it)}>{it.label}</button>
              ))}
            </div>
          </>
        )}
      </div>
      <textarea
        ref={ref}
        dir="rtl"
        rows={rows}
        value={value || ''}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
      />
      {preview && String(value || '').trim() ? (
        <div className="qm-preview">
          <small>پیش‌نمایش</small>
          <RichContent text={value} />
        </div>
      ) : null}
      <style>{`
        .qm-field label{display:block;margin-bottom:6px;font-weight:800;color:#334155;font-size:.82rem}
        .qm-bar{display:flex;flex-direction:column;gap:6px;padding:8px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px 12px 0 0}
        .qm-packs{display:flex;flex-wrap:wrap;gap:4px}
        .qm-packs button{border:0;background:#e2e8f0;color:#334155;border-radius:999px;padding:4px 10px;font-family:inherit;font-size:.72rem;font-weight:800;cursor:pointer}
        .qm-packs button.on{background:#1e40af;color:#fff}
        .qm-group{display:flex;flex-wrap:wrap;gap:5px;align-items:center}
        .qm-group button{border:1px solid #e2e8f0;background:#fff;border-radius:8px;padding:4px 8px;font-size:.75rem;font-family:inherit;cursor:pointer;color:#1e3a8a;font-weight:800}
        .qm-group button:hover{background:#eff6ff;border-color:#bfdbfe}
        .qm-field textarea{width:100%;border:1px solid #e2e8f0;border-top:0;border-radius:0 0 12px 12px;padding:10px 12px;font-family:inherit;resize:vertical;box-sizing:border-box}
        .qm-preview{margin-top:8px;padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px}
        .qm-preview small{display:block;color:#64748b;font-size:.7rem;margin-bottom:4px;font-weight:800}
      `}</style>
    </div>
  );
};

export default QuestionMathField;
