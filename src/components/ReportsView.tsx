import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarPlus, ChevronLeft, ChevronRight, CircleAlert, Copy, ListTodo, NotebookPen, Save, SquarePen, Trash2, X } from 'lucide-react';
import { api, type Project, type Report } from '../api';
import { useStore } from '../store';
import { addDaysYmd, dayTitle, mondayYmd, relativeDay, reportClipboardText, reportPeriodTitle, todayYmd, weekRangeTitle } from '../lib/reportDate';
import { formatUpdated } from '../lib/format';

export interface ReportOpenRequest {
  kind?: 'daily' | 'weekly';
  /** true 时打开「补写往日汇报」弹窗（项目信息面板的「去补写」入口） */
  backfill?: boolean;
  nonce: number;
}

interface Props {
  project: Project;
  openRequest: ReportOpenRequest | null;
  /** 新建 / 保存 / 删除后通知外层（刷新项目信息卡里的「今日/本周是否已写」） */
  onChanged: () => void;
}

type FilterKey = 'all' | 'daily' | 'weekly';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'all', label: '全部' },
  { key: 'daily', label: '日报' },
  { key: 'weekly', label: '周报' },
];

const AUTHOR_KEY = 'orderly.author';

function countLines(text: string): number {
  return text.split('\n').filter((l) => l.trim()).length;
}

function mergeLines(current: string, incoming: string): string {
  const lines = current
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
  const extra = incoming
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean)
    .filter((x) => !lines.includes(x));
  if (!extra.length) return current;
  return [...lines, ...extra].join('\n');
}

function fallbackCopy(text: string): boolean {
  const ta = document.createElement('textarea');
  ta.value = text;
  ta.style.position = 'fixed';
  ta.style.opacity = '0';
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand('copy');
  } catch {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

interface BackfillModalProps {
  today: string;
  author: string;
  reports: Report[];
  busy: boolean;
  onClose: () => void;
  onOpenExisting: (r: Report) => void;
  onCreate: (kind: 'daily' | 'weekly', date: string) => void;
}

/** 补写往日 / 往期汇报：选一个过去的日期（日报）或周（周报），可打开已有或按当前署名新建 */
function ReportBackfillModal({ today, author, reports, busy, onClose, onOpenExisting, onCreate }: BackfillModalProps) {
  const thisMonday = mondayYmd(today);
  const lastMonday = addDaysYmd(thisMonday, -7);
  const [kind, setKind] = useState<'daily' | 'weekly'>('daily');
  const [dailyDate, setDailyDate] = useState(() => addDaysYmd(today, -1));
  const [weekStart, setWeekStart] = useState(lastMonday);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const isDaily = kind === 'daily';
  const kindLabel = isDaily ? '日报' : '周报';
  const date = isDaily ? dailyDate : weekStart;
  const valid = isDaily ? /^\d{4}-\d{2}-\d{2}$/.test(dailyDate) && dailyDate <= today : weekStart <= thisMonday;
  const entries = valid ? reports.filter((r) => r.kind === kind && r.reportDate === date) : [];
  const mine = entries.find((r) => (r.author || '') === author.trim());
  const dayChips = [
    { label: '昨天', value: addDaysYmd(today, -1) },
    { label: '前天', value: addDaysYmd(today, -2) },
    { label: '3 天前', value: addDaysYmd(today, -3) },
    { label: '7 天前', value: addDaysYmd(today, -7) },
  ];
  const weekRel = weekStart === thisMonday ? '本周' : weekStart === lastMonday ? '上周' : `${weekStart.slice(0, 4)} 年`;
  const primaryLabel = !valid
    ? isDaily
      ? '请选择今天或之前的日期'
      : '不能补写未来的周'
    : mine
      ? `继续编辑我的${kindLabel}`
      : entries.length > 0
        ? `新建我的${kindLabel}（${author.trim() || '未署名'}）`
        : `新建补写${kindLabel}`;

  return (
    <div
      className="modal-mask"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div className="modal rp-bf-modal" role="dialog" aria-modal="true" aria-label="补写日报周报">
        <div className="modal-head">
          <div>
            <h2>补写日报 / 周报</h2>
            <p className="modal-sub">之前没写的日子或周，现在补上当时的完成情况、下一步计划与问题风险</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭" disabled={busy}>
            <X size={16} strokeWidth={2.2} />
          </button>
        </div>
        <div className="modal-body">
          <div className="rp-bf-seg" role="tablist" aria-label="补写类型">
            <button type="button" role="tab" aria-selected={isDaily} className={isDaily ? 'active' : ''} onClick={() => setKind('daily')}>
              <CalendarPlus size={14} strokeWidth={2} /> 补写日报
            </button>
            <button type="button" role="tab" aria-selected={!isDaily} className={!isDaily ? 'active' : ''} onClick={() => setKind('weekly')}>
              <CalendarPlus size={14} strokeWidth={2} /> 补写周报
            </button>
          </div>

          {isDaily ? (
            <div className="rp-bf-pick">
              <label className="field">
                <span>选择要补写的日期（不能晚于今天）</span>
                <input type="date" value={dailyDate} max={today} onChange={(e) => setDailyDate(e.target.value)} />
              </label>
              <div className="rp-bf-chips">
                {dayChips.map((c) => (
                  <button
                    key={c.label}
                    type="button"
                    className={`rp-bf-chip ${dailyDate === c.value ? 'active' : ''}`}
                    onClick={() => setDailyDate(c.value)}
                  >
                    {c.label}
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="rp-bf-week">
              <button
                type="button"
                className="icon-btn"
                onClick={() => setWeekStart(addDaysYmd(weekStart, -7))}
                title="上一周"
                aria-label="上一周"
              >
                <ChevronLeft size={17} strokeWidth={2.2} />
              </button>
              <div className="rp-bf-week-label">
                <b>{weekRangeTitle(weekStart)}</b>
                <span>{weekRel}</span>
              </div>
              <button
                type="button"
                className="icon-btn"
                onClick={() => setWeekStart(addDaysYmd(weekStart, 7))}
                disabled={weekStart >= thisMonday}
                title="下一周"
                aria-label="下一周"
              >
                <ChevronRight size={17} strokeWidth={2.2} />
              </button>
            </div>
          )}

          <div className="rp-bf-existing">
            {!valid ? (
              <div className="rp-bf-none">
                <CircleAlert size={14} strokeWidth={2} /> 不能补写未来的日期，请选择今天或之前的{isDaily ? '日期' : '周'}。
              </div>
            ) : entries.length === 0 ? (
              <div className="rp-bf-none">
                <CircleAlert size={14} strokeWidth={2} /> 这个{isDaily ? '日期' : '周'}还没有{kindLabel}，可以直接新建补写。
              </div>
            ) : (
              <>
                <div className="rp-bf-existing-title">
                  这个{isDaily ? '日期' : '周'}已有 {entries.length} 份{kindLabel}，点击可直接打开：
                </div>
                {entries.map((r) => {
                  const snippet = r.done || r.plan || r.issues;
                  const first = snippet.split('\n').find((x) => x.trim()) ?? '';
                  return (
                    <button
                      key={r.id}
                      type="button"
                      className="rp-bf-row"
                      onClick={() => onOpenExisting(r)}
                      disabled={busy}
                    >
                      <span className="rp-bf-row-main">
                        <b>
                          {r.author || '未署名'}
                          {mine?.id === r.id ? '（我的）' : ''}
                        </b>
                        <small>
                          {first || '（还没写内容）'} · 更新于 {formatUpdated(r.updatedAt) || r.updatedAt}
                        </small>
                      </span>
                      <span className="rp-bf-row-open">打开</span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>
        <div className="modal-foot">
          <span className="rp-bf-foot-author">署名：{author.trim() || '未署名'}（可在编辑器里修改）</span>
          <div className="modal-foot-actions">
            <button type="button" className="btn ghost small" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button type="button" className="btn primary small" disabled={busy || !valid} onClick={() => onCreate(kind, date)}>
              {busy ? '处理中…' : primaryLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

export default function ReportsView({ project, openRequest, onChanged }: Props) {
  const showToast = useStore((s) => s.showToast);

  const [reports, setReports] = useState<Report[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>('all');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [author, setAuthor] = useState(() => {
    try {
      return localStorage.getItem(AUTHOR_KEY) ?? project.owner ?? '';
    } catch {
      return project.owner ?? '';
    }
  });
  const [done, setDone] = useState('');
  const [plan, setPlan] = useState('');
  const [issues, setIssues] = useState('');
  const [saving, setSaving] = useState(false);
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [backfillOpen, setBackfillOpen] = useState(false);

  const selected = useMemo(() => reports.find((r) => r.id === selectedId) ?? null, [reports, selectedId]);
  const dirty = selected
    ? selected.done !== done || selected.plan !== plan || selected.issues !== issues || selected.author !== author.trim()
    : false;

  const loadReport = (r: Report) => {
    setSelectedId(r.id);
    setDone(r.done);
    setPlan(r.plan);
    setIssues(r.issues);
    setConfirmDelete(false);
  };

  const confirmLeave = () => !dirty || window.confirm('当前汇报有未保存的修改，切换后会丢失，继续吗？');

  // 初次加载：取列表，优先选中今天的日报，否则最近一份
  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .listReports(project.id)
      .then((list) => {
        if (!alive) return;
        setReports(list);
        setLoading(false);
        const today = todayYmd();
        const pick = list.find((r) => r.kind === 'daily' && r.reportDate === today) ?? list[0] ?? null;
        if (pick) {
          setSelectedId(pick.id);
          setDone(pick.done);
          setPlan(pick.plan);
          setIssues(pick.issues);
        }
      })
      .catch((e) => {
        if (!alive) return;
        setLoading(false);
        showToast(`加载汇报失败：${String(e)}`);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  /**
   * 打开或新建某一天（日报）/ 某一周（周报，传周一日期）的汇报：
   * 当前署名已有就打开，没有就按当前署名新建一份（同一天可以按署名各写一份）。
   */
  const openForDate = async (kind: 'daily' | 'weekly', date: string) => {
    if (busy) return;
    if (!confirmLeave()) return;
    setBusy(true);
    try {
      const today = todayYmd();
      const mine = reports.find((r) => r.kind === kind && r.reportDate === date && (r.author || '') === author.trim());
      let rep: Report;
      let created = false;
      if (mine) {
        rep = mine;
      } else {
        rep = await api.openReport(project.id, kind, date, author.trim());
        if (!reports.some((r) => r.id === rep.id)) {
          setReports((prev) => [rep, ...prev]);
          created = true;
        }
        onChanged();
      }
      if (filter !== 'all' && filter !== kind) setFilter('all');
      setBackfillOpen(false);
      loadReport(rep);
      if (created) {
        const isCurrent = kind === 'daily' ? date === today : date === mondayYmd(today);
        if (isCurrent) showToast(kind === 'daily' ? '已新建今日日报' : '已新建本周周报');
        else showToast(kind === 'daily' ? `已新建 ${dayTitle(date, today)} 的补写日报` : `已新建 ${weekRangeTitle(date)} 的补写周报`);
      }
    } catch (e) {
      showToast(`新建汇报失败：${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  /** 打开今日日报 / 本周周报 */
  const openFor = (kind: 'daily' | 'weekly') => {
    const today = todayYmd();
    const date = kind === 'daily' ? today : mondayYmd(today);
    void openForDate(kind, date);
  };

  /** 在补写弹窗里点开已有的一份汇报 */
  const openExistingReport = (r: Report) => {
    if (!confirmLeave()) return;
    setBackfillOpen(false);
    if (filter !== 'all' && filter !== r.kind) setFilter('all');
    loadReport(r);
  };

  // 外层（信息面板的「写今日日报 / 写本周周报 / 补写往日」）请求打开
  const handledNonceRef = useRef(0);
  useEffect(() => {
    if (loading || !openRequest || handledNonceRef.current === openRequest.nonce) return;
    handledNonceRef.current = openRequest.nonce;
    if (openRequest.backfill) setBackfillOpen(true);
    else if (openRequest.kind) openFor(openRequest.kind);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openRequest, loading]);

  const selectReport = (r: Report) => {
    if (r.id === selectedId) return;
    if (!confirmLeave()) return;
    loadReport(r);
  };

  const save = async () => {
    if (!selected || saving) return;
    if (!dirty) {
      showToast('没有需要保存的修改');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateReport(selected.id, author.trim(), done, plan, issues);
      try {
        localStorage.setItem(AUTHOR_KEY, updated.author);
      } catch {
        /* ignore */
      }
      setReports((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setAuthor(updated.author);
      onChanged();
      showToast('汇报已保存');
    } catch (e) {
      showToast(`保存失败：${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const saveRef = useRef(save);
  saveRef.current = save;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's' && selectedId) {
        e.preventDefault();
        void saveRef.current();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId]);

  const bringFromTodos = async () => {
    if (!selected || busy) return;
    setBusy(true);
    try {
      const s = await api.suggestReportTodos(project.id, selected.kind, selected.reportDate);
      const nd = mergeLines(done, s.done);
      const np = mergeLines(plan, s.plan);
      if (nd === done && np === plan) {
        showToast('没有可带入的待办（周期内完成的，或已到期未完成的）');
        return;
      }
      setDone(nd);
      setPlan(np);
      showToast(`已从待办带入 ${countLines(nd) - countLines(done) + countLines(np) - countLines(plan)} 条，记得保存`);
    } catch (e) {
      showToast(`从待办带入失败：${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const copyText = async () => {
    if (!selected) return;
    const text = reportClipboardText({
      kind: selected.kind,
      reportDate: selected.reportDate,
      projectName: project.name,
      author,
      done,
      plan,
      issues,
    });
    try {
      await navigator.clipboard.writeText(text);
      showToast('已复制汇报文本，可直接粘贴到聊天窗口');
    } catch {
      if (fallbackCopy(text)) showToast('已复制汇报文本，可直接粘贴到聊天窗口');
      else showToast('复制失败，请手动选中文本复制');
    }
  };

  const remove = async () => {
    if (!selected) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3500);
      return;
    }
    try {
      await api.deleteReport(selected.id);
      const rest = reports.filter((r) => r.id !== selected.id);
      setReports(rest);
      onChanged();
      setConfirmDelete(false);
      if (rest[0]) loadReport(rest[0]);
      else {
        setSelectedId(null);
        setDone('');
        setPlan('');
        setIssues('');
      }
      showToast('已删除这份汇报');
    } catch (e) {
      showToast(`删除失败：${String(e)}`);
    }
  };

  // ---- derived list ----
  const filtered = useMemo(() => reports.filter((r) => filter === 'all' || r.kind === filter), [reports, filter]);

  const groups = useMemo(() => {
    const today = todayYmd();
    const thisMonday = mondayYmd(today);
    const lastMonday = addDaysYmd(thisMonday, -7);
    const twoWeeksMonday = addDaysYmd(thisMonday, -14);
    const out: { key: string; label: string; items: Report[] }[] = [];
    const buckets = new Map<string, { key: string; label: string; items: Report[] }>();
    // filtered 已按汇报日期倒序：先本周 / 上周 / 两周前，更早的按月份分组，方便翻看补写的历史汇报
    for (const r of filtered) {
      let key: string;
      let label: string;
      if (r.reportDate >= thisMonday) {
        key = 'g:this';
        label = '本周';
      } else if (r.reportDate >= lastMonday) {
        key = 'g:last';
        label = '上周';
      } else if (r.reportDate >= twoWeeksMonday) {
        key = 'g:two';
        label = '两周前';
      } else {
        const ym = r.reportDate.slice(0, 7);
        key = `m:${ym}`;
        label = `${ym.slice(0, 4)} 年 ${Number(ym.slice(5, 7))} 月`;
      }
      let bucket = buckets.get(key);
      if (!bucket) {
        bucket = { key, label, items: [] };
        buckets.set(key, bucket);
        out.push(bucket);
      }
      bucket.items.push(r);
    }
    return out;
  }, [filtered]);

  const today = todayYmd();
  const hasTodayDaily = reports.some((r) => r.kind === 'daily' && r.reportDate === today);
  const hasWeekWeekly = reports.some((r) => r.kind === 'weekly' && r.reportDate === mondayYmd(today));

  const isWeekly = selected?.kind === 'weekly';
  const doneLabel = isWeekly ? '本周完成' : '今日完成';
  const planLabel = isWeekly ? '下周计划' : '明日计划';

  const itemTitle = (r: Report): string => {
    if (r.kind === 'weekly') {
      const rel = r.reportDate === mondayYmd(today) ? '本周' : r.reportDate === addDaysYmd(mondayYmd(today), -7) ? '上周' : '';
      return `周报 · ${weekRangeTitle(r.reportDate)}${rel ? `（${rel}）` : ''}`;
    }
    const rel = relativeDay(r.reportDate, today);
    return `日报 · ${dayTitle(r.reportDate, today)}${rel ? `（${rel}）` : ''}`;
  };

  return (
    <div className="rp-page">
      <aside className="rp-side">
        <div className="rp-quick">
          <button className="rp-quick-btn" onClick={() => void openFor('daily')} disabled={busy}>
            <span className="rp-quick-main">
              <span className="rp-quick-title">写今日日报</span>
              <span className="rp-quick-sub">{dayTitle(today, today)}</span>
            </span>
            <span className={`rp-chip ${hasTodayDaily ? 'ok' : ''}`}>{hasTodayDaily ? '已写' : '未写'}</span>
          </button>
          <button className="rp-quick-btn" onClick={() => void openFor('weekly')} disabled={busy}>
            <span className="rp-quick-main">
              <span className="rp-quick-title">写本周周报</span>
              <span className="rp-quick-sub">{weekRangeTitle(mondayYmd(today))}</span>
            </span>
            <span className={`rp-chip ${hasWeekWeekly ? 'ok' : ''}`}>{hasWeekWeekly ? '已写' : '未写'}</span>
          </button>
          <button
            className="rp-quick-btn rp-quick-backfill"
            onClick={() => setBackfillOpen(true)}
            disabled={busy}
            title="之前没写的日报或周报，选一个过去的日期 / 周补上"
          >
            <span className="rp-quick-main">
              <span className="rp-quick-title">补写往日 / 往期</span>
              <span className="rp-quick-sub">选过去的某一天或某一周补一篇</span>
            </span>
            <span className="rp-chip">
              <CalendarPlus size={12} strokeWidth={2.2} /> 去补写
            </span>
          </button>
        </div>

        <div className="rp-filter" role="tablist" aria-label="汇报类型筛选">
          {FILTERS.map((f) => (
            <button key={f.key} role="tab" aria-selected={filter === f.key} className={filter === f.key ? 'active' : ''} onClick={() => setFilter(f.key)}>
              {f.label}
            </button>
          ))}
        </div>

        <div className="rp-list">
          {loading ? (
            <div className="rp-list-empty">正在读取汇报…</div>
          ) : filtered.length === 0 ? (
            <div className="rp-list-empty">{reports.length === 0 ? '还没有汇报。点上面的按钮写第一篇。' : '这个筛选下还没有汇报'}</div>
          ) : (
            groups.map((g) => (
              <div key={g.key} className="rp-group">
                <div className="rp-group-title">{g.label}</div>
                {g.items.map((r) => {
                  const snippet = r.done || r.plan || r.issues;
                  const first = snippet.split('\n').find((x) => x.trim()) ?? '';
                  return (
                    <button key={r.id} className={`rp-item ${r.id === selectedId ? 'active' : ''}`} onClick={() => selectReport(r)}>
                      <div className="rp-item-top">
                        <span className="rp-kind">{r.kind === 'weekly' ? '周报' : '日报'}</span>
                        <span className="rp-item-date">{reportPeriodTitle(r.kind, r.reportDate, today)}</span>
                        {dirty && r.id === selectedId ? <i className="rp-dirty-dot" title="有未保存的修改" /> : null}
                        <span className="rp-item-meta">{r.author || '未署名'}</span>
                      </div>
                      <div className="rp-item-sub">{first || '（还没写内容）'}</div>
                    </button>
                  );
                })}
              </div>
            ))
          )}
        </div>
      </aside>

      <main className="rp-main">
        {loading ? (
          <div className="rp-loading">
            <div className="spinner dark" /> 正在读取汇报…
          </div>
        ) : !selected ? (
          <div className="rp-empty">
            <div className="pv-ph-ico">
              <NotebookPen size={21} strokeWidth={1.7} />
            </div>
            <h3>还没有日报周报</h3>
            <p>
              日报和周报都绑定在项目上：每天记下「完成 / 计划 / 问题与风险」，每周一汇总；还能一键把项目待办里完成和到期的事项带进来。
            </p>
            <div className="rp-empty-actions">
              <button className="btn primary" onClick={() => void openFor('daily')} disabled={busy}>
                <SquarePen size={15} strokeWidth={2} /> 写今日日报
              </button>
              <button className="btn ghost" onClick={() => void openFor('weekly')} disabled={busy}>
                <SquarePen size={15} strokeWidth={2} /> 写本周周报
              </button>
              <button className="btn ghost" onClick={() => setBackfillOpen(true)} disabled={busy}>
                <CalendarPlus size={15} strokeWidth={2} /> 补写往日汇报
              </button>
            </div>
          </div>
        ) : (
          <>
            <header className="rp-head">
              <div className="rp-head-main">
                <div className="rp-title-row">
                  <span className={`rp-kind big ${isWeekly ? 'weekly' : ''}`}>{isWeekly ? '周报' : '日报'}</span>
                  <span className="rp-title">{reportPeriodTitle(selected.kind, selected.reportDate, today)}</span>
                  {(() => {
                    const rel = isWeekly
                      ? selected.reportDate === mondayYmd(today)
                        ? '本周'
                        : selected.reportDate === addDaysYmd(mondayYmd(today), -7)
                          ? '上周'
                          : ''
                      : relativeDay(selected.reportDate, today);
                    return rel ? <span className="rp-rel">{rel}</span> : null;
                  })()}
                </div>
                <div className="rp-sub">
                  {project.name} · 更新于 {formatUpdated(selected.updatedAt) || '—'}
                </div>
              </div>
              <div className="rp-head-actions">
                <button className="btn ghost small" onClick={() => void bringFromTodos()} disabled={busy} title="把项目待办里本周期完成的、已到期未完成的条目带入到完成 / 计划">
                  <ListTodo size={14} strokeWidth={2} /> 从待办带入
                </button>
                <button className="btn ghost small" onClick={() => void copyText()} title="复制为纯文本，直接粘贴到聊天窗口或邮件">
                  <Copy size={14} strokeWidth={2} /> 复制文本
                </button>
                <button className="btn primary small" onClick={() => void save()} disabled={saving || !dirty}>
                  <Save size={14} strokeWidth={2} /> {saving ? '保存中…' : dirty ? '保存' : '已保存'}
                </button>
                <button className={`btn small ${confirmDelete ? 'danger-solid' : 'ghost danger'}`} onClick={() => void remove()}>
                  <Trash2 size={14} strokeWidth={2} /> {confirmDelete ? '再点一次确认删除' : '删除'}
                </button>
              </div>
            </header>

            <div className="rp-body">
              <div className="rp-author-row">
                <label className="rp-author">
                  <span>署名</span>
                  <input
                    value={author}
                    onChange={(e) => setAuthor(e.target.value)}
                    onBlur={() => {
                      try {
                        localStorage.setItem(AUTHOR_KEY, author.trim());
                      } catch {
                        /* ignore */
                      }
                    }}
                    placeholder="你的名字（可留空）"
                    aria-label="汇报署名"
                  />
                </label>
                <span className="rp-body-hint">同一项目同一天可以按署名各写一份日报；保存后可在左侧回看</span>
              </div>

              <section className="rp-section">
                <div className="rp-section-label">
                  {doneLabel}
                  <span>一行一条，写清楚结果或进展</span>
                </div>
                <textarea
                  className="rp-textarea"
                  value={done}
                  onChange={(e) => setDone(e.target.value)}
                  rows={isWeekly ? 7 : 5}
                  placeholder={isWeekly ? '例：完成支付回调幂等方案评审\n例：全量回归第一轮通过' : '例：完成支付回调幂等方案评审\n例：修复订单状态机两个边界问题'}
                  aria-label={doneLabel}
                />
              </section>

              <section className="rp-section">
                <div className="rp-section-label">
                  {planLabel}
                  <span>接下来准备做什么</span>
                </div>
                <textarea
                  className="rp-textarea"
                  value={plan}
                  onChange={(e) => setPlan(e.target.value)}
                  rows={isWeekly ? 6 : 4}
                  placeholder={isWeekly ? '例：完成全量回归并清零 P1/P2 缺陷\n例：准备 v2.0.0 发布检查清单' : '例：全量回归测试第一轮\n例：补充压测脚本'}
                  aria-label={planLabel}
                />
              </section>

              <section className="rp-section">
                <div className="rp-section-label">
                  问题与风险
                  <span>需要协调、可能延期或依赖他人的事项，没有可以留空</span>
                </div>
                <textarea
                  className="rp-textarea"
                  value={issues}
                  onChange={(e) => setIssues(e.target.value)}
                  rows={3}
                  placeholder="例：灰度白名单配置页面排期未定，可能影响 10% 灰度放量"
                  aria-label="问题与风险"
                />
              </section>
            </div>

            <footer className="rp-status">
              <span className={dirty ? 'dirty' : ''}>{dirty ? '● 有未保存的修改' : '已保存'}</span>
              <span>⌘S / Ctrl + S 保存</span>
            </footer>
          </>
        )}
      </main>

      {backfillOpen ? (
        <ReportBackfillModal
          today={today}
          author={author}
          reports={reports}
          busy={busy}
          onClose={() => setBackfillOpen(false)}
          onOpenExisting={openExistingReport}
          onCreate={(kind, date) => void openForDate(kind, date)}
        />
      ) : null}
    </div>
  );
}
