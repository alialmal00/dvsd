import React, { useMemo, useState } from 'react';
import { TOOL_GROUPS, type QuestionTool } from '../../utils/questionTools';

interface Props {
  onPick: (tool: QuestionTool) => void;
  hint?: string;
  hideFigures?: boolean;
}

const QuestionToolbox: React.FC<Props> = ({ onPick, hint, hideFigures }) => {
  const [open, setOpen] = useState('build');
  const [q, setQ] = useState('');

  const groups = useMemo(() => {
    const base = hideFigures ? TOOL_GROUPS.filter((g) => g.id !== 'fig') : TOOL_GROUPS;
    const s = q.trim();
    if (!s) return base;
    return base.map((g) => ({
      ...g,
      items: g.items.filter((it) => it.label.includes(s) || it.id.includes(s) || (it.hint || '').includes(s)),
    })).filter((g) => g.items.length);
  }, [q, hideFigures]);

  const dragStart = (e: React.DragEvent, tool: QuestionTool) => {
    const raw = JSON.stringify(tool);
    e.dataTransfer.setData('application/x-az-tool', raw);
    e.dataTransfer.setData('text/plain', raw);
    e.dataTransfer.effectAllowed = 'copy';
  };

  return (
    <aside className="qtb">
      <header>
        <strong>ابزارها</strong>
        <span>بکشید روی متن سؤال یا جواب، یا کلیک کنید</span>
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی ابزار..." />
      </header>
      {hint ? <p className="qtb-hint">{hint}</p> : null}
      <div className="qtb-list">
        {groups.map((g) => (
          <section key={g.id}>
            <button type="button" className={open === g.id ? 'on' : ''} onClick={() => setOpen(open === g.id ? '' : g.id)}>
              {g.title}
              <b>{g.items.length}</b>
            </button>
            {open === g.id && (
              <div className="qtb-items">
                {g.items.map((it) => (
                  <button
                    type="button"
                    key={it.id}
                    draggable
                    title={it.hint || it.label}
                    onDragStart={(e) => dragStart(e, it)}
                    onClick={() => onPick(it)}
                  >
                    {it.label}
                  </button>
                ))}
              </div>
            )}
          </section>
        ))}
      </div>
      <style>{`
        .qtb{width:250px;flex-shrink:0;background:#f8fafc;border:1px solid #e2e8f0;border-radius:16px;display:flex;flex-direction:column;max-height:100%;overflow:hidden}
        .qtb header{padding:12px;border-bottom:1px solid #e2e8f0}
        .qtb header strong{display:block;color:#1e3a8a;font-size:.9rem}
        .qtb header span{display:block;color:#64748b;font-size:.7rem;margin:4px 0 8px;line-height:1.5}
        .qtb header input{width:100%;box-sizing:border-box;border:1px solid #e2e8f0;border-radius:10px;padding:7px 10px;font-family:inherit}
        .qtb-hint{margin:0;padding:8px 12px;font-size:.72rem;color:#1e40af;background:#eff6ff}
        .qtb-list{overflow:auto;padding:8px}
        .qtb-list section{margin-bottom:6px}
        .qtb-list section > button{width:100%;display:flex;justify-content:space-between;align-items:center;border:0;background:#fff;border-radius:10px;padding:8px 10px;font-family:inherit;font-weight:800;color:#334155;cursor:pointer}
        .qtb-list section > button.on{background:#1e40af;color:#fff}
        .qtb-list section > button b{font-size:.65rem;opacity:.7}
        .qtb-items{display:flex;flex-wrap:wrap;gap:6px;padding:8px 2px 10px}
        .qtb-items button{border:1px solid #e2e8f0;background:#fff;border-radius:999px;padding:5px 9px;font-family:inherit;font-size:.75rem;font-weight:800;color:#1e3a8a;cursor:grab}
        .qtb-items button:hover{border-color:#1e40af;background:#eff6ff}
        @media (max-width:860px){.qtb{width:100%;max-height:220px}}
      `}</style>
    </aside>
  );
};

export default QuestionToolbox;
