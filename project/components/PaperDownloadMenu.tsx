import React, { useEffect, useRef, useState } from 'react';
import { RefreshCw } from 'lucide-react';

interface Props {
  label: string;
  busy?: boolean;
  canPdf?: boolean;
  onPdf: () => void;
  onDoc: () => void;
  onPrint?: () => void;
}

const PaperDownloadMenu: React.FC<Props> = ({ label, busy, canPdf = true, onPdf, onDoc, onPrint }) => {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  return (
    <div ref={ref} className="pdm" style={{ position: 'relative', display: 'inline-block' }}>
      <button type="button" className="pdm-btn" disabled={busy} onClick={() => setOpen((v) => !v)}>
        {busy ? <RefreshCw className="spin" size={16} /> : null}
        {label}
      </button>
      {open && (
        <div className="pdm-menu" style={{
          position: 'absolute', bottom: '110%', right: 0, minWidth: 220, zIndex: 20,
          background: '#fff', border: '1px solid #e2e8f0', borderRadius: 12, boxShadow: '0 10px 28px rgba(15,23,42,.12)', overflow: 'hidden',
        }}>
          {canPdf && <button type="button" style={itemStyle} onClick={() => { setOpen(false); onPdf(); }}>دانلود PDF</button>}
          <button type="button" style={itemStyle} onClick={() => { setOpen(false); onDoc(); }}>دانلود Word — قابل ویرایش</button>
          {onPrint ? <button type="button" style={itemStyle} onClick={() => { setOpen(false); onPrint(); }}>چاپ</button> : null}
        </div>
      )}
    </div>
  );
};

const itemStyle: React.CSSProperties = {
  display: 'block', width: '100%', textAlign: 'right', border: 0, background: '#fff',
  padding: '10px 14px', fontFamily: 'inherit', fontWeight: 800, cursor: 'pointer', fontSize: 13,
};

export default PaperDownloadMenu;
