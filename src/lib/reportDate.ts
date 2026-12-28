/** 日报 / 周报的日期工具（全部按本地时区、周一为一周的开始） */

const pad2 = (n: number) => String(n).padStart(2, '0');
const WEEKDAYS = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

export function ymdOf(d: Date): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function todayYmd(): string {
  return ymdOf(new Date());
}

/** 解析 YYYY-MM-DD 为本地日期（避免 new Date('YYYY-MM-DD') 被当成 UTC） */
export function parseYmd(s: string): Date {
  const [y, m, d] = s.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysYmd(dateStr: string, days: number): string {
  const d = parseYmd(dateStr);
  d.setDate(d.getDate() + days);
  return ymdOf(d);
}

/** 该日期所在周的周一（YYYY-MM-DD） */
export function mondayYmd(dateStr: string): string {
  const d = parseYmd(dateStr);
  const offset = (d.getDay() + 6) % 7; // 周一 = 0
  d.setDate(d.getDate() - offset);
  return ymdOf(d);
}

export function weekEndYmd(weekStart: string): string {
  return addDaysYmd(weekStart, 6);
}

export function shortDateLabel(dateStr: string, withYear = false): string {
  const d = parseYmd(dateStr);
  return withYear ? `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日` : `${d.getMonth() + 1}月${d.getDate()}日`;
}

export function weekdayLabel(dateStr: string): string {
  return WEEKDAYS[parseYmd(dateStr).getDay()];
}

/** 「12月28日 周一」；跨年时带上年份 */
export function dayTitle(dateStr: string, today = todayYmd()): string {
  const sameYear = dateStr.slice(0, 4) === today.slice(0, 4);
  return `${shortDateLabel(dateStr, !sameYear)} ${weekdayLabel(dateStr)}`;
}

/** 周报周期：「12月28日 – 1月3日」，跨年时两端带年份 */
export function weekRangeTitle(weekStart: string): string {
  const end = weekEndYmd(weekStart);
  const crossYear = weekStart.slice(0, 4) !== end.slice(0, 4);
  return `${shortDateLabel(weekStart, crossYear)} – ${shortDateLabel(end, crossYear)}`;
}

export function reportPeriodTitle(kind: string, reportDate: string, today = todayYmd()): string {
  return kind === 'weekly' ? weekRangeTitle(reportDate) : dayTitle(reportDate, today);
}

/** 今天 / 昨天 / 明天，其它返回空字符串 */
export function relativeDay(dateStr: string, today = todayYmd()): string {
  if (dateStr === today) return '今天';
  if (dateStr === addDaysYmd(today, -1)) return '昨天';
  if (dateStr === addDaysYmd(today, 1)) return '明天';
  return '';
}

export interface ReportClipboardInput {
  kind: string;
  reportDate: string;
  projectName: string;
  author: string;
  done: string;
  plan: string;
  issues: string;
}

/** 生成可直接粘贴到聊天窗口 / 邮件里的纯文本汇报 */
export function reportClipboardText(r: ReportClipboardInput): string {
  const kindLabel = r.kind === 'weekly' ? '周报' : '日报';
  const period = reportPeriodTitle(r.kind, r.reportDate);
  const head = `${kindLabel}｜${r.projectName}｜${period}${r.author.trim() ? `｜${r.author.trim()}` : ''}`;
  const bullets = (text: string) => {
    const lines = text
      .split('\n')
      .map((x) => x.trim())
      .filter(Boolean);
    return lines.length ? lines.map((l) => `- ${l}`).join('\n') : '- （暂无）';
  };
  const doneTitle = r.kind === 'weekly' ? '本周完成' : '今日完成';
  const planTitle = r.kind === 'weekly' ? '下周计划' : '明日计划';
  return [head, '', `【${doneTitle}】`, bullets(r.done), '', `【${planTitle}】`, bullets(r.plan), '', '【问题与风险】', bullets(r.issues)].join('\n');
}
