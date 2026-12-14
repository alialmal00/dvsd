const div = (a: number, b: number) => Math.floor(a / b);
const TEHRAN_OFFSET_MS = 3.5 * 3600 * 1000;

export function gregorianToJalali(gy: number, gm: number, gd: number) {
  const gdm = [0, 31, 59, 90, 120, 151, 181, 212, 243, 273, 304, 334];
  let jy = gy <= 1600 ? 0 : 979;
  gy -= gy <= 1600 ? 621 : 1600;
  const gy2 = gm > 2 ? gy + 1 : gy;
  let days = 365 * gy + div(gy2 + 3, 4) - div(gy2 + 99, 100) + div(gy2 + 399, 400) - 80 + gd + gdm[gm - 1];
  jy += 33 * div(days, 12053);
  days %= 12053;
  jy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    jy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  const jm = days < 186 ? 1 + div(days, 31) : 7 + div(days - 186, 30);
  const jd = 1 + (days < 186 ? days % 31 : (days - 186) % 30);
  return { jy, jm, jd };
}

export function jalaliToGregorian(jy: number, jm: number, jd: number) {
  jy -= jy > 979 ? 979 : 0;
  let days = 365 * jy + div(jy, 33) * 8 + div((jy % 33) + 3, 4) + 78 + jd + (jm < 7 ? (jm - 1) * 31 : (jm - 7) * 30 + 186);
  let gy = 1600 + 400 * div(days, 146097);
  days %= 146097;
  if (days > 36524) {
    gy += 100 * div(--days, 36524);
    days %= 36524;
    if (days >= 365) days++;
  }
  gy += 4 * div(days, 1461);
  days %= 1461;
  if (days > 365) {
    gy += div(days - 1, 365);
    days = (days - 1) % 365;
  }
  let gd = days + 1;
  const sal_a = [0, 31, ((gy % 4 === 0 && gy % 100 !== 0) || gy % 400 === 0) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  let gm = 1;
  for (; gm <= 12 && gd > sal_a[gm]; gm++) gd -= sal_a[gm];
  return { gy, gm, gd };
}

const pad2 = (n: number) => String(n).padStart(2, '0');

export const jalaliMonths = ['فروردین', 'اردیبهشت', 'خرداد', 'تیر', 'مرداد', 'شهریور', 'مهر', 'آبان', 'آذر', 'دی', 'بهمن', 'اسفند'];

export function tehranNowParts() {
  const t = new Date(Date.now() + TEHRAN_OFFSET_MS);
  const j = gregorianToJalali(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  return { ...j, hour: t.getUTCHours(), minute: t.getUTCMinutes() };
}

export function jalaliDateTimeToIso(jy: number, jm: number, jd: number, hour: number, minute: number) {
  if (!jy || !jm || !jd) return '';
  const g = jalaliToGregorian(jy, jm, jd);
  const utcMs = Date.UTC(g.gy, g.gm - 1, g.gd, hour || 0, minute || 0) - TEHRAN_OFFSET_MS;
  return new Date(utcMs).toISOString();
}

export function isoToJalaliDateTime(iso?: string | null) {
  if (!iso) return { jy: 0, jm: 0, jd: 0, hour: 0, minute: 0 };
  const t = new Date(new Date(iso).getTime() + TEHRAN_OFFSET_MS);
  if (Number.isNaN(t.getTime())) return { jy: 0, jm: 0, jd: 0, hour: 0, minute: 0 };
  const j = gregorianToJalali(t.getUTCFullYear(), t.getUTCMonth() + 1, t.getUTCDate());
  return { ...j, hour: t.getUTCHours(), minute: t.getUTCMinutes() };
}

export function jalaliMonthDays(jy: number, jm: number) {
  if (jm <= 6) return 31;
  if (jm <= 11) return 30;
  const leaps = [1, 5, 9, 13, 17, 22, 26, 30];
  return leaps.includes(jy % 33) ? 30 : 29;
}

export function jalaliAddDays(jy: number, jm: number, jd: number, days: number) {
  const g = jalaliToGregorian(jy, jm, jd);
  const utc = Date.UTC(g.gy, g.gm - 1, g.gd) + days * 86400000;
  const d = new Date(utc);
  return gregorianToJalali(d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate());
}

export function formatPartsFa(p: { jy: number; jm: number; jd: number; hour: number; minute: number }) {
  if (!p.jy || !p.jm || !p.jd) return '';
  const month = jalaliMonths[p.jm - 1] || '';
  return `${p.jd} ${month} ${p.jy}، ساعت ${pad2(p.hour)}:${pad2(p.minute)}`;
}

export function formatTehranFa(iso?: string | null) {
  if (!iso) return '';
  const p = isoToJalaliDateTime(iso);
  if (!p.jy) return '';
  return `${formatPartsFa(p)} به وقت ایران`;
}

export { pad2 };
