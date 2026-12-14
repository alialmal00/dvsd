import React, { useEffect, useMemo, useState } from 'react';
import {
  FiPlus, FiTrash2, FiCopy, FiArrowUp, FiArrowDown, FiSave, FiX,
  FiUpload, FiCheck, FiChevronLeft, FiChevronRight, FiFileText,
} from 'react-icons/fi';
import { classExamService } from '../../services/classExamService';
import { classService } from '../../services/classService';
import { importExamPaper } from '../../services/geminiService';
import QuestionStudio from './QuestionStudio';
import RichContent from '../RichContent';
import { blankQuestion, parseExamText, redistributePoints } from '../../utils/paperParse';
import ExamAdvancedSettings from './ExamAdvancedSettings';
import { defaultAdvanced, mergeExamConfig, type ClassExamAdvanced } from '../../utils/classExamSettings';
import { extractExamFile } from '../../utils/fileExtract';
import type { Question } from '../../types';

interface Props {
  teacherName: string;
  classId: number;
  className?: string;
  initialMode?: 'build' | 'file';
  onClose?: () => void;
  onSaved?: () => void;
}

type Step = 'file' | 'questions' | 'answers';

function looksVisual(text: string) {
  const t = String(text || '');
  if (/جدول|نمودار|شکل|محور|مدار|تناوبی|\btable\b|\bgraph\b|\bfigure\b|\bchart\b/i.test(t)) return true;
  return (t.match(/\|/g) || []).length >= 8;
}

function fmtSize(n: number) {
  if (n < 1024) return `${n} بایت`;
  if (n < 1024 * 1024) return `${Math.round(n / 1024)} کیلوبایت`;
  return `${(n / (1024 * 1024)).toFixed(1)} مگابایت`;
}

const ACCEPT = '.txt,.md,.docx,.pdf,.html,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document';

const ManualExamBuilder: React.FC<Props> = ({
  teacherName, classId, className, initialMode = 'build', onClose, onSaved,
}) => {
  const fromFile = initialMode === 'file';
  const [step, setStep] = useState<Step>(fromFile ? 'file' : 'questions');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [duration, setDuration] = useState(30);
  const [questions, setQuestions] = useState<Question[]>(fromFile ? [] : [blankQuestion(0)]);
  const [selected, setSelected] = useState(0);
  const [busy, setBusy] = useState(false);
  const [phase, setPhase] = useState('');
  const [fileName, setFileName] = useState('');
  const [fileSize, setFileSize] = useState(0);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);
  const [paste, setPaste] = useState('');
  const [advanced, setAdvanced] = useState<ClassExamAdvanced>(defaultAdvanced());
  const [members, setMembers] = useState<{ user_id: number; name: string }[]>([]);
  const [extractNote, setExtractNote] = useState('');
  const [dragOver, setDragOver] = useState(false);

  const localPreview = useMemo(() => parseExamText(paste), [paste]);

  useEffect(() => {
    if (!classId) return;
    classService.getClassMembers(Number(classId)).then((r) => {
      if (r.success && r.members) {
        setMembers(r.members.filter((m: any) => m.role === 'student' || !m.role).map((m: any) => ({ user_id: m.user_id, name: m.name })));
      }
    });
  }, [classId]);

  const toast = (type: 'ok' | 'err', text: string) => {
    setMessage({ type, text });
    if (type === 'ok') setTimeout(() => setMessage(null), 5000);
  };

  const updateAt = (idx: number, next: Question) => {
    setQuestions((prev) => prev.map((q, i) => (i === idx ? next : q)));
  };

  const addQ = () => {
    const q = blankQuestion(questions.length);
    setQuestions((prev) => [...prev, q]);
    setSelected(questions.length);
  };

  const resetFile = () => {
    setFileName('');
    setFileSize(0);
    setPaste('');
    setExtractNote('');
  };

  const acceptQuestions = (qs: Question[], examTitle?: string, note?: string) => {
    if (!qs.length) {
      toast('err', 'سؤالی پیدا نشد. متن را کامل‌تر کنید یا فایل دیگری بفرستید.');
      return false;
    }
    setQuestions(qs);
    setSelected(0);
    if (!title.trim() && examTitle) setTitle(String(examTitle));
    if (!title.trim()) setTitle('آزمون کلاس');
    setStep('questions');
    toast('ok', note || `${qs.length} سؤال آماده شد. پیش‌نمایش را ببینید و با ابزارها ویرایش کنید.`);
    return true;
  };

  const runImport = async (text: string) => {
    const trimmed = String(text || '').trim();
    if (!trimmed) {
      toast('err', 'ابتدا فایل را انتخاب کنید یا متن برگه را بچسبانید.');
      return;
    }
    setBusy(true);
    setPhase('در حال ساخت سؤال‌ها...');
    const local = parseExamText(trimmed);
    const skipRemote = local.questions.length >= 2 && !looksVisual(trimmed);
    try {
      if (skipRemote) {
        acceptQuestions(local.questions, '', `${local.questions.length} سؤال از متن فایل ساخته شد.`);
        return;
      }
      const data = await importExamPaper({ text: trimmed });
      const qs = (data.questions || []) as Question[];
      if (qs.length) {
        acceptQuestions(qs, data.title, (data as any).warning || undefined);
        return;
      }
      if (local.questions.length) {
        acceptQuestions(local.questions, '', 'سؤال‌ها از متن فایل ساخته شد.');
        return;
      }
      toast('err', 'سؤالی از این فایل به دست نیامد. متن را ویرایش کنید یا متن واضح‌تری بچسبانید.');
    } catch (e: any) {
      if (local.questions.length) {
        acceptQuestions(local.questions, '', 'سؤال‌ها از متن فایل ساخته شد.');
      } else {
        toast('err', e?.message || 'خواندن فایل انجام نشد. چند دقیقه بعد دوباره تلاش کنید.');
      }
    } finally {
      setBusy(false);
      setPhase('');
    }
  };

  const onFile = async (file?: File | null) => {
    if (!file || busy) return;
    if (file.size > 8 * 1024 * 1024) {
      toast('err', 'حجم فایل حداکثر ۸ مگابایت باشد.');
      return;
    }
    setFileName(file.name);
    setFileSize(file.size);
    setExtractNote('');
    setMessage(null);
    setBusy(true);
    setPhase('در حال خواندن فایل...');
    try {
      const extracted = await extractExamFile(file);
      const text = extracted.text || '';
      if (text.trim()) {
        setPaste(text);
        const found = parseExamText(text).questions.length;
        setExtractNote(found
          ? `متن فایل خوانده شد. ${found} سؤال شماره‌دار پیدا شد — در صورت نیاز متن را اصلاح کنید و ادامه دهید.`
          : (extracted.warning || 'متن خوانده شد. اگر سؤال‌ها جدا نیستند، هر سؤال را با «۱-» شروع کنید.'));
      } else {
        setPaste('');
        setExtractNote(extracted.warning || 'متن فایل خوانده نشد. متن را اینجا بچسبانید.');
      }
    } catch (e: any) {
      toast('err', e?.message || 'فایل خوانده نشد');
    } finally {
      setBusy(false);
      setPhase('');
    }
  };

  const validateQuestions = () => {
    if (!title.trim()) return 'عنوان آزمون را بنویسید';
    if (!questions.length) return 'حداقل یک سؤال لازم است';
    for (let i = 0; i < questions.length; i++) {
      if (!String(questions[i].prompt || '').trim()) return `سؤال ${i + 1} متن ندارد`;
    }
    return '';
  };

  const validateAnswers = () => {
    for (let i = 0; i < questions.length; i++) {
      const q = questions[i];
      if ((q.type === 'mcq' || q.type === 'tf') && !(q.options || []).some((o) => o.is_correct)) {
        return `برای سؤال ${i + 1} پاسخ صحیح را مشخص کنید`;
      }
      if ((q.type === 'fitb' || q.type === 'short') && !String(q.correct_answer || '').trim()) {
        return `برای سؤال ${i + 1} پاسخ را بنویسید`;
      }
    }
    return '';
  };

  const save = async (publish: boolean) => {
    const err = validateQuestions() || validateAnswers();
    if (err) { toast('err', err); return; }
    setBusy(true);
    try {
      const valid = questions.map((q, idx) => ({
        q_id: q.q_id || `q_${idx + 1}`,
        type: q.type || 'mcq',
        prompt: q.prompt,
        options: q.options || [],
        correct_answer: q.correct_answer || '',
        concept_tags: q.concept_tags || [],
        difficulty: q.difficulty || 3,
        points: q.points || 2,
        explanation: q.explanation || '',
        solution_steps: q.solution_steps || '',
        figure: q.figure || null,
      }));
      const created = await classExamService.createExam({
        class_id: Number(classId),
        title: title.trim(),
        description: description.trim() || `آزمون کلاس ${className || ''}`.trim(),
        exam_data: {
          id: `exam_${Date.now()}`,
          title: title.trim(),
          type: 'ترکیبی',
          difficulty: 'متوسط',
          questions: valid,
        },
        config: {
          exam_type: 'ترکیبی',
          difficulty: 'متوسط',
          num_questions: valid.length,
          user_name: teacherName,
          exam_duration: duration,
          source: 'manual',
          ...mergeExamConfig({}, advanced),
        },
      });
      if (!created.success || !created.exam) {
        toast('err', created.message || 'ذخیره انجام نشد');
        return;
      }
      if (publish && created.exam.id) {
        const pub = await classExamService.publishExam(created.exam.id);
        if (!pub.success) {
          toast('err', pub.message || 'ذخیره شد اما انتشار انجام نشد');
          onSaved?.();
          return;
        }
      }
      toast('ok', publish ? 'آزمون در کلاس منتشر شد' : 'پیش‌نویس ذخیره شد');
      onSaved?.();
      setTimeout(() => onClose?.(), 500);
    } finally {
      setBusy(false);
    }
  };

  const goAnswers = () => {
    const err = validateQuestions();
    if (err) { toast('err', err); return; }
    setStep('answers');
  };

  const pointsSum = questions.reduce((s, q) => s + (Number(q.points) || 0), 0);
  const current = questions[selected];
  const canConvert = !busy && !!paste.trim();
  const showFileStep = fromFile || step === 'file';

  return (
    <div className="meb">
      <header className="meb-head">
        <div>
          <h2>ساخت آزمون کلاس{className ? ` · ${className}` : ''}</h2>
          <ol>
            {showFileStep ? <li className={step === 'file' ? 'on' : 'done'}>۱. فایل</li> : null}
            <li className={step === 'questions' ? 'on' : (step === 'answers' ? 'done' : '')}>{showFileStep ? '۲' : '۱'}. سؤال‌ها</li>
            <li className={step === 'answers' ? 'on' : ''}>{showFileStep ? '۳' : '۲'}. پاسخ‌ها</li>
          </ol>
        </div>
        {onClose ? <button type="button" className="ghost" onClick={onClose}><FiX size={20} /></button> : null}
      </header>

      {message ? <div className={`meb-toast ${message.type}`}>{message.text}</div> : null}

      {step !== 'file' && (
        <section className="meb-meta">
          <label>عنوان<input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="مثلاً آزمون میان‌ترم" /></label>
          <label>مدت (دقیقه)<input type="number" min={5} max={240} value={duration} onChange={(e) => setDuration(Number(e.target.value) || 30)} /></label>
          <label className="wide">توضیح یا نکته برای دانش‌آموز<input value={description} onChange={(e) => setDescription(e.target.value)} placeholder="اختیاری؛ پیش از شروع آزمون نمایش داده می‌شود" /></label>
        </section>
      )}

      {step === 'file' && (
        <section className="meb-file">
          <p className="meb-lead">
            برگه را بفرستید یا متن را بچسبانید. بعد سؤال‌ها را در پیش‌نمایش می‌بینید و با همان ابزارها صورت و جواب را اصلاح می‌کنید.
          </p>
          <label
            className={`meb-drop ${busy ? 'busy' : ''} ${dragOver ? 'over' : ''}`}
            onDragEnter={(e) => { e.preventDefault(); setDragOver(true); }}
            onDragOver={(e) => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setDragOver(true); }}
            onDragLeave={() => setDragOver(false)}
            onDrop={(e) => {
              e.preventDefault();
              setDragOver(false);
              onFile(e.dataTransfer.files?.[0]);
            }}
          >
            <FiUpload size={32} />
            <strong>{busy ? (phase || 'لطفاً صبر کنید...') : 'فایل را اینجا رها کنید یا انتخاب کنید'}</strong>
            <span>Word ‏(docx)، PDF متنی، یا فایل متنی — حداکثر ۸ مگابایت</span>
            <input
              type="file"
              disabled={busy}
              accept={ACCEPT}
              onChange={(e) => {
                onFile(e.target.files?.[0]);
                e.currentTarget.value = '';
              }}
            />
          </label>

          {fileName && (
            <div className="meb-filechip">
              {fileName ? (
                <span>
                  <FiFileText />
                  {fileName}{fileSize ? ` · ${fmtSize(fileSize)}` : ''}
                </span>
              ) : null}
              <button type="button" onClick={resetFile}>حذف و انتخاب دوباره</button>
            </div>
          )}

          {extractNote ? <div className="meb-note">{extractNote}</div> : null}

          <label className="meb-paste">
            متن برگه
            <textarea
              rows={10}
              value={paste}
              disabled={busy}
              onChange={(e) => setPaste(e.target.value)}
              placeholder={'۱- متن سؤال\nالف) گزینه اول\nب) گزینه دوم\nج) گزینه سوم\nد) گزینه چهارم\n\n۲- سؤال بعدی...'}
            />
          </label>

          {localPreview.questions.length > 0 && (
            <div className="meb-found">
              <strong>{localPreview.questions.length} سؤال در متن پیدا شد</strong>
              <ol>
                {localPreview.questions.slice(0, 8).map((q, i) => (
                  <li key={q.q_id || i}>{(q.prompt || '').replace(/\s+/g, ' ').slice(0, 90)}</li>
                ))}
              </ol>
              {localPreview.questions.length > 8 ? <small>و {localPreview.questions.length - 8} سؤال دیگر</small> : null}
            </div>
          )}

          <div className="meb-file-actions">
            <button type="button" disabled={busy} onClick={() => { setQuestions([blankQuestion(0)]); setStep('questions'); }}>
              ساخت از صفر
            </button>
            <button
              type="button"
              className="primary"
              disabled={!canConvert}
              onClick={() => runImport(paste)}
            >
              ساخت سؤال‌ها
            </button>
          </div>
        </section>
      )}

      {step === 'questions' && (
        <div className="meb-split">
          <aside>
            <div className="meb-side-h">
              <span>{questions.length} سؤال · نمره {pointsSum}</span>
              <div>
                <button type="button" onClick={() => setQuestions(redistributePoints(questions, 20))}>۲۰ نمره</button>
                <button type="button" onClick={addQ}><FiPlus /> سؤال</button>
              </div>
            </div>
            <ul>
              {questions.map((q, i) => (
                <li key={q.q_id || i} className={selected === i ? 'on' : ''} onClick={() => setSelected(i)}>
                  <b>{i + 1}</b>
                  <span>{(q.prompt || 'بدون متن').replace(/\s+/g, ' ').slice(0, 40)}</span>
                  <div>
                    <button type="button" disabled={i === 0} onClick={(e) => { e.stopPropagation(); const n = [...questions]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; setQuestions(n); setSelected(i - 1); }}><FiArrowUp /></button>
                    <button type="button" disabled={i === questions.length - 1} onClick={(e) => { e.stopPropagation(); const n = [...questions]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; setQuestions(n); setSelected(i + 1); }}><FiArrowDown /></button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); const copy = { ...JSON.parse(JSON.stringify(q)), q_id: `q_${Date.now()}_c` }; const n = [...questions]; n.splice(i + 1, 0, copy); setQuestions(n); }}><FiCopy /></button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); if (questions.length === 1) return; setQuestions(questions.filter((_, x) => x !== i)); setSelected(Math.max(0, i - 1)); }}><FiTrash2 /></button>
                  </div>
                </li>
              ))}
            </ul>
          </aside>
          <main>
            {current ? (
              <>
                <div className="meb-paper">
                  <small>پیش‌نمایش صورت سؤال</small>
                  <RichContent text={current.prompt} figure={current.figure} />
                </div>
                <QuestionStudio question={current} mode="question" onChange={(next) => updateAt(selected, next)} />
              </>
            ) : <p>سؤالی نیست. یک سؤال اضافه کنید.</p>}
          </main>
        </div>
      )}

      {step === 'answers' && (
        <div className="meb-split">
          <aside>
            <div className="meb-side-h"><span>تعیین پاسخ صحیح — همان ابزارها برای متن جواب</span></div>
            <ul>
              {questions.map((q, i) => (
                <li key={q.q_id || i} className={selected === i ? 'on' : ''} onClick={() => setSelected(i)}>
                  <b>{i + 1}</b>
                  <span>{(q.prompt || '').replace(/\s+/g, ' ').slice(0, 36)}</span>
                  <em>{(q.type === 'mcq' || q.type === 'tf') ? ((q.options || []).some((o) => o.is_correct) ? '✓' : '—') : (q.correct_answer ? '✓' : '—')}</em>
                </li>
              ))}
            </ul>
          </aside>
          <main>
            {current ? <QuestionStudio question={current} mode="answer" onChange={(next) => updateAt(selected, next)} /> : null}
            <div style={{ marginTop: 16 }}>
              <ExamAdvancedSettings value={advanced} onChange={setAdvanced} members={members} />
            </div>
          </main>
        </div>
      )}

      <footer className="meb-foot">
        <div>
          {step !== 'file' && fromFile ? <button type="button" onClick={() => setStep('file')}><FiChevronRight /> فایل</button> : null}
          {step === 'answers' ? <button type="button" onClick={() => setStep('questions')}><FiChevronRight /> سؤال‌ها</button> : null}
        </div>
        <div>
          {onClose ? <button type="button" onClick={onClose}>انصراف</button> : null}
          {step === 'questions' && (
            <button type="button" className="primary" onClick={goAnswers}>تعیین پاسخ‌ها <FiChevronLeft /></button>
          )}
          {step === 'answers' && (
            <>
              <button type="button" disabled={busy} onClick={() => save(false)}><FiSave /> پیش‌نویس</button>
              <button type="button" className="primary" disabled={busy} onClick={() => save(true)}><FiCheck /> ذخیره و انتشار</button>
            </>
          )}
        </div>
      </footer>

      <style>{`
        .meb{background:#fff;display:flex;flex-direction:column;gap:12px;min-height:72vh;padding:4px}
        .meb-head{display:flex;justify-content:space-between;gap:12px;align-items:flex-start}
        .meb-head h2{margin:0;font-size:1.15rem;color:#1e3a8a}
        .meb-head ol{list-style:none;margin:8px 0 0;padding:0;display:flex;gap:8px;flex-wrap:wrap}
        .meb-head li{padding:4px 10px;border-radius:999px;background:#e2e8f0;font-size:.75rem;font-weight:800;color:#64748b}
        .meb-head li.on{background:#1e40af;color:#fff}
        .meb-head li.done{background:#dbeafe;color:#1e3a8a}
        .ghost{border:0;background:none;cursor:pointer;color:#64748b}
        .meb-toast{padding:10px 12px;border-radius:12px;font-weight:700}
        .meb-toast.ok{background:#ecfdf5;color:#047857}
        .meb-toast.err{background:#fef2f2;color:#b91c1c}
        .meb-meta{display:grid;grid-template-columns:2fr .7fr;gap:8px}
        .meb-meta .wide{grid-column:1/-1}
        .meb-meta label,.meb-paste{display:flex;flex-direction:column;gap:4px;font-size:.78rem;font-weight:800;color:#334155}
        .meb-meta input,.meb-file textarea{border:1px solid #e2e8f0;border-radius:10px;padding:8px 10px;font-family:inherit}
        .meb-file{display:flex;flex-direction:column;gap:12px}
        .meb-lead{margin:0;color:#475569;font-size:.88rem;line-height:1.7}
        .meb-drop{position:relative;border:1.6px dashed #93c5fd;border-radius:18px;padding:28px;text-align:center;display:flex;flex-direction:column;gap:6px;align-items:center;color:#1e3a8a;background:#eff6ff;cursor:pointer}
        .meb-drop.over{background:#dbeafe;border-color:#1e40af}
        .meb-drop.busy{opacity:.7;pointer-events:none}
        .meb-drop input{position:absolute;inset:0;opacity:0;cursor:pointer}
        .meb-drop span{color:#64748b;font-size:.82rem}
        .meb-filechip{display:flex;justify-content:space-between;align-items:center;gap:8px;background:#f8fafc;border-radius:12px;padding:8px 12px;font-size:.82rem;font-weight:700;color:#1e3a8a}
        .meb-filechip span{display:flex;align-items:center;gap:8px}
        .meb-filechip button{border:0;background:none;color:#b91c1c;font-family:inherit;font-weight:800;cursor:pointer}
        .meb-thumbs{display:flex;gap:10px;flex-wrap:wrap;align-items:flex-end}
        .meb-thumbs figure{margin:0;width:120px}
        .meb-thumbs img{width:120px;height:88px;object-fit:cover;border-radius:10px;border:1px solid #e2e8f0}
        .meb-thumbs button{border:0;background:none;color:#b91c1c;font-family:inherit;font-weight:800;cursor:pointer;font-size:.72rem}
        .meb-thumbs em{font-style:normal;color:#64748b;font-size:.75rem}
        .meb-note{background:#fff7ed;color:#9a3412;border-radius:12px;padding:10px 12px;font-size:.82rem;line-height:1.6}
        .meb-found{background:#f8fafc;border-radius:12px;padding:10px 12px}
        .meb-found strong{color:#1e3a8a;font-size:.82rem}
        .meb-found ol{margin:6px 0 0;padding-right:18px;color:#475569;font-size:.8rem}
        .meb-file-actions{display:flex;gap:8px;justify-content:flex-end;flex-wrap:wrap}
        .meb-split{display:grid;grid-template-columns:240px 1fr;gap:12px;min-height:440px}
        .meb-split aside{background:#f8fafc;border-radius:14px;overflow:hidden;display:flex;flex-direction:column}
        .meb-side-h{padding:10px;background:#e2e8f0;display:flex;justify-content:space-between;gap:6px;font-size:.75rem;font-weight:800}
        .meb-side-h button{border:0;background:#fff;border-radius:8px;padding:4px 8px;font-family:inherit;font-weight:800;cursor:pointer}
        .meb-split ul{list-style:none;margin:0;padding:8px;overflow:auto;flex:1}
        .meb-split li{display:flex;gap:6px;align-items:center;padding:8px;border-radius:10px;cursor:pointer;background:#fff;margin-bottom:6px;border:1px solid transparent}
        .meb-split li.on{border-color:#1e40af;background:#eff6ff}
        .meb-split li b{width:22px;height:22px;border-radius:6px;background:#e2e8f0;display:flex;align-items:center;justify-content:center;font-size:.7rem}
        .meb-split li.on b{background:#1e40af;color:#fff}
        .meb-split li span{flex:1;font-size:.75rem;color:#475569}
        .meb-split li em{font-style:normal;color:#047857;font-weight:800}
        .meb-split li button{border:0;background:none;cursor:pointer;color:#94a3b8}
        .meb-split main{border:1px solid #e2e8f0;border-radius:14px;padding:12px;overflow:auto}
        .meb-paper{background:#f8fafc;border-radius:12px;padding:10px 12px;margin-bottom:12px}
        .meb-paper small{display:block;color:#64748b;font-weight:800;margin-bottom:4px}
        .meb-foot{display:flex;justify-content:space-between;gap:8px;padding-top:8px;border-top:1px solid #e2e8f0}
        .meb-foot button,.meb-file-actions button{border:1px solid #e2e8f0;background:#fff;border-radius:10px;padding:10px 14px;font-family:inherit;font-weight:800;cursor:pointer;display:inline-flex;gap:6px;align-items:center}
        .meb-foot .primary,.meb-file-actions .primary{background:#1e40af;color:#fff;border-color:#1e40af}
        .meb-file-actions .primary:disabled{opacity:.5;cursor:not-allowed}
        @media (max-width:900px){.meb-meta,.meb-split{grid-template-columns:1fr}}
      `}</style>
    </div>
  );
};

export default ManualExamBuilder;
