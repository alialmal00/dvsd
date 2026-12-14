import React, { useEffect, useMemo, useState } from 'react';
import type { ClassExamAdvanced, RevealMode, RevealPolicy } from '../../utils/classExamSettings';
import {
  jalaliDateTimeToIso, isoToJalaliDateTime, jalaliMonths, tehranNowParts,
  pad2, jalaliMonthDays, formatPartsFa, formatTehranFa, jalaliAddDays,
} from '../../utils/jalali';

export type ClassMemberOpt = { user_id: number; name: string };

interface Props {
  attemptsCap?: number;
  value: ClassExamAdvanced;
  onChange: (next: ClassExamAdvanced) => void;
  members?: ClassMemberOpt[];
  attemptsUsed?: Record<string, number>;
  published?: boolean;
}

const years = () => {
  const y = tehranNowParts().jy;
  return Array.from({ length: 8 }, (_, i) => y - 1 + i);
};

type Draft = { jy: number; jm: number; jd: number; hour: number; minute: number };

const emptyDraft = (): Draft => ({ jy: 0, jm: 0, jd: 0, hour: 8, minute: 0 });

const JalaliDateTime: React.FC<{
  label: string;
  iso: string;
  onChange: (iso: string) => void;
}> = ({ label, iso, onChange }) => {
  const fromIso = (value: string): Draft => {
    const p = isoToJalaliDateTime(value);
    return { ...p, minute: Math.min(55, Math.round((p.minute || 0) / 5) * 5) };
  };

  const [draft, setDraft] = useState<Draft>(() => (iso ? fromIso(iso) : emptyDraft()));

  useEffect(() => {
    if (!iso) return;
    setDraft((d) => {
      if (d.jy && d.jm && d.jd && jalaliDateTimeToIso(d.jy, d.jm, d.jd, d.hour, d.minute) === iso) return d;
      return fromIso(iso);
    });
  }, [iso]);

  const days = draft.jy && draft.jm ? jalaliMonthDays(draft.jy, draft.jm) : 31;
  const complete = !!(draft.jy && draft.jm && draft.jd);
  const preview = complete ? formatPartsFa(draft) : '';

  const apply = (patch: Partial<Draft>) => {
    const n: Draft = { ...draft, ...patch };
    if (n.jm && n.jd) {
      const max = n.jy ? jalaliMonthDays(n.jy, n.jm) : 31;
      if (n.jd > max) n.jd = max;
    }
    setDraft(n);
    if (n.jy && n.jm && n.jd) onChange(jalaliDateTimeToIso(n.jy, n.jm, n.jd, n.hour || 0, n.minute || 0));
  };

  const fillNow = (addDays = 0) => {
    const n = tehranNowParts();
    const date = addDays ? jalaliAddDays(n.jy, n.jm, n.jd, addDays) : n;
    const gMin = Math.min(55, Math.floor(n.minute / 5) * 5);
    apply({ jy: date.jy, jm: date.jm, jd: date.jd, hour: addDays ? 8 : n.hour, minute: addDays ? 0 : gMin });
  };

  return (
    <div className="eas-dt">
      <div className="eas-dt-lab">
        <span>{label}</span>
        <div className="eas-dt-quick">
          <button type="button" onClick={() => fillNow(0)}>الان</button>
          <button type="button" onClick={() => fillNow(1)}>فردا ۸ صبح</button>
        </div>
      </div>
      <div className="eas-dt-row">
        <select value={draft.jy || ''} onChange={(e) => apply({ jy: Number(e.target.value) || 0 })}>
          <option value="">سال</option>
          {years().map((y) => <option key={y} value={y}>{y}</option>)}
        </select>
        <select value={draft.jm || ''} onChange={(e) => apply({ jm: Number(e.target.value) || 0 })}>
          <option value="">ماه</option>
          {jalaliMonths.map((m, i) => <option key={m} value={i + 1}>{m}</option>)}
        </select>
        <select value={draft.jd || ''} onChange={(e) => apply({ jd: Number(e.target.value) || 0 })}>
          <option value="">روز</option>
          {Array.from({ length: days }, (_, i) => i + 1).map((d) => <option key={d} value={d}>{d}</option>)}
        </select>
        <select value={draft.hour} onChange={(e) => apply({ hour: Number(e.target.value) })} aria-label="ساعت">
          {Array.from({ length: 24 }, (_, i) => i).map((h) => <option key={h} value={h}>{pad2(h)}</option>)}
        </select>
        <select value={Math.min(55, Math.round((draft.minute || 0) / 5) * 5)} onChange={(e) => apply({ minute: Number(e.target.value) })} aria-label="دقیقه">
          {Array.from({ length: 12 }, (_, i) => i * 5).map((m) => <option key={m} value={m}>{pad2(m)}</option>)}
        </select>
        {iso ? <button type="button" className="eas-clear" onClick={() => { setDraft(emptyDraft()); onChange(''); }}>پاک</button> : null}
      </div>
      <div className={`eas-preview ${complete ? 'ok' : 'wait'}`}>
        {complete
          ? <>ثبت شد: <b>{preview}</b> به وقت ایران</>
          : 'سال، ماه و روز را کامل کنید تا تاریخ ذخیره شود'}
      </div>
    </div>
  );
};

const RevealRow: React.FC<{
  label: string;
  hint: string;
  value: RevealPolicy;
  onChange: (next: RevealPolicy) => void;
}> = ({ label, hint, value, onChange }) => {
  const mode = value.mode || 'immediate';
  const amount = mode === 'delay'
    ? ((value.delay_minutes || 0) >= 60 && (value.delay_minutes || 0) % 60 === 0
      ? (value.delay_minutes || 0) / 60
      : (value.delay_minutes || 0))
    : 30;
  const unit = mode === 'delay' && (value.delay_minutes || 0) >= 60 && (value.delay_minutes || 0) % 60 === 0 ? 'hour' : 'minute';
  return (
    <div className="eas-reveal">
      <strong>{label}</strong>
      <small>{hint}</small>
      <div className="eas-modes">
        {([
          ['immediate', 'فوری'],
          ['delay', 'بعد از مدت'],
          ['at', 'در تاریخ مشخص'],
          ['manual', 'فقط بعد از انتشار معلم'],
        ] as [RevealMode, string][]).map(([id, text]) => (
          <label key={id} className={mode === id ? 'on' : ''}>
            <input type="radio" checked={mode === id} onChange={() => onChange({ ...value, mode: id })} />
            {text}
          </label>
        ))}
      </div>
      {mode === 'delay' && (
        <div className="eas-delay">
          <input
            type="number"
            min={1}
            max={10000}
            value={amount || ''}
            onChange={(e) => {
              const n = Math.max(1, Number(e.target.value) || 1);
              onChange({ mode: 'delay', delay_minutes: unit === 'hour' ? n * 60 : n });
            }}
          />
          <select
            value={unit}
            onChange={(e) => {
              const u = e.target.value;
              const n = amount || 1;
              onChange({ mode: 'delay', delay_minutes: u === 'hour' ? n * 60 : n });
            }}
          >
            <option value="minute">دقیقه</option>
            <option value="hour">ساعت</option>
          </select>
          <span>بعد از ثبت پاسخ</span>
        </div>
      )}
      {mode === 'at' && (
        <JalaliDateTime label="از این تاریخ به بعد" iso={value.at || ''} onChange={(at) => onChange({ mode: 'at', at })} />
      )}
    </div>
  );
};

const NEGATIVE_MARK_MAX = 10;

const normalizeDecimalDraft = (raw: string) => raw
  .replace(/[۰-۹]/g, (d) => String('۰۱۲۳۴۵۶۷۸۹'.indexOf(d)))
  .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
  .replace(/[٫,]/g, '.');

// Keeps the typed text while the teacher types (e.g. "0." or "0.5") and commits a clamped number on blur/Enter.
const NegativeMarkInput: React.FC<{ value: number; onCommit: (next: number) => void }> = ({ value, onCommit }) => {
  const [draft, setDraft] = useState<string>(String(value));
  useEffect(() => { setDraft(String(value)); }, [value]);

  const commit = () => {
    const parsed = draft === '' || draft === '.' ? 0 : Number(draft);
    const next = Math.round(Math.max(0, Math.min(NEGATIVE_MARK_MAX, Number.isFinite(parsed) ? parsed : 0)) * 100) / 100;
    setDraft(String(next));
    onCommit(next);
  };

  return (
    <input
      type="text"
      inputMode="decimal"
      dir="ltr"
      value={draft}
      placeholder="0"
      onChange={(e) => {
        const next = normalizeDecimalDraft(e.target.value);
        if (next === '' || /^\d{0,2}(\.\d{0,2})?$/.test(next)) setDraft(next);
      }}
      onBlur={commit}
      onKeyDown={(e) => { if (e.key === 'Enter') commit(); }}
    />
  );
};

const ExamAdvancedSettings: React.FC<Props> = ({ value, onChange, members = [], attemptsUsed = {}, published, attemptsCap = 20 }) => {
  const set = (patch: Partial<ClassExamAdvanced>) => onChange({ ...value, ...patch });
  const grants = value.retake_grants || {};
  const [q, setQ] = useState('');
  const filtered = useMemo(() => {
    const s = q.trim();
    if (!s) return members;
    return members.filter((m) => (m.name || '').includes(s));
  }, [members, q]);

  const setGrant = (userId: number, extra: number) => {
    const next = { ...grants };
    const key = String(userId);
    if (extra <= 0) delete next[key];
    else next[key] = Math.min(30, Math.floor(extra));
    set({ retake_grants: next });
  };

  return (
    <section className="eas">
      <header>
        <h3>تنظیمات پیشرفته آزمون</h3>
        <p>
          همه اختیاری‌اند. تاریخ‌ها شمسی و به وقت ایران‌اند.
          {published ? ' این آزمون منتشر شده؛ با ذخیره، تنظیم جدید از همین لحظه برای شروع‌های بعدی اعمال می‌شود. تلاش‌های قبلی پاک نمی‌شوند.' : ''}
        </p>
      </header>

      <div className="eas-sec">
        <h4>بازه برگزاری</h4>
        <p className="eas-hint">اگر خالی بماند آزمون محدودیت تقویم ندارد.</p>
        <div className="eas-window">
          <JalaliDateTime label="شروع آزمون" iso={value.window_start} onChange={(window_start) => set({ window_start })} />
          <JalaliDateTime label="پایان آزمون" iso={value.window_end} onChange={(window_end) => set({ window_end })} />
        </div>
        {(value.window_start || value.window_end) ? (
          <div className="eas-range-sum">
            {value.window_start ? <span>از {formatTehranFa(value.window_start)}</span> : <span>بدون شروع</span>}
            <i />
            {value.window_end ? <span>تا {formatTehranFa(value.window_end)}</span> : <span>بدون پایان</span>}
          </div>
        ) : null}
      </div>

      <div className="eas-sec">
        <h4>رفتار آزمون</h4>
        <div className="eas-grid">
          <label className={`eas-check ${value.shuffle_questions ? 'on' : ''}`}>
            <input type="checkbox" checked={value.shuffle_questions} onChange={(e) => set({ shuffle_questions: e.target.checked })} />
            <span>ترتیب سؤال‌ها برای هر دانش‌آموز فرق کند</span>
          </label>
          <label className={`eas-check ${value.shuffle_options ? 'on' : ''}`}>
            <input type="checkbox" checked={value.shuffle_options} onChange={(e) => set({ shuffle_options: e.target.checked })} />
            <span>ترتیب گزینه‌ها برای هر دانش‌آموز فرق کند</span>
          </label>
          <label className={`eas-check ${value.no_back ? 'on' : ''}`}>
            <input type="checkbox" checked={value.no_back} onChange={(e) => set({ no_back: e.target.checked })} />
            <span>برگشت به سؤال قبلی غیرفعال باشد</span>
          </label>
          <label className={`eas-check ${value.prevent_copy ? 'on' : ''}`}>
            <input type="checkbox" checked={value.prevent_copy} onChange={(e) => set({ prevent_copy: e.target.checked })} />
            <span>کپی متن سؤال سخت‌تر شود</span>
          </label>
        </div>
      </div>

      <div className="eas-sec">
        <h4>تلاش‌ها و شرکت دوباره</h4>
        <div className="eas-row">
          <label>
            سقف تلاش برای همه دانش‌آموزان
            <input type="number" min={1} max={attemptsCap} value={value.max_attempts} onChange={(e) => set({ max_attempts: Math.max(1, Math.min(attemptsCap, Number(e.target.value) || 1)) })} />
          </label>
          <label>
            نمره منفی برای هر پاسخ نادرست چهارگزینه‌ای (۰ = خاموش)
            <NegativeMarkInput value={value.negative_mark} onCommit={(next) => set({ negative_mark: next })} />
            <small className="eas-hint">مقدار بر حسب نمره است؛ مثلاً ۰٫۲۵ یا ۲. حداکثر {NEGATIVE_MARK_MAX} نمره.</small>
          </label>
        </div>
        <p className="eas-hint">برای افراد خاص، تعداد «تلاش اضافه» را بگذارید. هر شرکت جدا ذخیره می‌شود و در نتایج معلم و دانش‌آموز می‌ماند.</p>
        {members.length ? (
          <div className="eas-people">
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="جستجوی نام دانش‌آموز..." />
            <ul>
              {filtered.map((m) => {
                const extra = Number(grants[String(m.user_id)] || 0);
                const used = Number(attemptsUsed[String(m.user_id)] || 0);
                const allowed = value.max_attempts + extra;
                const on = extra > 0;
                return (
                  <li key={m.user_id} className={on ? 'on' : ''}>
                    <label>
                      <input
                        type="checkbox"
                        checked={on}
                        onChange={(e) => setGrant(m.user_id, e.target.checked ? 1 : 0)}
                      />
                      <b>{m.name}</b>
                    </label>
                    <span className="eas-used">{used ? `${used} بار شرکت کرده` : 'هنوز شرکت نکرده'}</span>
                    <label className="eas-extra">
                      تلاش اضافه
                      <input
                        type="number"
                        min={0}
                        max={30}
                        disabled={!on}
                        value={on ? extra : 0}
                        onChange={(e) => setGrant(m.user_id, Number(e.target.value) || 0)}
                      />
                    </label>
                    <em>مجاز: {allowed} بار</em>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : (
          <p className="eas-hint">عضو کلاس پیدا نشد. بعد از اضافه شدن دانش‌آموز می‌توانید همین‌جا مجوز بدهید.</p>
        )}
      </div>

      <div className="eas-sec">
        <h4>نمایش نمره و پاسخ‌نامه</h4>
        <RevealRow label="نمایش نمره" hint="دانش‌آموز چه زمانی درصد را ببیند" value={value.score_reveal} onChange={(score_reveal) => set({ score_reveal })} />
        <RevealRow label="نمایش پاسخ‌نامه" hint="کلید سؤال‌ها جدا از نمره است" value={value.key_reveal} onChange={(key_reveal) => set({ key_reveal })} />
        <RevealRow label="نمایش راه‌حل" hint="توضیح معلم" value={value.solution_reveal} onChange={(solution_reveal) => set({ solution_reveal })} />
      </div>

      <p className="eas-note">
        اگر «فقط بعد از انتشار معلم» را بگذارید، تا دکمهٔ انتشار نتایج را نزنید دانش‌آموز آن بخش را نمی‌بیند.
        نمرهٔ جای‌خالی و کوتاه تا بررسی شما نهایی نیست.
      </p>

      <style>{`
        .eas{border:1px solid #dbeafe;background:#f8fbff;border-radius:18px;padding:16px;display:flex;flex-direction:column;gap:14px}
        .eas header h3{margin:0;color:#1e3a8a;font-size:1.05rem}
        .eas header p,.eas-hint,.eas-note{margin:6px 0 0;color:#64748b;font-size:.8rem;line-height:1.7}
        .eas-sec{background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:12px 14px;display:flex;flex-direction:column;gap:10px}
        .eas-sec h4{margin:0;color:#1e3a8a;font-size:.9rem}
        .eas-grid{display:grid;grid-template-columns:1fr 1fr;gap:8px}
        .eas-check{display:flex;gap:8px;align-items:flex-start;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:10px;font-size:.84rem;font-weight:700;color:#334155;cursor:pointer}
        .eas-check.on{background:#eff6ff;border-color:#93c5fd;color:#1e3a8a}
        .eas-row{display:grid;grid-template-columns:1fr 1fr;gap:10px}
        .eas-row label{display:flex;flex-direction:column;gap:6px;font-size:.8rem;font-weight:800;color:#334155}
        .eas-row input,.eas-delay input,.eas-dt-row select,.eas-people input,.eas-extra input{border:1px solid #e2e8f0;border-radius:10px;padding:8px;font-family:inherit}
        .eas-window{display:flex;flex-direction:column;gap:12px}
        .eas-dt-lab{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:.8rem;font-weight:800;color:#334155}
        .eas-dt-quick{display:flex;gap:6px}
        .eas-dt-quick button{border:1px solid #dbeafe;background:#eff6ff;color:#1e40af;border-radius:999px;padding:4px 10px;font-family:inherit;font-size:.72rem;font-weight:800;cursor:pointer}
        .eas-dt-row{display:flex;flex-wrap:wrap;gap:6px}
        .eas-dt-row select{min-width:72px}
        .eas-clear{border:0;background:#fee2e2;color:#b91c1c;border-radius:8px;padding:6px 10px;font-family:inherit;font-weight:800;cursor:pointer}
        .eas-preview{border-radius:10px;padding:8px 10px;font-size:.8rem}
        .eas-preview.wait{background:#fff7ed;color:#9a3412}
        .eas-preview.ok{background:#ecfdf5;color:#047857}
        .eas-range-sum{display:flex;gap:10px;align-items:center;flex-wrap:wrap;background:#eff6ff;color:#1e3a8a;border-radius:12px;padding:8px 12px;font-size:.8rem;font-weight:700}
        .eas-range-sum i{width:18px;height:2px;background:#93c5fd}
        .eas-reveal{border:1px dashed #e2e8f0;border-radius:12px;padding:10px}
        .eas-reveal small{display:block;color:#64748b;margin:4px 0 8px}
        .eas-modes{display:flex;flex-wrap:wrap;gap:6px}
        .eas-modes label{display:flex;gap:4px;align-items:center;border:1px solid #e2e8f0;border-radius:999px;padding:5px 10px;font-size:.75rem;font-weight:700;cursor:pointer}
        .eas-modes label.on{background:#1e40af;color:#fff;border-color:#1e40af}
        .eas-delay{display:flex;align-items:center;gap:8px;margin-top:8px;font-size:.8rem}
        .eas-delay input{width:88px}
        .eas-people input{width:100%;box-sizing:border-box;margin-bottom:8px}
        .eas-people ul{list-style:none;margin:0;padding:0;max-height:240px;overflow:auto}
        .eas-people li{display:grid;grid-template-columns:1.4fr .9fr .9fr auto;gap:8px;align-items:center;padding:8px;border-bottom:1px solid #f1f5f9;font-size:.8rem}
        .eas-people li.on{background:#f0fdf4}
        .eas-people li label{display:flex;gap:8px;align-items:center;font-weight:800;color:#1e3a8a}
        .eas-used,.eas-people em{color:#64748b;font-style:normal;font-size:.75rem}
        .eas-extra{display:flex;align-items:center;gap:6px;font-size:.72rem;font-weight:800;color:#334155}
        .eas-extra input{width:64px;padding:4px 6px}
        @media (max-width:800px){.eas-grid,.eas-row,.eas-people li{grid-template-columns:1fr}}
      `}</style>
    </section>
  );
};

export default ExamAdvancedSettings;
