// components/RichContent.tsx
import React, { useMemo } from 'react';
import 'katex/dist/katex.min.css';
import { renderLatexHtml } from '../utils/renderLatex';
import QuestionFigure, { figureStyles, type QuestionFigureData } from './QuestionFigure';

interface Props {
  text?: string;
  figure?: QuestionFigureData | null;
  className?: string;
}

const RichContent: React.FC<Props> = ({ text = '', figure = null, className }) => {
  const html = useMemo(() => renderLatexHtml(text), [text]);
  if (!text && !figure) return null;
  return (
    <div className={`rich-content ${className || ''}`}>
      {text ? <div className="rich-text" dangerouslySetInnerHTML={{ __html: html }} /> : null}
      {figure ? <QuestionFigure figure={figure} /> : null}
      <style>{`
        .rich-content { line-height: 1.85; word-break: break-word; }
        .rich-content .rich-text { white-space: normal; }
        .rich-content .katex { font-size: 1.12em; direction: ltr; display: inline-block; text-align: left; }
        .rich-content .katex-display { display: block; margin: 10px 0; overflow-x: auto; overflow-y: hidden; direction: ltr; text-align: center; }
        ${figureStyles}
      `}</style>
    </div>
  );
};

export default RichContent;
