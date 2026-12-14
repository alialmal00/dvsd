// ارزیابی امن عبارت ریاضی برای رسم نمودار — بدون eval آزاد

const FN: Record<string, (x: number) => number> = {
  sin: Math.sin,
  cos: Math.cos,
  tan: Math.tan,
  cot: (x) => 1 / Math.tan(x),
  sec: (x) => 1 / Math.cos(x),
  csc: (x) => 1 / Math.sin(x),
  asin: Math.asin,
  acos: Math.acos,
  atan: Math.atan,
  sqrt: Math.sqrt,
  abs: Math.abs,
  ln: Math.log,
  log: Math.log10,
  exp: Math.exp,
};

function tokenize(src: string): string[] {
  const s = String(src || '')
    .toLowerCase()
    .replace(/π|pi/g, ' pi ')
    .replace(/\s+/g, '');
  const out: string[] = [];
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if ('+-*/^(),'.includes(c)) {
      out.push(c);
      i += 1;
      continue;
    }
    if (c === 'x') {
      out.push('x');
      i += 1;
      if (s[i] === '(' || /[a-z]/.test(s[i] || '')) out.push('*');
      continue;
    }
    if (/[0-9.]/.test(c)) {
      let n = '';
      while (i < s.length && /[0-9.]/.test(s[i])) {
        n += s[i];
        i += 1;
      }
      out.push(n);
      if (s[i] === '(' || s[i] === 'x' || /[a-z]/.test(s[i] || '')) out.push('*');
      continue;
    }
    if (/[a-z]/.test(c)) {
      let n = '';
      while (i < s.length && /[a-z]/.test(s[i])) {
        n += s[i];
        i += 1;
      }
      out.push(n);
      continue;
    }
    return [];
  }
  return out;
}

function evalTokens(tokens: string[], xVal: number): number {
  let i = 0;
  const peek = () => tokens[i] || '';
  const eat = () => tokens[i++] || '';

  const parseExpr = (): number => {
    let v = parseTerm();
    while (peek() === '+' || peek() === '-') {
      const op = eat();
      const r = parseTerm();
      v = op === '+' ? v + r : v - r;
    }
    return v;
  };
  const parseTerm = (): number => {
    let v = parsePower();
    while (peek() === '*' || peek() === '/') {
      const op = eat();
      const r = parsePower();
      v = op === '*' ? v * r : v / r;
    }
    return v;
  };
  const parsePower = (): number => {
    const v = parseUnary();
    if (peek() === '^') {
      eat();
      return v ** parseUnary();
    }
    return v;
  };
  const parseUnary = (): number => {
    if (peek() === '-') {
      eat();
      return -parseUnary();
    }
    if (peek() === '+') {
      eat();
      return parseUnary();
    }
    return parsePrimary();
  };
  const parsePrimary = (): number => {
    const t = peek();
    if (t === 'x') {
      eat();
      return xVal;
    }
    if (t === 'pi') {
      eat();
      return Math.PI;
    }
    if (t === 'e') {
      eat();
      return Math.E;
    }
    if (t && !Number.isNaN(Number(t)) && t !== '') {
      eat();
      return Number(t);
    }
    if (FN[t]) {
      eat();
      if (peek() === '(') {
        eat();
        const inner = parseExpr();
        if (eat() !== ')') return NaN;
        return FN[t](inner);
      }
      return FN[t](parsePower());
    }
    if (t === '(') {
      eat();
      const inner = parseExpr();
      if (eat() !== ')') return NaN;
      return inner;
    }
    return NaN;
  };

  const y = parseExpr();
  return i <= tokens.length ? y : NaN;
}

export function isSafeMathFn(expr: string): boolean {
  const s = String(expr || '').trim();
  if (!s || s.length > 80) return false;
  const tokens = tokenize(s);
  if (!tokens.length) return false;
  return tokens.every((t) =>
    t === 'x' || t === 'pi' || t === 'e' || FN[t] !== undefined
    || '+-*/^(),'.includes(t) || Number.isFinite(Number(t))
  );
}

export function evalMathFn(expr: string, x: number): number {
  if (!isSafeMathFn(expr)) return NaN;
  const y = evalTokens(tokenize(expr), x);
  return Number.isFinite(y) ? y : NaN;
}

export function sampleFunction(expr: string, xMin: number, xMax: number, steps = 80): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  const n = Math.max(20, Math.min(120, steps));
  const a = Number.isFinite(xMin) ? xMin : -5;
  const b = Number.isFinite(xMax) && xMax > a ? xMax : a + 10;
  for (let i = 0; i <= n; i++) {
    const x = a + ((b - a) * i) / n;
    const y = evalMathFn(expr, x);
    if (Number.isFinite(y) && Math.abs(y) < 1e6) out.push({ x, y });
  }
  return out;
}
