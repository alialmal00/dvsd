// utils/jsonRepair.js
// ترمیم JSON خراب مدل (ویرگول جاافتاده، قطع‌شدن، نقل‌قول، markdown)

function contentToText(content) {
  if (content == null) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) {
    return content.map((p) => {
      if (typeof p === 'string') return p;
      if (!p || p.thought === true) return '';
      return p.text || p.content || '';
    }).join('');
  }
  if (typeof content === 'object') return String(content.text || content.content || '');
  return String(content);
}

function stripFences(content) {
  return contentToText(content)
    .replace(/```json\s*/gi, '')
    .replace(/```\s*/g, '')
    .trim();
}

function extractJsonChunk(text) {
  const s = String(text || '');
  const obj = s.indexOf('{');
  const arr = s.indexOf('[');
  let start = -1;
  if (obj === -1) start = arr;
  else if (arr === -1) start = obj;
  else start = Math.min(obj, arr);
  if (start < 0) return s.trim();
  return s.slice(start).trim();
}

function escapeControlsInStrings(s) {
  let out = '';
  let inString = false;
  let escape = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (escape) {
        out += c;
        escape = false;
        continue;
      }
      if (c === '\\') {
        out += c;
        escape = true;
        continue;
      }
      if (c === '"') {
        out += c;
        inString = false;
        continue;
      }
      if (c === '\n') { out += '\\n'; continue; }
      if (c === '\r') { out += '\\r'; continue; }
      if (c === '\t') { out += '\\t'; continue; }
      const code = c.charCodeAt(0);
      if (code < 32) continue;
      out += c;
      continue;
    }
    if (c === '"') inString = true;
    out += c;
  }
  return out;
}

function closeTruncatedJson(s) {
  let inString = false;
  let escape = false;
  const stack = [];
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (inString) {
      if (escape) escape = false;
      else if (c === '\\') escape = true;
      else if (c === '"') inString = false;
      continue;
    }
    if (c === '"') inString = true;
    else if (c === '{') stack.push('}');
    else if (c === '[') stack.push(']');
    else if (c === '}' || c === ']') {
      if (stack.length && stack[stack.length - 1] === c) stack.pop();
    }
  }
  let out = s;
  if (inString) out += '"';
  out = out.replace(/,\s*$/, '');
  out = out.replace(/:\s*$/, ': null');
  while (stack.length) out += stack.pop();
  return out;
}

function structuralFixes(s) {
  let out = String(s || '');
  out = out.replace(/[\u201C\u201D]/g, '"');
  out = out.replace(/[\u2018\u2019]/g, "'");
  out = out.replace(/\bTrue\b/g, 'true').replace(/\bFalse\b/g, 'false').replace(/\bNone\b/g, 'null');
  out = out.replace(/,\s*,+/g, ',');
  out = out.replace(/,\s*([}\]])/g, '$1');
  out = out.replace(/}\s*{/g, '},{');
  out = out.replace(/]\s*\[/g, '],[');
  out = out.replace(/}\s*\[/g, '},[');
  out = out.replace(/]\s*{/g, '],{');
  out = out.replace(/}\s*"/g, '},"');
  out = out.replace(/]\s*"/g, '],"');
  out = out.replace(/(true|false|null|-?\d+(?:\.\d+)?)\s*"/gi, '$1,"');
  out = out.replace(/(true|false|null|-?\d+(?:\.\d+)?)\s*\{/gi, '$1,{');
  out = out.replace(/(true|false|null|-?\d+(?:\.\d+)?)\s*\[/gi, '$1,[');
  return out;
}

function parseErrorPosition(err) {
  const m = String(err && err.message || '').match(/position\s+(\d+)/i);
  return m ? Number(m[1]) : -1;
}

function applyPositionFix(s, err) {
  const msg = String(err && err.message || '');
  const pos = parseErrorPosition(err);
  if (pos < 0 || pos > s.length) return null;
  if (/Expected ',' or/.test(msg) || /Unexpected string/i.test(msg)) {
    return s.slice(0, pos) + ',' + s.slice(pos);
  }
  if (/Unexpected (token|non-whitespace)/i.test(msg) && s[pos] === ',') {
    return s.slice(0, pos) + s.slice(pos + 1);
  }
  if (/Bad control character/i.test(msg)) {
    return escapeControlsInStrings(s);
  }
  if (s[pos] === '"' && pos > 0 && s[pos - 1] !== '\\') {
    return s.slice(0, pos) + '\\' + s.slice(pos);
  }
  return null;
}

function tryParse(s) {
  return JSON.parse(s);
}

function parseWithPositionFixes(text, maxTries) {
  let s = text;
  let lastErr = null;
  for (let i = 0; i < (maxTries || 16); i++) {
    try {
      return tryParse(s);
    } catch (e) {
      lastErr = e;
      const next = applyPositionFix(s, e);
      if (next == null || next === s) break;
      s = next;
    }
  }
  throw lastErr || new Error('JSON parse failed');
}

function recoverQuestionObjects(text) {
  const questions = [];
  const src = String(text || '');
  let i = 0;
  while (i < src.length) {
    const idx = src.indexOf('"prompt"', i);
    if (idx === -1) break;
    let found = -1;
    for (let k = idx; k >= 0; k--) {
      if (src[k] === '{') { found = k; break; }
    }
    if (found < 0) { i = idx + 8; continue; }
    let d = 0;
    let inS = false;
    let esc = false;
    let end = -1;
    for (let k = found; k < src.length; k++) {
      const c = src[k];
      if (inS) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') inS = false;
        continue;
      }
      if (c === '"') inS = true;
      else if (c === '{') d++;
      else if (c === '}') {
        d--;
        if (d === 0) { end = k; break; }
      }
    }
    if (end > found) {
      const chunk = src.slice(found, end + 1);
      let obj = null;
      try { obj = JSON.parse(chunk); } catch (_) {
        try { obj = JSON.parse(structuralFixes(chunk)); } catch (_) {
          try { obj = parseWithPositionFixes(structuralFixes(escapeControlsInStrings(chunk)), 8); } catch (_) {}
        }
      }
      if (obj && typeof obj === 'object' && (obj.prompt || obj.q_id || obj.options)) {
        questions.push(obj);
      }
      i = end + 1;
    } else {
      i = idx + 8;
    }
  }
  return questions;
}

function asExamPayload(parsed) {
  if (!parsed) return { exam: { questions: [] } };
  if (Array.isArray(parsed)) return { exam: { questions: parsed } };
  if (parsed.exam && Array.isArray(parsed.exam.questions)) return parsed;
  if (parsed.exam && Array.isArray(parsed.exam)) {
    return { ...parsed, exam: { questions: parsed.exam } };
  }
  if (Array.isArray(parsed.questions)) {
    return { exam: { title: parsed.title, questions: parsed.questions } };
  }
  return parsed;
}

function parseModelJson(content) {
  const stripped = stripFences(content);
  const extracted = extractJsonChunk(stripped);
  if (!extracted) throw new Error('پاسخ تولیدشده قابل خواندن نبود. لطفاً دوباره تلاش کنید.');

  const variants = [
    extracted,
    structuralFixes(extracted),
    escapeControlsInStrings(extracted),
    escapeControlsInStrings(structuralFixes(extracted)),
    closeTruncatedJson(extracted),
    closeTruncatedJson(structuralFixes(extracted)),
    closeTruncatedJson(escapeControlsInStrings(structuralFixes(extracted))),
  ];

  for (const v of variants) {
    try { return asExamPayload(tryParse(v)); } catch (_) {}
    try { return asExamPayload(parseWithPositionFixes(v, 16)); } catch (_) {}
  }

  const recovered = recoverQuestionObjects(extracted);
  if (recovered.length) return { exam: { questions: recovered } };

  throw new Error('پاسخ تولیدشده قابل خواندن نبود. لطفاً دوباره تلاش کنید.');
}

module.exports = {
  parseModelJson,
  asExamPayload,
  recoverQuestionObjects,
  closeTruncatedJson,
  structuralFixes,
  contentToText,
};
