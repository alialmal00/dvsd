import React, { useState } from 'react';
import type { GeminiResponse, Question } from '../types';
import RichContent from './RichContent';

interface Props {
  examData: GeminiResponse;
  onConfirm: (examData: GeminiResponse) => void;
  onBack: () => void;
}

const typeFa = (t: string) => (
  t === 'mcq' ? 'چهارگزینه‌ای' : t === 'tf' ? 'درست/نادرست' : t === 'fitb' ? 'جای‌خالی' : t === 'short' ? 'پاسخ کوتاه' : t
);

const QuestionReview: React.FC<Props> = ({ examData, onConfirm, onBack }) => {
  const [questions, setQuestions] = useState<Question[]>(examData.exam.questions || []);

  const removeAt = (idx: number) => {
    setQuestions((prev) => prev.filter((_, i) => i !== idx));
  };

  const confirm = () => {
    if (!questions.length) return;
    onConfirm({
      ...examData,
      exam: { ...examData.exam, questions },
    });
  };

  return (
    <div className="exam-config-card qr-page">
      <h2 className="exam-config-title">بررسی سؤال‌ها</h2>
      <p className="exam-config-subtitle">اگر سؤالی نامناسب است حذف کنید، بعد آزمون را شروع کنید.</p>
      {examData.curriculum && (
        <p className="catalog-note">{examData.curriculum.grade} · {examData.curriculum.book}</p>
      )}
      <div className="qr-list">
        {questions.map((q, idx) => (
          <article key={q.q_id || idx} className="qr-item">
            <div className="qr-head">
              <strong>سؤال {(idx + 1).toLocaleString('fa-IR')} · {typeFa(q.type)}</strong>
              <span className={q.qc_status === 'approved' ? 'ok' : 'warn'}>
                {q.qc_status === 'approved' ? 'تأییدشده' : 'نیازمند بررسی'}
              </span>
            </div>
            <RichContent text={q.prompt} figure={q.figure} />
            {!!q.qc_notes?.length && <p className="qr-note">{q.qc_notes.join('، ')}</p>}
            <button type="button" className="qr-del" onClick={() => removeAt(idx)}>حذف این سؤال</button>
          </article>
        ))}
        {!questions.length && <p className="catalog-note">همه سؤال‌ها حذف شده‌اند. بازگردید و دوباره بسازید.</p>}
      </div>
      <div className="wizard-nav">
        <button type="button" className="exam-config-source-btn inactive" onClick={onBack}>بازگشت</button>
        <button type="button" className="exam-config-submit-btn" disabled={!questions.length} onClick={confirm}>تأیید و شروع آزمون</button>
      </div>
      <style>{`
        .qr-page .exam-config-title { display: block; text-align: right; font-size: 1.25rem; margin-bottom: 6px; }
        .qr-page .exam-config-subtitle { text-align: right; margin-bottom: 16px; }
        .qr-list { display: flex; flex-direction: column; gap: 10px; }
        .qr-item { border: 1px solid #e2e8f0; border-radius: 14px; padding: 14px; background: #fff; }
        .qr-head { display: flex; justify-content: space-between; gap: 8px; margin-bottom: 8px; }
        .qr-head .ok { color: #047857; font-size: 12px; font-weight: 700; }
        .qr-head .warn { color: #b45309; font-size: 12px; font-weight: 700; }
        .qr-note { font-size: 12px; color: #b45309; margin: 8px 0 0; }
        .qr-del { background: none; border: 0; color: #b91c1c; cursor: pointer; font-family: inherit; margin-top: 8px; font-weight: 600; }
      `}</style>
    </div>
  );
};

export default QuestionReview;
