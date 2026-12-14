function u8ToLatin1(bytes: Uint8Array) {
  let s = '';
  for (let i = 0; i < bytes.length; i++) s += String.fromCharCode(bytes[i]);
  return s;
}

async function inflateRaw(data: Uint8Array, format: 'deflate-raw' | 'deflate' | 'gzip') {
  const DS = (globalThis as any).DecompressionStream;
  if (!DS) throw new Error('no-decompress');
  const ds = new DS(format);
  const stream = new Blob([data]).stream().pipeThrough(ds);
  const buf = await new Response(stream).arrayBuffer();
  return new Uint8Array(buf);
}

async function inflateZlibOrRaw(data: Uint8Array) {
  try { return await inflateRaw(data, 'deflate'); } catch (_) { /* raw */ }
  try { return await inflateRaw(data, 'deflate-raw'); } catch (_) { /* gzip */ }
  return inflateRaw(data, 'gzip');
}

function readU16(view: DataView, off: number) { return view.getUint16(off, true); }
function readU32(view: DataView, off: number) { return view.getUint32(off, true); }

function findEocd(bytes: Uint8Array) {
  const min = Math.max(0, bytes.length - 65557);
  for (let i = bytes.length - 22; i >= min; i--) {
    if (bytes[i] === 0x50 && bytes[i + 1] === 0x4b && bytes[i + 2] === 0x05 && bytes[i + 3] === 0x06) return i;
  }
  return -1;
}

async function unzipNamed(buf: ArrayBuffer, want: string) {
  const bytes = new Uint8Array(buf);
  const view = new DataView(buf);
  const eocd = findEocd(bytes);
  if (eocd < 0) throw new Error('zip');
  const count = readU16(view, eocd + 10);
  let cd = readU32(view, eocd + 16);
  const decoder = new TextDecoder('utf-8');
  for (let n = 0; n < count && cd + 46 <= bytes.length; n++) {
    if (readU32(view, cd) !== 0x02014b50) break;
    const method = readU16(view, cd + 10);
    const comp = readU32(view, cd + 20);
    const nameLen = readU16(view, cd + 28);
    const extraLen = readU16(view, cd + 30);
    const commentLen = readU16(view, cd + 32);
    const localOff = readU32(view, cd + 42);
    const name = decoder.decode(bytes.slice(cd + 46, cd + 46 + nameLen));
    cd += 46 + nameLen + extraLen + commentLen;
    if (name !== want && !name.endsWith('/' + want) && name.toLowerCase() !== want.toLowerCase()) continue;
    const nameL = readU16(view, localOff + 26);
    const extraL = readU16(view, localOff + 28);
    const dataOff = localOff + 30 + nameL + extraL;
    const payload = bytes.slice(dataOff, dataOff + comp);
    if (method === 0) return payload;
    if (method === 8) {
      try { return await inflateRaw(payload, 'deflate-raw'); } catch (_) {
        return inflateZlibOrRaw(payload);
      }
    }
  }
  throw new Error('missing-entry');
}

function decodeXmlEntities(s: string) {
  return s
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/&#(\d+);/g, (_, n) => String.fromCharCode(Number(n)));
}

function docxXmlToText(xml: string) {
  return decodeXmlEntities(
    xml
      .replace(/<w:tab\b[^/]*\/>/g, '\t')
      .replace(/<w:br\b[^/]*\/>/g, '\n')
      .replace(/<\/w:p>/g, '\n')
      .replace(/<w:t\b[^>]*xml:space="preserve"[^>]*>([\s\S]*?)<\/w:t>/g, '$1')
      .replace(/<w:t\b[^>]*>([\s\S]*?)<\/w:t>/g, '$1')
      .replace(/<[^>]+>/g, '')
  ).replace(/\u0000/g, '').replace(/\r/g, '');
}

function pdfUnescape(s: string) {
  return s
    .replace(/\\n/g, '\n')
    .replace(/\\r/g, '')
    .replace(/\\t/g, '\t')
    .replace(/\\\(/g, '(')
    .replace(/\\\)/g, ')')
    .replace(/\\\\/g, '\\')
    .replace(/\\(\d{1,3})/g, (_, n) => String.fromCharCode(parseInt(n, 8)));
}

async function extractPdfText(buf: ArrayBuffer) {
  const bytes = new Uint8Array(buf);
  const raw = u8ToLatin1(bytes);
  const chunks: string[] = [];
  const streamRe = /stream\r?\n([\s\S]*?)\r?\nendstream/g;
  let m: RegExpExecArray | null;
  while ((m = streamRe.exec(raw))) {
    const head = raw.slice(Math.max(0, m.index - 280), m.index);
    if (!/\/FlateDecode/.test(head)) continue;
    const inner = m[1];
    const start = m.index + m[0].indexOf(inner);
    const payload = bytes.slice(start, start + inner.length);
    try {
      const inflated = await inflateZlibOrRaw(payload);
      chunks.push(new TextDecoder('latin1').decode(inflated));
    } catch (_) { /* skip */ }
  }
  const blob = chunks.join('\n') + '\n' + raw;
  const texts: string[] = [];
  const tj = /\((?:\\.|[^\\)])*\)\s*Tj/g;
  while ((m = tj.exec(blob))) {
    const inner = m[0].slice(1, m[0].lastIndexOf(')'));
    texts.push(pdfUnescape(inner));
  }
  const tj2 = /\[(.*?)\]\s*TJ/g;
  while ((m = tj2.exec(blob))) {
    const parts = m[1].match(/\((?:\\.|[^\\)])*\)/g) || [];
    texts.push(parts.map((p) => pdfUnescape(p.slice(1, -1))).join(''));
  }
  const joined = texts.join(' ').replace(/[ \t]+/g, ' ').replace(/\n{2,}/g, '\n').trim();
  if (joined.length >= 20) return joined;
  const fallback = blob.replace(/[^\x09\x0a\x0d\x20-\x7E\u0600-\u06FF]/g, ' ').replace(/[ ]{2,}/g, ' ').trim();
  return fallback.slice(0, 80000);
}

export type ExtractResult = { text: string; warning?: string };

export async function extractExamFile(file: File): Promise<ExtractResult> {
  const name = (file.name || '').toLowerCase();
  const type = file.type || '';
  if (name.endsWith('.txt') || name.endsWith('.md') || type.startsWith('text/')) {
    return { text: await file.text() };
  }
  if (name.endsWith('.html') || name.endsWith('.htm')) {
    const html = await file.text();
    return { text: html.replace(/<script[\s\S]*?<\/script>/gi, ' ').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/p>/gi, '\n').replace(/<[^>]+>/g, ' ') };
  }
  const buf = await file.arrayBuffer();
  if (name.endsWith('.docx') || type.includes('wordprocessingml')) {
    try {
      const xmlBytes = await unzipNamed(buf, 'word/document.xml');
      const xml = new TextDecoder('utf-8').decode(xmlBytes);
      const text = docxXmlToText(xml);
      if (!text.trim()) return { text: '', warning: 'فایل ورد متنی نداشت.' };
      return { text };
    } catch (_) {
      return { text: '', warning: 'خواندن فایل ورد انجام نشد. متن را کپی و اینجا بچسبانید.' };
    }
  }
  if (name.endsWith('.pdf') || type === 'application/pdf') {
    try {
      const text = await extractPdfText(buf);
      if (text.replace(/\s/g, '').length < 25) {
        return {
          text: '',
          warning: 'از این PDF متن خوانا به‌دست نیامد (احتمالاً اسکن است). عکس واضح هر صفحه را بفرستید یا متن را از ورد اینجا بچسبانید.',
        };
      }
      return { text };
    } catch (_) {
      return { text: '', warning: 'خواندن PDF انجام نشد. متن را کپی کنید.' };
    }
  }
  if (name.endsWith('.doc') && !name.endsWith('.docx')) {
    return { text: '', warning: 'فایل Word قدیمی (.doc) پشتیبانی نمی‌شود. با پسوند docx ذخیره کنید یا متن را بچسبانید.' };
  }
  if (type.startsWith('image/') || /\.(png|jpe?g|webp|gif)$/i.test(name)) {
    return {
      text: '',
      warning: 'این فایل تصویر است. آن را به‌عنوان عکس برگه بفرستید یا متن را بچسبانید.',
    };
  }
  try {
    const asText = await file.text();
    if (asText && /[\u0600-\u06FFa-zA-Z]/.test(asText)) return { text: asText };
  } catch (_) { /* binary */ }
  return { text: '', warning: 'این قالب پشتیبانی نمی‌شود. txt، docx، pdf متنی یا چسباندن متن را امتحان کنید.' };
}
