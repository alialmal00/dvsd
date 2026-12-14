const B = String.fromCharCode(92);

export type ToolKind = 'snip' | 'figure' | 'image';
export type WizardId =
  | 'frac' | 'pow' | 'sub' | 'sqrt' | 'nroot' | 'lim' | 'int' | 'sum' | 'prod'
  | 'mat' | 'binom' | 'chem' | 'react' | 'log' | 'piece' | 'system' | 'vec' | 'unit';

export type QuestionTool = {
  id: string;
  label: string;
  hint?: string;
  kind: ToolKind;
  pre?: string;
  post?: string;
  fill?: string;
  figureKind?: string;
  wizard?: WizardId;
};

export type ToolGroup = { id: string; title: string; items: QuestionTool[] };

function snip(id: string, label: string, pre: string, post = '', fill = '', hint?: string): QuestionTool {
  return { id, label, kind: 'snip', pre, post, fill, hint };
}
function wiz(id: WizardId, label: string, hint?: string): QuestionTool {
  return { id, label, kind: 'snip', wizard: id, hint };
}
function fig(id: string, label: string, figureKind: string, hint?: string): QuestionTool {
  return { id, label, kind: 'figure', figureKind, hint };
}

export const TOOL_GROUPS: ToolGroup[] = [
  {
    id: 'build',
    title: 'ساخت فرمول (با فرم)',
    items: [
      wiz('frac', 'کسر', 'صورت و مخرج را جدا بنویسید'),
      wiz('pow', 'توان', 'پایه و توان'),
      wiz('sub', 'اندیس', 'پایه و اندیس'),
      wiz('sqrt', 'رادیکال'),
      wiz('nroot', 'ریشه n'),
      wiz('lim', 'حد'),
      wiz('int', 'انتگرال'),
      wiz('sum', 'سیگما'),
      wiz('prod', 'پی'),
      wiz('log', 'لگاریتم'),
      wiz('mat', 'ماتریس', 'ابعاد و خانه‌ها'),
      wiz('binom', 'ترکیب n از k'),
      wiz('piece', 'چندضابطه‌ای'),
      wiz('system', 'دستگاه معادلات'),
      wiz('vec', 'بردار'),
      wiz('chem', 'فرمول شیمی'),
      wiz('react', 'واکنش شیمیایی'),
      wiz('unit', 'واحد فیزیکی'),
    ],
  },
  {
    id: 'struct',
    title: 'ساختار آماده',
    items: [
      snip('frac2', '½ سریع', `$${B}tfrac{1}{2}$`),
      snip('paren', '()', '$(', ')$', 'x+1'),
      snip('abs', '|x|', `$${B}lvert `, `${B}rvert$`, 'x'),
      snip('floor', 'جزء صحیح', `$${B}lfloor `, `${B}rfloor$`, 'x'),
      snip('ceil', 'سقف', `$${B}lceil `, `${B}rceil$`, 'x'),
      snip('boxed', 'کادر', `$${B}boxed{`, '}$', 'x=2'),
      snip('overline', 'خط بالا', `$${B}overline{`, '}$', 'AB'),
      snip('vec2', 'پیکان', `$${B}overrightarrow{`, '}$', 'AB'),
      snip('hat', 'هت', `$${B}hat{`, '}$', 'i'),
      snip('tilde', 'تیلدا', `$${B}tilde{`, '}$', 'x'),
      snip('dot', 'نقطه مشتق', `$${B}dot{`, '}$', 'x'),
      snip('ddot', 'دو نقطه', `$${B}ddot{`, '}$', 'x'),
      snip('disp', 'نمایشی', '$$', '$$', 'x=1'),
    ],
  },
  {
    id: 'ops',
    title: 'عملگر و رابطه',
    items: [
      snip('plus', '+', '$+$'),
      snip('minus', '−', '$-$'),
      snip('times', '×', `$${B}times$`),
      snip('cdot', '·', `$${B}cdot$`),
      snip('div', '÷', `$${B}div$`),
      snip('pm', '±', `$${B}pm$`),
      snip('mp', '∓', `$${B}mp$`),
      snip('eq', '=', '$=$'),
      snip('neq', '≠', `$${B}neq$`),
      snip('approx', '≈', `$${B}approx$`),
      snip('sim', '∼', `$${B}sim$`),
      snip('cong', '≅', `$${B}cong$`),
      snip('equiv', '≡', `$${B}equiv$`),
      snip('propto', '∝', `$${B}propto$`),
      snip('lt', '<', '$<$'),
      snip('gt', '>', '$>$'),
      snip('leq', '≤', `$${B}leq$`),
      snip('geq', '≥', `$${B}geq$`),
      snip('ll', '≪', `$${B}ll$`),
      snip('gg', '≫', `$${B}gg$`),
      snip('prec', '≺', `$${B}prec$`),
      snip('succ', '≻', `$${B}succ$`),
      snip('subset', '⊂', `$${B}subset$`),
      snip('subseteq', '⊆', `$${B}subseteq$`),
      snip('in', '∈', `$${B}in$`),
      snip('notin', '∉', `$${B}notin$`),
      snip('ni', '∋', `$${B}ni$`),
      snip('emptyset', '∅', `$${B}emptyset$`),
      snip('infty', '∞', `$${B}infty$`),
      snip('deg', '°', `$^{${B}circ}$`),
      snip('percent', '%', `$${B}%$`),
    ],
  },
  {
    id: 'arrows',
    title: 'پیکان',
    items: [
      snip('to', '→', `$${B}to$`),
      snip('leftarrow', '←', `$${B}leftarrow$`),
      snip('leftrightarrow', '↔', `$${B}leftrightarrow$`),
      snip('Rightarrow', '⇒', `$${B}Rightarrow$`),
      snip('Leftarrow', '⇐', `$${B}Leftarrow$`),
      snip('Leftrightarrow', '⇔', `$${B}Leftrightarrow$`),
      snip('mapsto', '↦', `$${B}mapsto$`),
      snip('uparrow', '↑', `$${B}uparrow$`),
      snip('downarrow', '↓', `$${B}downarrow$`),
      snip('nearrow', '↗', `$${B}nearrow$`),
      snip('longrightarrow', '⟶', `$${B}longrightarrow$`),
      snip('xto', '→ با متن', `$${B}xrightarrow{`, '}$', 'n${B}to{B}infty'.replace('{B}', B)),
    ],
  },
  {
    id: 'greek',
    title: 'حروف یونانی',
    items: [
      snip('alpha', 'α', `$${B}alpha$`), snip('beta', 'β', `$${B}beta$`), snip('gamma', 'γ', `$${B}gamma$`),
      snip('delta', 'δ', `$${B}delta$`), snip('epsilon', 'ε', `$${B}varepsilon$`), snip('zeta', 'ζ', `$${B}zeta$`),
      snip('eta', 'η', `$${B}eta$`), snip('theta', 'θ', `$${B}theta$`), snip('iota', 'ι', `$${B}iota$`),
      snip('kappa', 'κ', `$${B}kappa$`), snip('lambda', 'λ', `$${B}lambda$`), snip('mu', 'μ', `$${B}mu$`),
      snip('nu', 'ν', `$${B}nu$`), snip('xi', 'ξ', `$${B}xi$`), snip('pi', 'π', `$${B}pi$`),
      snip('rho', 'ρ', `$${B}rho$`), snip('sigma', 'σ', `$${B}sigma$`), snip('tau', 'τ', `$${B}tau$`),
      snip('phi', 'φ', `$${B}varphi$`), snip('chi', 'χ', `$${B}chi$`), snip('psi', 'ψ', `$${B}psi$`),
      snip('omega', 'ω', `$${B}omega$`),
      snip('Gamma', 'Γ', `$${B}Gamma$`), snip('Delta', 'Δ', `$${B}Delta$`), snip('Theta', 'Θ', `$${B}Theta$`),
      snip('Lambda', 'Λ', `$${B}Lambda$`), snip('Xi', 'Ξ', `$${B}Xi$`), snip('Pi', 'Π', `$${B}Pi$`),
      snip('Sigma', 'Σ', `$${B}Sigma$`), snip('Phi', 'Φ', `$${B}Phi$`), snip('Psi', 'Ψ', `$${B}Psi$`),
      snip('Omega', 'Ω', `$${B}Omega$`),
    ],
  },
  {
    id: 'trig',
    title: 'مثلثات',
    items: [
      snip('sin', 'sin', `$${B}sin(`, ')$', `${B}theta`),
      snip('cos', 'cos', `$${B}cos(`, ')$', `${B}theta`),
      snip('tan', 'tan', `$${B}tan(`, ')$', `${B}theta`),
      snip('cot', 'cot', `$${B}cot(`, ')$', `${B}theta`),
      snip('sec', 'sec', `$${B}sec(`, ')$', `${B}theta`),
      snip('csc', 'csc', `$${B}csc(`, ')$', `${B}theta`),
      snip('arcsin', 'arcsin', `$${B}arcsin(`, ')$', 'x'),
      snip('arccos', 'arccos', `$${B}arccos(`, ')$', 'x'),
      snip('arctan', 'arctan', `$${B}arctan(`, ')$', 'x'),
      snip('sinh', 'sinh', `$${B}sinh(`, ')$', 'x'),
      snip('cosh', 'cosh', `$${B}cosh(`, ')$', 'x'),
    ],
  },
  {
    id: 'calc',
    title: 'حسابان',
    items: [
      snip('partial', '∂', `$${B}partial$`),
      snip('nabla', '∇', `$${B}nabla$`),
      snip('prime', "′", "$'$"),
      snip('dydx', 'dy/dx', `$${B}dfrac{dy}{dx}$`),
      snip('oint', '∮', `$${B}oint$`),
      snip('iint', '∬', `$${B}iint$`),
      snip('ln', 'ln', `$${B}ln(`, ')$', 'x'),
      snip('exp', 'exp', `$${B}exp(`, ')$', 'x'),
      snip('to0', '→۰', `$${B}to 0$`),
      snip('toinf', '→∞', `$${B}to ${B}infty$`),
    ],
  },
  {
    id: 'disc',
    title: 'گسسته و مجموعه',
    items: [
      snip('land', '∧', `$${B}land$`),
      snip('lor', '∨', `$${B}lor$`),
      snip('lnot', '¬', `$${B}lnot$`),
      snip('oplus', '⊕', `$${B}oplus$`),
      snip('forall', '∀', `$${B}forall$`),
      snip('exists', '∃', `$${B}exists$`),
      snip('nexists', '∄', `$${B}nexists$`),
      snip('cup', '∪', `$${B}cup$`),
      snip('cap', '∩', `$${B}cap$`),
      snip('setminus', '− مجموعه', `$${B}setminus$`),
      snip('timesS', '× مجموعه', `$${B}times$`),
      snip('N', 'ℕ', `$${B}mathbb{N}$`),
      snip('Z', 'ℤ', `$${B}mathbb{Z}$`),
      snip('Q', 'ℚ', `$${B}mathbb{Q}$`),
      snip('R', 'ℝ', `$${B}mathbb{R}$`),
      snip('C', 'ℂ', `$${B}mathbb{C}$`),
      snip('fact', 'n!', '$n!$'),
      snip('mod', 'mod', `$a ${B}bmod n$`),
    ],
  },
  {
    id: 'phys',
    title: 'فیزیک',
    items: [
      snip('vecF', 'F⃗', `$${B}vec{F}$`),
      snip('veca', 'a⃗', `$${B}vec{a}$`),
      snip('vecv', 'v⃗', `$${B}vec{v}$`),
      snip('hbar', 'ℏ', `$${B}hbar$`),
      snip('ell', 'ℓ', `$${B}ell$`),
      snip('N', 'N', `$${B}mathrm{N}$`),
      snip('J', 'J', `$${B}mathrm{J}$`),
      snip('W', 'W', `$${B}mathrm{W}$`),
      snip('V', 'V', `$${B}mathrm{V}$`),
      snip('A', 'A', `$${B}mathrm{A}$`),
      snip('ohm', 'Ω', `$${B}Omega$`),
      snip('Pa', 'Pa', `$${B}mathrm{Pa}$`),
      snip('Hz', 'Hz', `$${B}mathrm{Hz}$`),
      snip('ms', 'm/s', `$${B}mathrm{m/s}$`),
      snip('ms2', 'm/s²', `$${B}mathrm{m/s^2}$`),
      snip('kg', 'kg', `$${B}mathrm{kg}$`),
      snip('sci', '×۱۰ⁿ', `$ ${B}times 10^{n}$`),
    ],
  },
  {
    id: 'chem',
    title: 'شیمی',
    items: [
      snip('ceH2O', 'H₂O', `$${B}ce{H2O}$`),
      snip('ceCO2', 'CO₂', `$${B}ce{CO2}$`),
      snip('aq', '(aq)', `$${B}ce{(aq)}$`),
      snip('s', '(s)', `$${B}ce{(s)}$`),
      snip('g', '(g)', `$${B}ce{(g)}$`),
      snip('l', '(l)', `$${B}ce{(l)}$`),
      snip('eqarr', '⇌', `$${B}ce{<=>}$`),
      snip('rarr', '→ شیمی', `$${B}ce{->}$`),
      snip('e', 'e⁻', '$e^{-}$'),
      snip('mol', 'mol', `$${B}mathrm{mol}$`),
      snip('M', 'M', `$${B}mathrm{M}$`),
    ],
  },
  {
    id: 'text',
    title: 'متن',
    items: [
      snip('blank', 'جای‌خالی', ' ______ '),
      snip('dots', 'نقطه‌چین', ' ……………… '),
      snip('ldots', '… ریاضی', `$${B}ldots$`),
      snip('cdots', '⋯', `$${B}cdots$`),
      snip('quote', 'گیومه', '«', '»'),
      snip('line', 'خط', '\n————————\n'),
      snip('ltr', 'انگلیسی', ' ', ' ', ''),
    ],
  },
  {
    id: 'fig',
    title: 'شکل و نمودار',
    items: [
      { id: 'image', label: 'تصویر', kind: 'image', hint: 'عکس را روی محل شکل رها کنید' },
      fig('table', 'جدول', 'table'),
      fig('passage', 'درک‌مطلب', 'passage'),
      fig('function', 'نمودار تابع', 'function'),
      fig('grid', 'مختصات', 'grid'),
      fig('scatter', 'نقاط', 'scatter'),
      fig('line', 'نمودار خطی', 'line'),
      fig('bar', 'میله‌ای', 'bar'),
      fig('pie', 'دایره‌ای', 'pie'),
      fig('number_line', 'محور اعداد', 'number_line'),
      fig('geometry', 'هندسه', 'geometry'),
      fig('circuit', 'مدار', 'circuit'),
      fig('venn', 'ون', 'venn'),
      fig('timeline', 'خط زمان', 'timeline'),
      fig('periodic', 'جدول تناوبی', 'periodic'),
    ],
  },
];

export function applySnip(text: string, start: number, end: number, tool: QuestionTool) {
  const src = String(text || '');
  const a = Math.max(0, Math.min(start, src.length));
  const b = Math.max(a, Math.min(end, src.length));
  const selected = src.slice(a, b) || tool.fill || '';
  const pre = tool.pre || '';
  const post = tool.post || '';
  return {
    next: src.slice(0, a) + pre + selected + post + src.slice(b),
    cursor: a + pre.length + selected.length,
  };
}

export function insertRaw(text: string, start: number, end: number, chunk: string) {
  const src = String(text || '');
  const a = Math.max(0, Math.min(start, src.length));
  const b = Math.max(a, Math.min(end, src.length));
  return {
    next: src.slice(0, a) + chunk + src.slice(b),
    cursor: a + chunk.length,
  };
}
