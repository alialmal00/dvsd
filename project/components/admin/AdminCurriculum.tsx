import React, { useEffect, useState } from 'react';
import api from '../../services/api';

const AdminCurriculum: React.FC = () => {
  const [tree, setTree] = useState<any>(null);
  const [gradeId, setGradeId] = useState<number | ''>('');
  const [selectedBook, setSelectedBook] = useState<any>(null);
  const [chapterTitle, setChapterTitle] = useState('');
  const [chapterNumber, setChapterNumber] = useState(1);
  const [chapterObjectives, setChapterObjectives] = useState('');
  const [chapterContent, setChapterContent] = useState('');
  const [importText, setImportText] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [newBook, setNewBook] = useState({ title: '', grade_id: '', subject_id: '' });

  const load = async () => {
    const res = await api.get('/admin/curriculum/tree');
    setTree(res.data?.data || null);
  };

  useEffect(() => { load().catch(() => setMsg('بارگذاری بانک درسی ناموفق بود')); }, []);

  const books = (tree?.books || []).filter((b: any) => !gradeId || b.grade_id === gradeId);

  const openBook = async (id: number) => {
    const res = await api.get(`/curriculum/books/${id}`);
    setSelectedBook(res.data?.data || null);
  };

  const addChapter = async () => {
    if (!selectedBook || !chapterTitle.trim()) return;
    await api.post(`/admin/curriculum/books/${selectedBook.id}/chapters`, {
      title: chapterTitle,
      chapter_number: chapterNumber,
      objectives: chapterObjectives,
      content_text: chapterContent,
    });
    setChapterTitle(''); setChapterObjectives(''); setChapterContent('');
    await openBook(selectedBook.id);
    setMsg('فصل ذخیره شد');
    load();
  };

  const removeChapter = async (id: number) => {
    await api.delete(`/admin/curriculum/chapters/${id}`);
    if (selectedBook) await openBook(selectedBook.id);
    load();
  };

  const createBook = async () => {
    if (!newBook.title || !newBook.grade_id || !newBook.subject_id) return;
    await api.post('/admin/curriculum/books', {
      title: newBook.title,
      grade_id: Number(newBook.grade_id),
      subject_id: Number(newBook.subject_id),
    });
    setNewBook({ title: '', grade_id: '', subject_id: '' });
    setMsg('کتاب ثبت شد');
    load();
  };

  const doImport = async () => {
    const parsed = JSON.parse(importText);
    const res = await api.post('/admin/curriculum/import', parsed);
    setMsg(`وارد شد: ${res.data?.data?.imported || 0} کتاب`);
    load();
  };

  if (!tree) return <div className="panel"><p>در حال بارگذاری بانک درسی...</p></div>;

  return (
    <div className="panel wide">
      <h3>بانک کتاب‌های درسی</h3>
      <p style={{ color: '#92400e', background: '#fffbeb', padding: 10, borderRadius: 10 }}>
        {tree.notice} آمار: {tree.stats?.books} کتاب، {tree.stats?.chapters} فصل، {tree.stats?.ready_books} کتاب با محتوای آماده.
      </p>

      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', margin: '12px 0' }}>
        <select value={gradeId} onChange={(e) => setGradeId(e.target.value ? Number(e.target.value) : '')}>
          <option value="">همه پایه‌ها</option>
          {(tree.grades || []).map((g: any) => <option key={g.id} value={g.id}>{g.name_fa}</option>)}
        </select>
      </div>

      <h4>کتاب جدید</h4>
      <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
        <select value={newBook.grade_id} onChange={(e) => setNewBook({ ...newBook, grade_id: e.target.value })}>
          <option value="">پایه</option>
          {(tree.grades || []).map((g: any) => <option key={g.id} value={g.id}>{g.name_fa}</option>)}
        </select>
        <select value={newBook.subject_id} onChange={(e) => setNewBook({ ...newBook, subject_id: e.target.value })}>
          <option value="">درس</option>
          {(tree.subjects || []).map((s: any) => <option key={s.id} value={s.id}>{s.name_fa}</option>)}
        </select>
        <input placeholder="عنوان کتاب" value={newBook.title} onChange={(e) => setNewBook({ ...newBook, title: e.target.value })} />
        <button onClick={createBook}>ثبت کتاب</button>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16, marginTop: 16 }}>
        <div>
          <h4>کتاب‌ها</h4>
          {books.map((b: any) => (
            <button key={b.id} onClick={() => openBook(b.id)} style={{ display: 'block', width: '100%', textAlign: 'right', marginBottom: 6 }}>
              {b.title} — {b.grade_name} ({b.chapter_count} فصل)
            </button>
          ))}
        </div>
        <div>
          {selectedBook ? (
            <>
              <h4>{selectedBook.title}</h4>
              <p>وضعیت محتوا: {selectedBook.content_status}</p>
              {(selectedBook.chapters || []).map((ch: any) => (
                <div key={ch.id} style={{ border: '1px solid #e2e8f0', borderRadius: 8, padding: 8, marginBottom: 8 }}>
                  <strong>فصل {ch.chapter_number}: {ch.title}</strong>
                  <button onClick={() => removeChapter(ch.id)} style={{ marginRight: 8 }}>حذف</button>
                </div>
              ))}
              <h5>افزودن فصل معتبر</h5>
              <input type="number" value={chapterNumber} onChange={(e) => setChapterNumber(Number(e.target.value))} />
              <input placeholder="عنوان فصل" value={chapterTitle} onChange={(e) => setChapterTitle(e.target.value)} />
              <textarea placeholder="اهداف آموزشی" value={chapterObjectives} onChange={(e) => setChapterObjectives(e.target.value)} />
              <textarea placeholder="متن رسمی فصل (اختیاری)" value={chapterContent} onChange={(e) => setChapterContent(e.target.value)} />
              <button onClick={addChapter}>ذخیره فصل</button>
            </>
          ) : <p>یک کتاب را انتخاب کنید.</p>}
        </div>
      </div>

      <h4 style={{ marginTop: 24 }}>ورود گروهی JSON</h4>
      <p>قالب: {`{"books":[{"grade_number":7,"subject_slug":"math","title":"...","chapters":[{"chapter_number":1,"title":"...","topics":[{"title":"..."}]}]}]}`}</p>
      <textarea value={importText} onChange={(e) => setImportText(e.target.value)} rows={6} style={{ width: '100%' }} />
      <button onClick={() => doImport().catch(() => setMsg('JSON نامعتبر است'))}>ورود</button>
      {msg && <p>{msg}</p>}
    </div>
  );
};

export default AdminCurriculum;
