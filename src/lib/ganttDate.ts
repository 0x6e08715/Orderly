// 甘特图用的纯日期工具：统一把 YYYY-MM-DD 映射为「UTC 日序号」，避免时区与夏令时问题。

export const DAY_MS = 86_400_000;

/** 'YYYY-MM-DD' → 日序号（1970-01-01 为 0）；非法日期返回 null */
export function toDay(ymd: string): number | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec((ymd || '').trim());
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const t = Date.UTC(y, mo - 1, d);
  const dt = new Date(t);
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== mo - 1 || dt.getUTCDate() !== d) return null;
  return Math.round(t / DAY_MS);
}

export function fromDay(day: number): string {
  return new Date(day * DAY_MS).toISOString().slice(0, 10);
}

/** 本地时区的今天（不是 UTC 今天） */
export function todayDay(): number {
  const n = new Date();
  return Math.round(Date.UTC(n.getFullYear(), n.getMonth(), n.getDate()) / DAY_MS);
}

export function todayStr(): string {
  return fromDay(todayDay());
}

export function addDaysYmd(ymd: string, n: number): string {
  const d = toDay(ymd);
  return d === null ? ymd : fromDay(d + n);
}

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function weekdayOf(day: number): number {
  return new Date(day * DAY_MS).getUTCDay();
}

export function weekdayLabel(day: number): string {
  return WEEKDAYS[weekdayOf(day)];
}

export function isWeekend(day: number): boolean {
  const w = weekdayOf(day);
  return w === 0 || w === 6;
}

export function firstOfMonth(day: number): number {
  const d = new Date(day * DAY_MS);
  return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1) / DAY_MS);
}

export function lastOfMonth(day: number): number {
  const d = new Date(day * DAY_MS);
  return Math.round(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0) / DAY_MS);
}

export interface MonthSeg {
  key: string;
  label: string;
  startDay: number;
  days: number;
}

/** 把 [startDay, endDay] 切成按自然月对齐的段（用于表头月份） */
export function monthsBetween(startDay: number, endDay: number): MonthSeg[] {
  const out: MonthSeg[] = [];
  const a = new Date(startDay * DAY_MS);
  let y = a.getUTCFullYear();
  let m = a.getUTCMonth();
  for (let guard = 0; guard < 600; guard++) {
    const ms = Math.round(Date.UTC(y, m, 1) / DAY_MS);
    const nextDate = new Date(Date.UTC(y, m + 1, 1));
    const ne = Math.round(nextDate.getTime() / DAY_MS);
    const s = Math.max(ms, startDay);
    const e = Math.min(ne, endDay + 1);
    if (e > s) out.push({ key: `${y}-${m}`, label: `${y}年${m + 1}月`, startDay: s, days: e - s });
    if (ne > endDay) break;
    y = nextDate.getUTCFullYear();
    m = nextDate.getUTCMonth();
  }
  return out;
}

function md(day: number): string {
  const d = new Date(day * DAY_MS);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}`;
}

/** 表头第二行刻度：按日/周/月密度给出稀疏刻度 */
export function ticksBetween(startDay: number, endDay: number, density: 'day' | 'week' | 'month'): { day: number; label: string; weekend: boolean }[] {
  const out: { day: number; label: string; weekend: boolean }[] = [];
  for (let d = startDay; d <= endDay; d++) {
    const wd = weekdayOf(d);
    if (density === 'day') {
      const dt = new Date(d * DAY_MS);
      out.push({ day: d, label: String(dt.getUTCDate()), weekend: wd === 0 || wd === 6 });
    } else if (density === 'week') {
      if (d === startDay || wd === 1) out.push({ day: d, label: md(d), weekend: false });
    } else {
      const dt = new Date(d * DAY_MS);
      if (d === startDay || dt.getUTCDate() === 1) out.push({ day: d, label: `${dt.getUTCMonth() + 1}月`, weekend: false });
    }
  }
  return out;
}

/** 'YYYY-MM-DD' → 'M/D' */
export function shortMd(ymd: string): string {
  const d = toDay(ymd);
  return d === null ? ymd : md(d);
}

/** 起止日期紧凑显示：同年 '1/8 – 1/20'，跨年 '2026/12/25 – 2027/1/8' */
export function fmtRange(start: string, end: string): string {
  const s = toDay(start);
  const e = toDay(end);
  if (s === null || e === null) return `${start} – ${end}`;
  const sd = new Date(s * DAY_MS);
  const ed = new Date(e * DAY_MS);
  const sameYear = sd.getUTCFullYear() === ed.getUTCFullYear();
  if (s === e) {
    return sameYear ? md(s) : `${sd.getUTCFullYear()}/${md(s)}`;
  }
  if (sameYear) return `${md(s)} – ${md(e)}`;
  return `${sd.getUTCFullYear()}/${md(s)} – ${ed.getUTCFullYear()}/${md(e)}`;
}

/** 含首尾的天数（start 与 end 同日 = 1 天） */
export function spanDays(start: string, end: string): number {
  const s = toDay(start);
  const e = toDay(end);
  if (s === null || e === null) return 1;
  return Math.max(1, e - s + 1);
}
