import katex from 'katex';
import 'katex/dist/contrib/mhchem.js';

export function escapeHtml(s: string) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function prepareLatex(text: string) {
  let s = String(text || '');
  if (!s) return s;
  if (/\$|\\\(|\\\[/.test(s)) return s;
  s = s.replace(/(\\frac\{[^{}]+\}\{[^{}]+\}|\\sqrt\{[^{}]+\}|\\ce\{[^{}]+\}|\\mathrm\{[^{}]+\})/g, '$$$1$$');
  s = s.replace(/(^|[^\w$\\])([A-Za-z](?:_[A-Za-z0-9]+)?\s*\^\s*-?\d+)(?=$|[^\w$])/g, '$1$$$2$$');
  return s;
}

function renderKatex(src: string, display: boolean) {
  try {
    return katex.renderToString(src, {
      displayMode: display,
      throwOnError: false,
      strict: 'ignore',
      trust: false,
      output: 'html',
    });
  } catch {
    return escapeHtml(src);
  }
}

export function renderLatexHtml(text: string) {
  const src = prepareLatex(text);
  if (!src) return '';
  const re = /\$\$([\s\S]+?)\$\$|\$([^$\n]+?)\$|\\\[([\s\S]+?)\\\]|\\\(([\s\S]+?)\\\)/g;
  let html = '';
  let last = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(src))) {
    html += escapeHtml(src.slice(last, m.index)).replace(/\n/g, '<br/>');
    if (m[1] != null) html += renderKatex(m[1], true);
    else if (m[2] != null) html += renderKatex(m[2], false);
    else if (m[3] != null) html += renderKatex(m[3], true);
    else if (m[4] != null) html += renderKatex(m[4], false);
    last = m.index + m[0].length;
  }
  html += escapeHtml(src.slice(last)).replace(/\n/g, '<br/>');
  return html;
}
