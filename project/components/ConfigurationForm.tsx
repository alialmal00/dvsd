// components/ConfigurationForm.tsx
import React, { useEffect, useState } from 'react';
import type { ExamConfig, ExamType, Difficulty } from '../types';
import { FileText, Settings, User, Book, Hash, BarChart3, Clock, Edit3 } from 'lucide-react';
import curriculumService from '../services/curriculumService';
import '../styles/exam-config.css';

interface Props {
  onStartExam: (config: ExamConfig) => void;
  initialConfig: ExamConfig;
  error: string | null;
  sourceMode?: 'catalog' | 'file';
  limits?: {
    maxExams: number;
    maxQuestions: number;
    maxFileChars: number;
    examsUsed: number;
  };
}

function detectOutlineKind(book: any, chapters: any[]) {
  const stored = String(book?.outline_kind || '');
  if (stored === 'lesson' || stored === 'section' || stored === 'chapter') return stored;
  const titles = (chapters || []).map((c) => String(c.title || ''));
  if (!titles.length) return 'chapter';
  const lessonN = titles.filter((t) => /^درس\b/.test(t)).length;
  const sectionN = titles.filter((t) => /^بخش\b/.test(t)).length;
  if (sectionN >= Math.max(1, titles.length / 3)) return 'section';
  if (lessonN >= Math.max(1, titles.length / 2)) return 'lesson';
  return 'chapter';
}

function outlineCopy(kind: string) {
  if (kind === 'lesson') {
    return { step: 'درس', plural: 'درس‌ها', one: 'درس', all: 'همه درس‌ها', pick: 'هر درس را جدا انتخاب کنید. اگر هیچ‌کدام را نزنید از همه درس‌ها سؤال می‌آید.', child: 'زیربخش' };
  }
  if (kind === 'section') {
    return { step: 'بخش', plural: 'بخش‌ها', one: 'بخش', all: 'همه بخش‌ها', pick: 'بخش را انتخاب کنید. اگر آن بخش فصل دارد، می‌توانید فصل را جدا نگه دارید.', child: 'فصل' };
  }
  return { step: 'فصل', plural: 'فصل‌ها', one: 'فصل', all: 'همه فصل‌ها', pick: 'فصل را انتخاب کنید. اگر آن فصل درس دارد، می‌توانید فقط بعضی درس‌ها را نگه دارید.', child: 'درس' };
}

function unitHeading(ch: any, one: string) {
  const t = String(ch?.title || '').trim();
  if (/^(فصل|درس|بخش|ستایش|نیایش)\b/.test(t)) return t;
  return `${one} ${ch.chapter_number || ''} — ${t}`.replace(' —  —', ' —').replace(/\s+—\s+$/, '');
}

const TRACK_FA: Record<string, string> = {
  riazi: 'ریاضی',
  tajrobi: 'تجربی',
  ensani: 'انسانی',
};

function groupGrades(list: any[]) {
  const order = ['ابتدایی', 'متوسطه اول', 'متوسطه دوم'];
  const map = new Map<string, any[]>();
  list.forEach((g) => {
    const n = Number(g.grade_number);
    const key = g.level_name
      || (n >= 1 && n <= 6 ? 'ابتدایی' : n >= 7 && n <= 9 ? 'متوسطه اول' : n >= 10 && n <= 12 ? 'متوسطه دوم' : 'سایر');
    const arr = map.get(key) || [];
    arr.push(g);
    map.set(key, arr);
  });
  const labels = [...order.filter((l) => map.has(l)), ...[...map.keys()].filter((k) => !order.includes(k))];
  return labels.map((label) => ({ label, items: map.get(label) || [] }));
}

function gradeChipLabel(g: any) {
  return String(g.name_fa || '').replace(/^پایه\s*/, '') || String(g.grade_number);
}

const TIME_OPTIONS = [
  { value: 5, label: '۵ دقیقه' },
  { value: 10, label: '۱۰ دقیقه' },
  { value: 15, label: '۱۵ دقیقه' },
  { value: 20, label: '۲۰ دقیقه' },
  { value: 30, label: '۳۰ دقیقه' },
  { value: 45, label: '۴۵ دقیقه' },
  { value: 60, label: '۱ ساعت' },
  { value: 90, label: '۱.۵ ساعت' },
  { value: 120, label: '۲ ساعت' },
  { value: 0, label: '⏱️ زمان دلخواه' }
];

const ConfigurationForm: React.FC<Props> = ({
  onStartExam,
  initialConfig,
  error,
  sourceMode = 'catalog',
  limits
}) => {
  const fileOnly = sourceMode === 'file';
  const [config, setConfig] = useState<ExamConfig>({
    ...initialConfig,
    exam_duration: initialConfig.exam_duration || 30,
    chapter_ids: initialConfig.chapter_ids || [],
    topic_ids: initialConfig.topic_ids || [],
  });
  const [step, setStep] = useState(sourceMode === 'file' ? 4 : 1);
  const [grades, setGrades] = useState<any[]>([]);
  const [books, setBooks] = useState<any[]>([]);
  const [bookDetail, setBookDetail] = useState<any>(null);
  const [loadingCatalog, setLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [sourceMethod, setSourceMethod] = useState<'text' | 'file'>(sourceMode === 'file' ? 'file' : 'text');
  const [fileName, setFileName] = useState<string>('');
  const [isProcessingFile, setIsProcessingFile] = useState(false);
  const [customTime, setCustomTime] = useState<boolean>(false);
  const [customTimeValue, setCustomTimeValue] = useState<number>(30);
  const [formHint, setFormHint] = useState<string | null>(null);
  const [bookQuery, setBookQuery] = useState('');
  const [trackFilter, setTrackFilter] = useState('');
  const [levelKey, setLevelKey] = useState('');

  const maxQuestions = limits?.maxQuestions ?? 0;
  const maxFileChars = limits?.maxFileChars ?? 0;
  const maxExams = limits?.maxExams ?? 0;
  const examsUsed = limits?.examsUsed ?? 0;
  const remainingExams = maxExams - examsUsed;
  const needsSubscription = maxExams <= 0;
  const isExamLimitReached = remainingExams <= 0;

  useEffect(() => {
    let cancelled = false;
    (async () => {
      setLoadingCatalog(true);
      try {
        const res = await curriculumService.grades();
        if (!cancelled) {
          const list = (res.data?.data || []).filter((g: any) => {
            const n = Number(g.grade_number);
            const slug = String(g.slug || g.level_slug || '');
            return n >= 1 && n <= 12 && slug !== 'university' && !/دانشگاه/.test(String(g.name_fa || ''));
          });
          setGrades(list);
        }
      } catch {
        if (!cancelled) setCatalogError('بانک پایه‌ها در دسترس نیست. بعداً دوباره تلاش کنید.');
      } finally {
        if (!cancelled) setLoadingCatalog(false);
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!config.grade_id || step < 2) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await curriculumService.books(Number(config.grade_id));
        if (!cancelled) setBooks(res.data?.data || []);
      } catch {
        if (!cancelled) setBooks([]);
      }
    })();
    return () => { cancelled = true; };
  }, [config.grade_id, step]);

  useEffect(() => {
    if (!config.textbook_id) { setBookDetail(null); return; }
    let cancelled = false;
    (async () => {
      try {
        const res = await curriculumService.book(Number(config.textbook_id));
        if (!cancelled) setBookDetail(res.data?.data || null);
      } catch {
        if (!cancelled) setBookDetail(null);
      }
    })();
    return () => { cancelled = true; };
  }, [config.textbook_id]);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (maxFileChars <= 0) {
      setFormHint('برای بارگذاری فایل، اشتراک فعال لازم است.');
      return;
    }
    setFileName(file.name);
    setIsProcessingFile(true);
    try {
      let text = '';
      if (file.type === 'application/pdf') {
        const pdfjsLib = (window as any).pdfjsLib;
        if (!pdfjsLib) throw new Error('PDF library is not loaded.');
        pdfjsLib.GlobalWorkerOptions.workerSrc = `https://cdnjs.cloudflare.com/ajax/libs/pdf.js/4.5.136/pdf.worker.min.mjs`;
        const arrayBuffer = await file.arrayBuffer();
        const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
        const pageTexts: string[] = [];
        for (let i = 1; i <= pdf.numPages; i++) {
          const page = await pdf.getPage(i);
          const textContent = await page.getTextContent();
          let lastY: number | null = null;
          const lines: string[] = [];
          let buf = '';
          for (const raw of textContent.items as Array<{ str?: string; transform?: number[] }>) {
            const str = String(raw.str || '');
            if (!str) continue;
            const y = Array.isArray(raw.transform) ? raw.transform[5] : null;
            if (lastY != null && y != null && Math.abs(y - lastY) > 3.5) {
              if (buf.trim()) lines.push(buf.trim());
              buf = str;
            } else {
              buf += (buf && !buf.endsWith(' ') && !str.startsWith(' ') ? ' ' : '') + str;
            }
            if (y != null) lastY = y;
          }
          if (buf.trim()) lines.push(buf.trim());
          pageTexts.push(lines.join('\n'));
        }
        text = pageTexts.join('\n\n');
      } else if (file.type.startsWith('text/')) {
        text = await new Promise((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = (event) => resolve(event.target?.result as string);
          reader.onerror = (err) => reject(err);
          reader.readAsText(file);
        });
      } else {
        setFormHint('این فرمت فایل پشتیبانی نمی‌شود. PDF یا متن انتخاب کنید.');
      }
      if (text.length > maxFileChars) {
        setFormHint(`متن منبع ${text.length.toLocaleString('fa-IR')} کاراکتر است؛ سقف پلن شما ${maxFileChars.toLocaleString('fa-IR')} کاراکتر است.`);
        setFileName('');
        return;
      }
      setConfig((prev) => ({ ...prev, source_text: text, booklet_text: text }));
    } catch {
      setFormHint('پردازش فایل انجام نشد. فایل دیگری را امتحان کنید.');
      setFileName('');
    } finally {
      setIsProcessingFile(false);
    }
  };

  const sameId = (a: any, b: any) => Number(a) > 0 && Number(a) === Number(b);

  const selectGrade = (g: any) => {
    const id = Number(g.id);
    if (!id) return;
    setBookQuery('');
    setTrackFilter('');
    setConfig((prev) => ({
      ...prev,
      grade_id: id,
      textbook_id: null,
      subject_id: null,
      chapter_ids: [],
      topic_ids: [],
    }));
    setBooks([]);
    setBookDetail(null);
  };

  const selectBook = (b: any) => {
    const id = Number(b.id);
    if (!id) return;
    setConfig((prev) => ({
      ...prev,
      textbook_id: id,
      subject_id: b.subject_id ? Number(b.subject_id) : prev.subject_id,
      chapter_ids: [],
      topic_ids: [],
    }));
  };

  const chapterTopicIds = (ch: any) => (ch.topics || []).map((t: any) => Number(t.id)).filter(Boolean);

  const isFullChapter = (ch: any, chapterIds: number[], topicIds: number[]) => {
    const cid = Number(ch.id);
    const tps = chapterTopicIds(ch);
    return chapterIds.includes(cid) && !tps.some((t: number) => topicIds.includes(t));
  };

  const toggleChapter = (ch: any) => {
    const id = Number(ch.id);
    if (!id) return;
    setConfig((prev) => {
      const chapterIds = (prev.chapter_ids || []).map(Number);
      const topicIds = (prev.topic_ids || []).map(Number);
      const tps = chapterTopicIds(ch);
      const on = chapterIds.includes(id) || tps.some((t: number) => topicIds.includes(t));
      if (on) {
        return {
          ...prev,
          chapter_ids: chapterIds.filter((x) => x !== id),
          topic_ids: topicIds.filter((t) => !tps.includes(t)),
        };
      }
      return {
        ...prev,
        chapter_ids: [...chapterIds, id],
        topic_ids: topicIds.filter((t) => !tps.includes(t)),
      };
    });
  };

  const toggleLesson = (ch: any, tp: any) => {
    const cid = Number(ch.id);
    const tid = Number(tp.id);
    if (!cid || !tid) return;
    setConfig((prev) => {
      let chapterIds = (prev.chapter_ids || []).map(Number);
      let topicIds = (prev.topic_ids || []).map(Number);
      const tps = chapterTopicIds(ch);
      const full = isFullChapter(ch, chapterIds, topicIds);
      if (full) {
        return {
          ...prev,
          chapter_ids: chapterIds.includes(cid) ? chapterIds : [...chapterIds, cid],
          topic_ids: [...topicIds.filter((t) => !tps.includes(t)), ...tps.filter((t: number) => t !== tid)],
        };
      }
      if (topicIds.includes(tid)) {
        topicIds = topicIds.filter((t) => t !== tid);
        if (!tps.some((t: number) => topicIds.includes(t))) chapterIds = chapterIds.filter((x) => x !== cid);
        return { ...prev, chapter_ids: chapterIds, topic_ids: topicIds };
      }
      topicIds = [...topicIds, tid];
      if (!chapterIds.includes(cid)) chapterIds = [...chapterIds, cid];
      if (tps.length && tps.every((t: number) => topicIds.includes(t))) {
        topicIds = topicIds.filter((t) => !tps.includes(t));
      }
      return { ...prev, chapter_ids: chapterIds, topic_ids: topicIds };
    });
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (needsSubscription) {
      setFormHint('برای ساخت آزمون باید اشتراک فعال داشته باشید.');
      return;
    }
    if (isExamLimitReached) {
      setFormHint(`سقف ${maxExams} آزمون ماهانه شما کامل شده است.`);
      return;
    }
    const booklet = String(config.booklet_text || config.source_text || '').trim();
    if (fileOnly) {
      if (booklet.length < 10) {
        setFormHint('برای ساخت آزمون، فایل یا متن جزوه را وارد کنید.');
        return;
      }
    } else {
      if (!config.grade_id && !config.textbook_id && booklet.length < 10) {
        setFormHint('پایه و کتاب را انتخاب کنید. اگر فهرست درس‌ها نیامد، جزوه را وارد کنید.');
        setStep(grades.length ? 1 : 4);
        return;
      }
      if (grades.length && !config.grade_id) {
        setFormHint('لطفاً پایه تحصیلی را انتخاب کنید.');
        setStep(1);
        return;
      }
    }
    const payload: ExamConfig = {
      ...config,
      booklet_text: config.booklet_text || config.source_text || '',
      source_text: config.source_text || config.booklet_text || '',
    };
    onStartExam(payload);
  };

  const chapters = bookDetail?.chapters || [];
  const selectedGrade = grades.find((g) => sameId(g.id, config.grade_id));
  const selectedBook = books.find((b) => sameId(b.id, config.textbook_id));
  const outlineKind = detectOutlineKind(bookDetail || selectedBook, chapters);
  const outline = outlineCopy(outlineKind);
  const gradeBuckets = groupGrades(grades);
  const activeLevel = (levelKey && gradeBuckets.some((b) => b.label === levelKey))
    ? levelKey
    : (gradeBuckets.find((b) => b.items.some((g) => sameId(g.id, config.grade_id)))?.label || gradeBuckets[0]?.label || '');
  const activeGrades = gradeBuckets.find((b) => b.label === activeLevel)?.items || [];
  const bookTracks = Array.from(new Set(books.map((b) => String(b.track || '')).filter(Boolean)));
  const visibleBooks = books.filter((b) => {
    if (trackFilter && String(b.track || '') !== trackFilter) return false;
    const q = bookQuery.trim();
    if (!q) return true;
    const blob = `${b.title || ''} ${b.subject_name || ''} ${TRACK_FA[b.track] || ''}`;
    return blob.includes(q);
  });

  return (
    <div className="exam-config-wrapper">
      <div className="exam-config-card">
        <p className="exam-config-subtitle">
          {fileOnly
            ? 'فایل یا جزوه را بگذارید تا سؤال‌ها از همان منبع ساخته شود. جمع نمره همیشه ۲۰ است.'
            : 'پایه و کتاب را انتخاب کنید. جزوه اختیاری است و جمع نمره همیشه ۲۰ است.'}
        </p>

        {!fileOnly && (
        <div className="wizard-steps">
          {[1, 2, 3, 4].map((n) => (
            <button
              key={n}
              type="button"
              className={`wizard-step ${step === n ? 'active' : step > n ? 'done' : ''}`}
              onClick={() => {
                if (n <= step) setStep(n);
                else if (n === 2 && config.grade_id) setStep(2);
                else if (n > 2 && config.grade_id) setStep(n);
              }}
            >
              {n === 1 ? 'پایه' : n === 2 ? 'کتاب' : n === 3 ? outline.step : 'تنظیمات'}
            </button>
          ))}
        </div>
        )}

        {error && <div className="exam-config-error">{error}</div>}
        {catalogError && <div className="exam-config-error">{catalogError}</div>}
        {formHint && <div className="exam-config-error">{formHint}</div>}
        {needsSubscription && (
          <div className="exam-config-error">اشتراک فعالی ندارید. برای ساخت آزمون باید یکی از پلن‌ها را تهیه کنید.</div>
        )}

        <form onSubmit={handleSubmit}>
          {!fileOnly && step === 1 && (
            <div className="exam-config-section">
              <h3 className="exam-config-section-title">پایه تحصیلی</h3>
              {loadingCatalog && <p className="field-hint">در حال بارگذاری پایه‌ها...</p>}
              <div className="pick-shell">
                <div className="pick-levels" role="tablist" aria-label="مقطع">
                  {gradeBuckets.map((bucket) => (
                    <button
                      key={bucket.label}
                      type="button"
                      role="tab"
                      aria-selected={activeLevel === bucket.label}
                      className={`pick-level ${activeLevel === bucket.label ? 'active' : ''}`}
                      onClick={() => setLevelKey(bucket.label)}
                    >
                      {bucket.label}
                    </button>
                  ))}
                </div>
                <div className="pick-grades">
                  {activeGrades.map((g) => {
                    const selected = sameId(config.grade_id, g.id);
                    return (
                      <button
                        key={g.id}
                        type="button"
                        className={`pick-grade ${selected ? 'selected' : ''}`}
                        onClick={() => { setLevelKey(activeLevel); selectGrade(g); }}
                      >
                        {gradeChipLabel(g)}
                      </button>
                    );
                  })}
                </div>
                {!!config.grade_id && (
                  <div className="pick-selected">{selectedGrade?.name_fa}</div>
                )}
              </div>
              <div className="wizard-nav">
                <button type="button" className="exam-config-submit-btn" disabled={!config.grade_id} onClick={() => setStep(2)}>ادامه</button>
              </div>
            </div>
          )}

          {!fileOnly && step === 2 && (
            <div className="exam-config-section">
              <h3 className="exam-config-section-title">کتاب درسی {selectedGrade ? `— ${selectedGrade.name_fa}` : ''}</h3>
              {!books.length && !loadingCatalog && (
                <p className="catalog-note">برای این پایه هنوز کتابی در بانک ثبت نشده. می‌توانید ادامه دهید؛ سؤال‌ها بر اساس پایه ساخته می‌شوند تا ادمین کتاب‌ها را وارد کند.</p>
              )}
              <div className="pick-shell">
                {books.length > 6 && (
                  <input
                    type="search"
                    className="exam-config-input pick-search"
                    placeholder="جستجوی کتاب..."
                    value={bookQuery}
                    onChange={(e) => setBookQuery(e.target.value)}
                  />
                )}
                {bookTracks.length > 1 && (
                  <div className="pick-chips pick-tracks">
                    <button type="button" className={`pick-chip ${!trackFilter ? 'selected' : ''}`} onClick={() => setTrackFilter('')}>همه رشته‌ها</button>
                    {bookTracks.map((tr) => (
                      <button key={tr} type="button" className={`pick-chip ${trackFilter === tr ? 'selected' : ''}`} onClick={() => setTrackFilter(tr)}>
                        {TRACK_FA[tr] || tr}
                      </button>
                    ))}
                  </div>
                )}
                {!!books.length && (
                  <div className="pick-scroll">
                    <div className="pick-list">
                      {visibleBooks.map((b) => {
                        const selected = sameId(config.textbook_id, b.id);
                        const kindLabel = outlineCopy(b.outline_kind).one;
                        return (
                          <button
                            key={b.id}
                            type="button"
                            className={`pick-row ${selected ? 'selected' : ''}`}
                            onClick={() => selectBook(b)}
                          >
                            <span className="pick-row-main">
                              <strong>{b.subject_name || b.title}</strong>
                              {b.track ? <em>{TRACK_FA[b.track] || b.track}</em> : null}
                            </span>
                            <span className="pick-row-meta">
                              {b.chapter_count ? `${b.chapter_count} ${kindLabel}` : 'بدون فهرست'}
                            </span>
                          </button>
                        );
                      })}
                      {!visibleBooks.length && !!books.length && (
                        <p className="field-hint">کتابی با این جستجو پیدا نشد.</p>
                      )}
                    </div>
                  </div>
                )}
                {!!config.textbook_id && selectedBook && (
                  <div className="pick-selected">{selectedBook.subject_name || selectedBook.title}</div>
                )}
              </div>
              <div className="wizard-nav">
                <button type="button" className="exam-config-source-btn inactive" onClick={() => setStep(1)}>بازگشت</button>
                <button type="button" className="exam-config-submit-btn" onClick={() => {
                  if (books.length && !config.textbook_id) {
                    setFormHint('لطفاً کتاب را انتخاب کنید.');
                    return;
                  }
                  setFormHint(null);
                  setStep(3);
                }}>ادامه</button>
              </div>
            </div>
          )}

          {!fileOnly && step === 3 && (
            <div className="exam-config-section">
              <h3 className="exam-config-section-title">{outline.plural} {selectedBook ? `— ${selectedBook.title}` : ''}</h3>
              {!chapters.length && (
                <p className="catalog-note">برای این کتاب هنوز فهرست عنوان‌ها را نداریم. سؤال در محدوده همین پایه و عنوان کتاب ساخته می‌شود. جزوه اختیاری است.</p>
              )}
              {!!chapters.length && (
                <div className="chapter-list pick-scroll">
                  <p className="catalog-note">{outline.pick}</p>
                  <div className="topic-row" style={{ marginBottom: 8 }}>
                    <button type="button" className="topic-chip" onClick={() => setConfig((prev) => ({ ...prev, chapter_ids: chapters.map((c: any) => Number(c.id)), topic_ids: [] }))}>انتخاب {outline.all}</button>
                    <button type="button" className="topic-chip" onClick={() => setConfig((prev) => ({ ...prev, chapter_ids: [], topic_ids: [] }))}>پاک کردن انتخاب</button>
                  </div>
                  {chapters.map((ch: any) => {
                    const chapterIds = (config.chapter_ids || []).map(Number);
                    const topicIds = (config.topic_ids || []).map(Number);
                    const full = isFullChapter(ch, chapterIds, topicIds);
                    const picked = chapterTopicIds(ch).filter((t: number) => topicIds.includes(t));
                    const on = full || picked.length > 0;
                    const lessons = ch.topics || [];
                    return (
                      <div key={ch.id} className={`chapter-item ${on ? 'on' : ''}`}>
                        <label className="chapter-full">
                          <input type="checkbox" checked={on} onChange={() => toggleChapter(ch)} />
                          <div>
                            <strong style={{ display: 'block' }}>{unitHeading(ch, outline.one)}</strong>
                            <span className="field-hint" style={{ display: 'block', marginTop: 4 }}>
                              {full ? `کل ${outline.one}` : picked.length ? `${picked.length} ${outline.child} از این ${outline.one}` : 'انتخاب نشده'}
                            </span>
                          </div>
                        </label>
                        {lessons.length > 0 && (
                          <div className="topic-checks">
                            {lessons.map((tp: any) => {
                              const checked = full || topicIds.includes(Number(tp.id));
                              return (
                                <label key={tp.id} className={`topic-check ${checked ? 'on' : ''}`}>
                                  <input type="checkbox" checked={checked} onChange={() => toggleLesson(ch, tp)} />
                                  <span>{tp.title}</span>
                                </label>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    );
                  })}
                  <p className="field-hint" style={{ marginTop: 8 }}>
                    {!(config.chapter_ids || []).length
                      ? `محدوده فعلی: ${outline.all}ی این کتاب`
                      : `محدوده فعلی: ${(config.chapter_ids || []).length} ${outline.one}`}
                  </p>
                </div>
              )}
              <div className="wizard-nav">
                <button type="button" className="exam-config-source-btn inactive" onClick={() => setStep(2)}>بازگشت</button>
                <button type="button" className="exam-config-submit-btn" onClick={() => setStep(4)}>ادامه به تنظیمات</button>
              </div>
            </div>
          )}

          {step === 4 && (
            <>
              <div className="exam-config-section">
                <h3 className="exam-config-section-title"><FileText className="ml-2" size={20}/>{fileOnly ? 'فایل یا جزوه' : 'جزوه (اختیاری)'}</h3>
                <p className="catalog-note">{fileOnly ? 'سؤال‌ها فقط از همین فایل یا متن ساخته می‌شوند.' : `منبع اصلی کتاب و ${outline.plural} انتخاب‌شده است. جزوه فقط برای نکته‌های تکمیلی همان محدوده استفاده می‌شود.`}</p>
                <div className="exam-config-source-buttons">
                  <button type="button" onClick={() => setSourceMethod('text')} className={`exam-config-source-btn ${sourceMethod === 'text' ? 'active' : 'inactive'}`}>متن</button>
                  <button type="button" onClick={() => setSourceMethod('file')} className={`exam-config-source-btn ${sourceMethod === 'file' ? 'active' : 'inactive'}`}>فایل</button>
                </div>
                {sourceMethod === 'text' ? (
                  <textarea
                    className="exam-config-textarea"
                    placeholder={fileOnly ? 'متن جزوه یا درس‌نامه را اینجا بگذارید...' : 'اگر جزوه‌ای دارید اینجا بگذارید... (اختیاری)'}
                    value={config.source_text}
                    onChange={(e) => setConfig((prev) => ({ ...prev, source_text: e.target.value, booklet_text: e.target.value }))}
                    disabled={isExamLimitReached}
                  />
                ) : (
                  <div className="exam-config-upload-area">
                    <label htmlFor="file-upload" style={{ cursor: isProcessingFile ? 'wait' : 'pointer', display: 'block' }}>
                      {isProcessingFile ? <p>در حال پردازش فایل...</p> : (
                        <div>
                          <p><span className="font-semibold">برای انتخاب فایل کلیک کنید</span></p>
                          <p className="text-xs" style={{ color: '#94a3b8', fontSize: '12px', marginTop: '8px' }}>PDF, TXT (حداکثر {maxFileChars.toLocaleString('fa-IR')} کاراکتر متن)</p>
                        </div>
                      )}
                      <input id="file-upload" type="file" className="hidden" onChange={handleFileChange} accept=".txt,.md,.text,.pdf" disabled={isProcessingFile || isExamLimitReached} style={{ display: 'none' }} />
                    </label>
                  </div>
                )}
                {fileName && <p className="text-sm text-gray-600 mt-3 text-center">فایل: {fileName}</p>}
              </div>

              <div className="exam-config-grid">
                <div className="exam-config-field">
                  <label className="exam-config-label"><Settings className="w-5 h-5" />نوع آزمون</label>
                  <select value={config.exam_type} onChange={(e) => setConfig((prev) => ({ ...prev, exam_type: e.target.value as ExamType }))} className="exam-config-select" disabled={isExamLimitReached}>
                    <option>ترکیبی</option>
                    <option>چهارگزینه‌ای</option>
                    <option>جای‌خالی</option>
                    <option>درست/نادرست</option>
                    <option>پاسخ‌کوتاه</option>
                  </select>
                </div>
                <div className="exam-config-field">
                  <label className="exam-config-label"><BarChart3 className="w-5 h-5" />سطح دشواری</label>
                  <select value={config.difficulty} onChange={(e) => setConfig((prev) => ({ ...prev, difficulty: e.target.value as Difficulty }))} className="exam-config-select" disabled={isExamLimitReached}>
                    <option>آسان</option>
                    <option>متوسط</option>
                    <option>سخت</option>
                  </select>
                </div>
                <div className="exam-config-field">
                  <label className="exam-config-label"><Hash className="w-5 h-5" />تعداد سوالات</label>
                  <input type="number" value={config.num_questions} min={1} max={maxQuestions} className="exam-config-input" disabled={isExamLimitReached}
                    onChange={(e) => {
                      const val = parseInt(e.target.value);
                      if (val <= maxQuestions && val > 0) setConfig((prev) => ({ ...prev, num_questions: val }));
                      else if (val > maxQuestions) setFormHint(`حداکثر ${maxQuestions} سؤال در پلن شما مجاز است.`);
                    }} />
                  <span className="field-hint">حداکثر: {maxQuestions} سوال</span>
                </div>
                <div className="exam-config-field">
                  <label className="exam-config-label"><Clock className="w-5 h-5" />زمان آزمون</label>
                  <select value={customTime ? 0 : config.exam_duration} onChange={(e) => {
                    const numValue = parseInt(e.target.value);
                    if (numValue === 0) setCustomTime(true);
                    else { setCustomTime(false); setConfig((prev) => ({ ...prev, exam_duration: numValue })); }
                  }} className="exam-config-select" disabled={isExamLimitReached}>
                    {TIME_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                  </select>
                  {customTime && (
                    <div className="flex items-center gap-2 mt-2">
                      <Edit3 className="w-5 h-5 text-blue-500" />
                      <input type="number" min={1} max={300} value={customTimeValue} className="exam-config-input flex-1"
                        onChange={(e) => {
                          const value = parseInt(e.target.value);
                          if (!isNaN(value) && value > 0) {
                            setCustomTimeValue(value);
                            setConfig((prev) => ({ ...prev, exam_duration: value }));
                          }
                        }} />
                    </div>
                  )}
                </div>
                <div className="exam-config-field">
                  <label className="exam-config-label"><User className="w-5 h-5" />نام شما (اختیاری)</label>
                  <input type="text" value={config.user_name} className="exam-config-input" disabled={isExamLimitReached}
                    onChange={(e) => setConfig((prev) => ({ ...prev, user_name: e.target.value }))} />
                </div>
                {!fileOnly && (
                <div className="exam-config-field">
                  <label className="exam-config-label"><Book className="w-5 h-5" />محدوده انتخاب‌شده</label>
                  <p className="field-hint" style={{ marginTop: 8 }}>
                    {selectedGrade?.name_fa || 'بدون پایه'}
                    {selectedBook ? ` · ${selectedBook.title}` : ''}
                    {(config.chapter_ids || []).length
                      ? ` · ${(config.chapter_ids || []).length} ${outline.one}`
                      : ` · ${outline.all}`}
                  </p>
                </div>
                )}
              </div>

              <div className="wizard-nav">
                {!fileOnly ? <button type="button" className="exam-config-source-btn inactive" onClick={() => setStep(3)}>بازگشت</button> : null}
                <button type="submit" disabled={isProcessingFile || isExamLimitReached} className={`exam-config-submit-btn ${isExamLimitReached ? 'disabled' : ''}`}>
                  {needsSubscription ? 'نیاز به اشتراک فعال' : isExamLimitReached ? 'سقف آزمون ماهانه کامل شده' : isProcessingFile ? 'در حال پردازش...' : 'شروع ساخت آزمون'}
                </button>
              </div>
            </>
          )}
        </form>
      </div>
    </div>
  );
};

export default ConfigurationForm;
