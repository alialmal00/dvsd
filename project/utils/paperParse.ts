import type { Option, Question } from '../types';

function toEnDigits(s: string) {
  const fa = '۰۱۲۳۴۵۶۷۸۹';
  const ar = '٠١٢٣٤٥٦٧٨٩';
  return String(s || '')
    .replace(/[۰-۹]/g, (d) => String(fa.indexOf(d)))
    .replace(/[٠-٩]/g, (d) => String(ar.indexOf(d)));
}

function cleanLine(s: string) {
  return String(s || '').replace(/\u200c/g, ' ').replace(/[ \t]+/g, ' ').trim();
}

const LETTERS = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];

function optionId(i: number) {
  return LETTERS[i] || String.fromCharCode(97 + i);
}

function letterIndex(token: string) {
  const t = toEnDigits(cleanLine(token)).replace(/[).:-]/g, '').toLowerCase();
  if (!t) return -1;
  const fa = ['الف', 'ب', 'ج', 'د', 'ه', 'و'];
  const fi = fa.indexOf(t);
  if (fi >= 0) return fi;
  if (t === 'ا') return 0;
  if (/^[a-h]$/.test(t)) return t.charCodeAt(0) - 97;
  if (/^[1-8]$/.test(t)) return Number(t) - 1;
  return -1;
}

const OPT_RE = /^\s*(?:گزینه\s*)?((?:الف|ب|ج|د|ه|و)|[a-hA-H]|[ا]|[1-8]|[۱-۸])\s*[-.:)．、]\s*(.*)$/;
const Q_RE = /^\s*(?:سؤال|سوال|question|q)?\s*([0-9]{1,3}|[۰-۹]{1,3}|[٠-٩]{1,3})\s*[-.:،)．]\s*(.*)$/i;
const ANS_RE = /^(?:پاسخ(?:\s*صحیح)?|جواب|گزینه\s*صحیح|correct(?:\s*answer)?|answer)\s*[:：]\s*(.+)$/i;

function isTfLine(s: string) {
  return /^(درست|نادرست|صحیح|غلط|true|false)\s*$/i.test(cleanLine(s));
}

function splitBlocks(text: string) {
  const lines = String(text || '').replace(/\r/g, '').split('\n').map(cleanLine);
  const starts: number[] = [];
  lines.forEach((line, i) => {
    if (Q_RE.test(line)) starts.push(i);
  });
  if (starts.length < 2) {
    const loose: number[] = [];
    lines.forEach((line, i) => {
      if (/^\s*(?:[0-9]{1,3}|[۰-۹]{1,3}|[٠-٩]{1,3})\s*[-.:)،．]/.test(line)) loose.push(i);
    });
    if (loose.length > starts.length) {
      return loose.map((st, idx) => lines.slice(st, loose[idx + 1]).filter(Boolean));
    }
  }
  if (!starts.length) return [lines.filter(Boolean)];
  return starts.map((st, idx) => lines.slice(st, starts[idx + 1]).filter(Boolean));
}

function parseKeySection(text: string): Record<number, string> {
  const t = toEnDigits(String(text || ''));
  const idx = t.search(/\n\s*(?:پاسخ\s*نامه|پاسخنامه|کلید\s*سؤالات|کلید|answer\s*key)\b/i);
  if (idx < 0) return {};
  const tail = t.slice(idx);
  const map: Record<number, string> = {};
  tail.split('\n').forEach((line) => {
    const m = cleanLine(line).match(/^\s*([0-9]{1,3}|[۰-۹]{1,3})\s*[-.:)]\s*(.+)$/);
    if (!m) return;
    map[Number(toEnDigits(m[1]))] = m[2].trim();
  });
  return map;
}

function applyAnswer(q: Question, raw: string) {
  const token = cleanLine(raw);
  if (!token) return;
  if (q.type === 'mcq' && q.options?.length) {
    const idx = letterIndex(token.split(/\s+/)[0]);
    if (idx >= 0 && q.options[idx]) {
      q.options = q.options.map((o, i) => ({ ...o, is_correct: i === idx }));
      return;
    }
    const hit = q.options.findIndex((o) => cleanLine(o.text) === token || toEnDigits(o.text).includes(toEnDigits(token)));
    if (hit >= 0) q.options = q.options.map((o, i) => ({ ...o, is_correct: i === hit }));
    return;
  }
  if (q.type === 'tf' && q.options?.length) {
    const yes = /^(درست|صحیح|true|yes|1)$/i.test(token);
    const no = /^(نادرست|غلط|false|no|0)$/i.test(token);
    if (yes || no) {
      q.options = q.options.map((o) => ({ ...o, is_correct: yes ? o.id === 'true' : o.id === 'false' }));
      return;
    }
  }
  q.correct_answer = token;
}

function takeInlineOptions(text: string): { prompt: string; options: Option[] } | null {
  const src = ` ${text}`;
  const chunks = src.split(/[\s،,;؛]+((?:الف|ب|ج|د)|[a-dA-D])\s*[):.]\s*/);
  if (chunks.length < 5) return null;
  const prompt = chunks[0].trim();
  const options: Option[] = [];
  for (let i = 1; i < chunks.length; i += 2) {
    const body = String(chunks[i + 1] || '').trim();
    if (!chunks[i]) continue;
    options.push({ id: optionId(options.length), text: body, is_correct: false });
  }
  if (options.length < 2 || !prompt) return null;
  return { prompt, options };
}

function linesToTable(lines: string[]) {
  const rows: string[][] = [];
  lines.forEach((line) => {
    let cells: string[] = [];
    if (/\|/.test(line)) cells = line.split('|').map((c) => c.trim()).filter((c) => c && !/^[-:]+$/.test(c));
    else if (/\t/.test(line)) cells = line.split(/\t+/).map((c) => c.trim()).filter(Boolean);
    if (cells.length >= 2) rows.push(cells);
  });
  if (rows.length < 2) return null;
  const max = Math.max(...rows.map((r) => r.length));
  rows.forEach((r) => { while (r.length < max) r.push(''); });
  return { kind: 'table' as const, title: '', headers: rows[0], rows: rows.slice(1) };
}

function blockToQuestion(block: string[], index: number): Question | null {
  if (!block.length) return null;
  const first = block[0];
  const qm = first.match(Q_RE);
  const rest = qm ? [qm[2], ...block.slice(1)] : block.slice();
  const options: Option[] = [];
  const promptParts: string[] = [];
  let answer = '';
  rest.forEach((line) => {
    const am = line.match(ANS_RE);
    if (am) { answer = am[1]; return; }
    const om = line.match(OPT_RE);
    if (om && letterIndex(om[1]) >= 0 && (options.length || promptParts.length)) {
      const idx = options.length;
      options.push({ id: optionId(idx), text: om[2].trim(), is_correct: false });
      return;
    }
    if (isTfLine(line) && promptParts.length) {
      options.push({
        id: /درست|صحیح|true/i.test(line) ? 'true' : 'false',
        text: /درست|صحیح|true/i.test(line) ? 'درست' : 'نادرست',
        is_correct: false,
      });
      return;
    }
    promptParts.push(line);
  });
  let prompt = promptParts.join('\n').trim();
  if (options.length < 2) {
    const inline = takeInlineOptions(prompt);
    if (inline) {
      prompt = inline.prompt;
      options.push(...inline.options);
    }
  }
  if (!prompt) return null;
  let type: Question['type'] = 'short';
  if (options.length >= 2 && options.some((o) => o.id === 'true' || o.id === 'false') && options.length <= 2) {
    type = 'tf';
    if (!options.find((o) => o.id === 'true')) options.unshift({ id: 'true', text: 'درست', is_correct: false });
    if (!options.find((o) => o.id === 'false')) options.push({ id: 'false', text: 'نادرست', is_correct: false });
  } else if (options.length >= 2) {
    type = 'mcq';
  } else if (/_{3,}|\.{4,}|……+|……/.test(prompt) || /جای\s*خالی/.test(prompt)) {
    type = 'fitb';
  }
  if (type === 'mcq' && !options.some((o) => o.is_correct)) options[options.length - 1].is_correct = false;
  const table = linesToTable(block);
  if (table) {
    const stripped = prompt.split('\n').filter((line) => !/\|/.test(line) && !/\t/.test(line)).join('\n').trim();
    if (stripped) prompt = stripped;
  }
  const q: Question = {
    q_id: `q_${index + 1}`,
    type,
    prompt,
    options: type === 'mcq' || type === 'tf' ? options : [],
    correct_answer: type === 'fitb' || type === 'short' ? answer : '',
    concept_tags: [],
    difficulty: 3,
    points: 2,
    figure: table,
  };
  if (answer) applyAnswer(q, answer);
  return q;
}

export function parseExamText(raw: string): { questions: Question[]; warnings: string[]; leftover: string } {
  const text = String(raw || '').replace(/\u0000/g, '').trim();
  const warnings: string[] = [];
  if (!text) return { questions: [], warnings: ['متنی برای تبدیل وجود ندارد.'], leftover: '' };
  const keys = parseKeySection(text);
  const body = keys && Object.keys(keys).length
    ? text.slice(0, Math.max(0, text.search(/\n\s*(?:پاسخ\s*نامه|پاسخنامه|کلید|answer\s*key)\b/i)))
    : text;
  const blocks = splitBlocks(body);
  const questions: Question[] = [];
  blocks.forEach((block) => {
    const q = blockToQuestion(block, questions.length);
    if (q) questions.push(q);
  });
  questions.forEach((q, i) => {
    const key = keys[i + 1];
    if (key) applyAnswer(q, key);
  });
  if (questions.length === 0) {
    warnings.push('سؤال شماره‌دار پیدا نشد. هر سؤال را با «۱-» یا «سؤال ۱.» شروع کنید و گزینه‌ها را با الف) ب) ج) د) بنویسید.');
  } else {
    const unanswered = questions.filter((q) => {
      if (q.type === 'mcq' || q.type === 'tf') return !(q.options || []).some((o) => o.is_correct);
      return !String(q.correct_answer || '').trim();
    }).length;
    if (unanswered) warnings.push(`${unanswered} سؤال پاسخ مشخص ندارد — قبل از انتشار پاسخ را علامت بزنید.`);
  }
  return { questions, warnings, leftover: '' };
}

export function blankQuestion(index = 0): Question {
  return {
    q_id: `q_${Date.now()}_${index}`,
    type: 'mcq',
    prompt: '',
    options: [
      { id: 'a', text: '', is_correct: false },
      { id: 'b', text: '', is_correct: false },
      { id: 'c', text: '', is_correct: false },
      { id: 'd', text: '', is_correct: true },
    ],
    correct_answer: '',
    concept_tags: [],
    difficulty: 3,
    points: 2,
    explanation: '',
    figure: null,
  };
}

export function redistributePoints(questions: Question[], total = 20): Question[] {
  if (!questions.length) return questions;
  const each = Math.round((total / questions.length) * 2) / 2;
  let sum = 0;
  return questions.map((q, i) => {
    const points = i === questions.length - 1 ? Math.round((total - sum) * 2) / 2 : each;
    sum += i === questions.length - 1 ? 0 : each;
    return { ...q, points: Math.max(0.5, points) };
  });
}
