import React, { useEffect, useRef, useState } from 'react';
import { FiPlus, FiTrash2 } from 'react-icons/fi';
import RichContent from '../RichContent';
import QuestionFigureEditor, { blankFigure } from './QuestionFigureEditor';
import QuestionToolbox from './QuestionToolbox';
import { applySnip, insertRaw, type QuestionTool } from '../../utils/questionTools';
import ToolWizard from './ToolWizard';

interface Props {
  question: any;
  onChange: (next: any) => void;
  mode?: 'question' | 'answer';
}

type Target = 'prompt' | 'answer' | 'explanation' | `opt:${number}`;

function parseTool(e: React.DragEvent): QuestionTool | null {
  try {
    const raw = e.dataTransfer.getData('application/x-az-tool') || e.dataTransfer.getData('text/plain');
    if (!raw) return null;
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

const DropField: React.FC<{
  label: string;
  value: string;
  rows?: number;
  placeholder?: string;
  active: boolean;
  onFocus: () => void;
  onChange: (v: string, caret?: number) => void;
  onDropTool: (tool: QuestionTool) => void;
  caretRef: React.MutableRefObject<{ start: number; end: number }>;
}> = ({ label, value, rows = 3, placeholder, active, onFocus, onChange, onDropTool, caretRef }) => {
  const ref = useRef<HTMLTextAreaElement>(null);
  const mark = () => {
    const el = ref.current;
    if (!el) return;
    caretRef.current = { start: el.selectionStart, end: el.selectionEnd };
  };
  return (
    <div
      className={`qs-drop ${active ? 'on' : ''}`}
      onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; }}
      onDrop={(e) => {
        e.preventDefault();
        const tool = parseTool(e);
        if (tool) onDropTool(tool);
      }}
    >
      <label>{label}</label>
      <textarea
        ref={ref}
        dir="rtl"
        rows={rows}
        value={value || ''}
        placeholder={placeholder}
        onFocus={onFocus}
        onSelect={mark}
        onKeyUp={mark}
        onClick={mark}
        onChange={(e) => {
          mark();
          onChange(e.target.value);
        }}
      />
      {String(value || '').trim() ? (
        <div className="qs-live"><RichContent text={value} /></div>
      ) : <p className="qs-ph">ابزار را اینجا رها کنید</p>}
    </div>
  );
};

const QuestionStudio: React.FC<Props> = ({ question, onChange, mode = 'question' }) => {
  const caret = useRef({ start: 0, end: 0 });
  const [target, setTarget] = useState<Target>(mode === 'answer' ? 'answer' : 'prompt');
  const [wizard, setWizard] = useState<QuestionTool | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    setTarget(mode === 'answer' ? 'answer' : 'prompt');
  }, [mode]);
  if (!question) return null;
  const q = question;

  const set = (patch: any) => onChange({ ...q, ...patch });

  const fieldValue = (t: Target) => {
    if (t === 'prompt') return q.prompt || '';
    if (t === 'answer') return q.correct_answer || '';
    if (t === 'explanation') return q.explanation || '';
    if (t.startsWith('opt:')) return q.options?.[Number(t.slice(4))]?.text || '';
    return '';
  };

  const writeField = (t: Target, next: string) => {
    if (t === 'prompt') set({ prompt: next });
    else if (t === 'answer') set({ correct_answer: next });
    else if (t === 'explanation') set({ explanation: next });
    else if (t.startsWith('opt:')) {
      const i = Number(t.slice(4));
      const options = (q.options || []).map((o: any, idx: number) => (idx === i ? { ...o, text: next } : o));
      set({ options });
    }
  };

  const applyTo = (t: Target, tool: QuestionTool) => {
    setTarget(t);
    if (tool.wizard) {
      setWizard(tool);
      return;
    }
    if (tool.kind === 'image') {
      if (mode === 'answer') return;
      fileRef.current?.click();
      return;
    }
    if (tool.kind === 'figure' && tool.figureKind) {
      if (mode === 'answer') return;
      set({ figure: blankFigure(tool.figureKind) });
      return;
    }
    const cur = fieldValue(t);
    const ins = applySnip(cur, caret.current.start, caret.current.end, tool);
    writeField(t, ins.next);
    caret.current = { start: ins.cursor, end: ins.cursor };
  };

  const insertLatex = (chunk: string) => {
    const cur = fieldValue(target);
    const ins = insertRaw(cur, caret.current.start, caret.current.end, chunk);
    writeField(target, ins.next);
    caret.current = { start: ins.cursor, end: ins.cursor };
  };

  const onPick = (tool: QuestionTool) => {
    if (tool.wizard) {
      setWizard(tool);
      return;
    }
    applyTo(target, tool);
  };

  const changeType = (newType: string) => {
    let updated: any = { ...q, type: newType };
    if (newType === 'mcq') {
      updated.options = q.options?.length >= 2 ? q.options : [
        { id: 'a', text: '', is_correct: false },
        { id: 'b', text: '', is_correct: false },
        { id: 'c', text: '', is_correct: false },
        { id: 'd', text: '', is_correct: true },
      ];
      updated.correct_answer = '';
    } else if (newType === 'tf') {
      updated.options = [
        { id: 'true', text: 'درست', is_correct: true },
        { id: 'false', text: 'نادرست', is_correct: false },
      ];
      updated.correct_answer = '';
    } else {
      updated.options = [];
    }
    onChange(updated);
  };

  const onImage = (file?: File | null) => {
    if (!file) return;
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
      canvas.getContext('2d')?.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      set({ figure: { kind: 'image', src: canvas.toDataURL('image/jpeg', 0.72), title: file.name } });
    };
    img.src = url;
  };

  const hint = mode === 'answer'
    ? 'الان روی پاسخ کار می‌کنید. ابزار را روی گزینه یا پاسخ کوتاه رها کنید.'
    : 'الان روی صورت سؤال کار می‌کنید. ابزار را روی متن یا محل شکل رها کنید.';

  return (
    <div className="qs-wrap">
      <QuestionToolbox onPick={onPick} hint={hint} hideFigures={mode === 'answer'} />
      <div className="qs-main">
        {mode === 'question' && (
          <>
            <div className="qs-row">
              <label>
                نوع
                <select value={q.type || 'mcq'} onChange={(e) => changeType(e.target.value)}>
                  <option value="mcq">چهارگزینه‌ای</option>
                  <option value="tf">درست/نادرست</option>
                  <option value="fitb">جای خالی</option>
                  <option value="short">پاسخ کوتاه</option>
                </select>
              </label>
              <label>
                دشواری
                <input type="number" min={1} max={5} value={q.difficulty || 3} onChange={(e) => set({ difficulty: parseInt(e.target.value, 10) || 3 })} />
              </label>
              <label>
                نمره
                <input type="number" min={0.5} max={10} step={0.5} value={q.points || 2} onChange={(e) => set({ points: parseFloat(e.target.value) || 0.5 })} />
              </label>
            </div>
            <DropField
              label="متن سؤال"
              value={q.prompt || ''}
              rows={5}
              placeholder="متن سؤال را بنویسید یا ابزار را اینجا بکشید"
              active={target === 'prompt'}
              onFocus={() => setTarget('prompt')}
              onChange={(v) => writeField('prompt', v)}
              onDropTool={(tool) => { setTarget('prompt'); applyTo('prompt', tool); }}
              caretRef={caret}
            />
            <div
              className="qs-figdrop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                const tool = parseTool(e);
                if (tool && (tool.kind === 'figure' || tool.kind === 'image')) applyTo('prompt', tool);
              }}
            >
              <QuestionFigureEditor value={q.figure || null} onChange={(figure) => set({ figure })} />
            </div>
          </>
        )}

        {mode === 'answer' && (
          <div className="qs-preview">
            <small>صورت سؤال</small>
            <RichContent text={q.prompt} figure={q.figure} />
          </div>
        )}

        {(q.type === 'mcq' || q.type === 'tf') && (
          <div className="qs-opts">
            <label>گزینه‌ها — برای پاسخ صحیح روی دکمه بزنید؛ متن گزینه هم ابزار می‌گیرد</label>
            {(q.options || []).map((opt: any, i: number) => (
              <div className="qs-opt" key={i}>
                <span>{opt.id || String.fromCharCode(97 + i)}</span>
                <DropField
                  label={`گزینه ${i + 1}`}
                  value={opt.text || ''}
                  rows={2}
                  active={target === `opt:${i}`}
                  onFocus={() => setTarget(`opt:${i}`)}
                  onChange={(v) => writeField(`opt:${i}`, v)}
                  onDropTool={(tool) => { setTarget(`opt:${i}`); applyTo(`opt:${i}`, tool); }}
                  caretRef={caret}
                />
                <button type="button" className={opt.is_correct ? 'ok' : ''} onClick={() => set({ options: (q.options || []).map((o: any, idx: number) => ({ ...o, is_correct: idx === i })) })}>
                  {opt.is_correct ? 'پاسخ صحیح' : 'این صحیح است'}
                </button>
                {q.type === 'mcq' && (q.options || []).length > 2 && (
                  <button type="button" className="del" onClick={() => set({ options: (q.options || []).filter((_: any, idx: number) => idx !== i) })}><FiTrash2 /></button>
                )}
              </div>
            ))}
            {q.type === 'mcq' && (
              <button type="button" className="add" onClick={() => set({ options: [...(q.options || []), { id: String.fromCharCode(97 + (q.options || []).length), text: '', is_correct: false }] })}>
                <FiPlus /> گزینه
              </button>
            )}
          </div>
        )}

        {(q.type === 'fitb' || q.type === 'short') && (
          <DropField
            label="پاسخ صحیح (چند جواب را با / جدا کنید)"
            value={q.correct_answer || ''}
            rows={3}
            placeholder="پاسخ را بنویسید یا ابزار را روی این کادر رها کنید"
            active={target === 'answer'}
            onFocus={() => setTarget('answer')}
            onChange={(v) => writeField('answer', v)}
            onDropTool={(tool) => { setTarget('answer'); applyTo('answer', tool); }}
            caretRef={caret}
          />
        )}

        {mode === 'question' && (
          <DropField
            label="توضیح / راه‌حل (اختیاری)"
            value={q.explanation || ''}
            rows={3}
            active={target === 'explanation'}
            onFocus={() => setTarget('explanation')}
            onChange={(v) => writeField('explanation', v)}
            onDropTool={(tool) => { setTarget('explanation'); applyTo('explanation', tool); }}
            caretRef={caret}
          />
        )}
      </div>
      <input ref={fileRef} type="file" accept="image/*" hidden onChange={(e) => onImage(e.target.files?.[0])} />
      {wizard ? (
        <ToolWizard
          tool={wizard}
          onClose={() => setWizard(null)}
          onInsert={(latex) => { insertLatex(latex); setWizard(null); }}
        />
      ) : null}
      <style>{`
        .qs-wrap{display:flex;gap:12px;align-items:stretch;min-height:480px}
        .qs-main{flex:1;min-width:0;display:flex;flex-direction:column;gap:12px}
        .qs-row{display:grid;grid-template-columns:1.4fr .7fr .7fr;gap:8px}
        .qs-row label{display:flex;flex-direction:column;gap:4px;font-size:.78rem;font-weight:800;color:#334155}
        .qs-row input,.qs-row select{border:1px solid #e2e8f0;border-radius:10px;padding:8px;font-family:inherit}
        .qs-drop{border:1.5px dashed #cbd5e1;border-radius:14px;padding:8px 10px;background:#fff;transition:border-color .15s,background .15s}
        .qs-drop.on{border-color:#1e40af;background:#eff6ff}
        .qs-drop label{display:block;font-size:.75rem;font-weight:800;color:#334155;margin-bottom:4px}
        .qs-drop textarea{width:100%;box-sizing:border-box;border:0;resize:vertical;font-family:inherit;background:transparent}
        .qs-live{margin-top:6px;padding-top:6px;border-top:1px solid #e2e8f0}
        .qs-ph{margin:4px 0 0;color:#94a3b8;font-size:.72rem}
        .qs-figdrop{border:1.5px dashed #cbd5e1;border-radius:14px;padding:8px}
        .qs-preview{background:#f8fafc;border:1px solid #e2e8f0;border-radius:14px;padding:12px}
        .qs-preview small{display:block;color:#64748b;font-weight:800;margin-bottom:6px}
        .qs-opts{background:#f8fafc;border-radius:14px;padding:10px}
        .qs-opt{display:grid;grid-template-columns:24px 1fr auto auto;gap:8px;align-items:start;margin-bottom:8px}
        .qs-opt > span{margin-top:28px;font-weight:800;color:#64748b}
        .qs-opt button{margin-top:22px;border:0;border-radius:8px;padding:6px 10px;font-family:inherit;font-size:.72rem;font-weight:800;cursor:pointer;background:#e2e8f0}
        .qs-opt button.ok{background:#1e40af;color:#fff}
        .qs-opt button.del{background:#fee2e2;color:#b91c1c}
        .qs-opts .add{border:0;background:#eef2ff;color:#1e3a8a;border-radius:8px;padding:8px 12px;font-family:inherit;font-weight:800;cursor:pointer}
        @media (max-width:860px){.qs-wrap{flex-direction:column}.qs-row,.qs-opt{grid-template-columns:1fr}}
      `}</style>
    </div>
  );
};

export default QuestionStudio;
