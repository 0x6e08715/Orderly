import { useEffect, useMemo, useRef, useState } from 'react';
import { CalendarRange, Flag, ListPlus, Plus, Trash2, X } from 'lucide-react';
import { api, type GanttTask, type Project } from '../api';
import { useStore } from '../store';
import { presetOf } from '../lib/industries';
import {
  addDaysYmd,
  firstOfMonth,
  fmtRange,
  fromDay,
  lastOfMonth,
  monthsBetween,
  shortMd,
  ticksBetween,
  toDay,
  todayDay,
  todayStr,
  weekdayOf,
} from '../lib/ganttDate';

type Density = 'day' | 'week' | 'month';
type DragMode = 'move' | 'start' | 'end';

const DENSITY: { key: Density; label: string; dayW: number }[] = [
  { key: 'day', label: '日', dayW: 36 },
  { key: 'week', label: '周', dayW: 16 },
  { key: 'month', label: '月', dayW: 6 },
];
const LEFT_W = 288;
const ROW_H = 46;

interface RangeInfo {
  start: number;
  end: number;
}

function sortTasks(list: GanttTask[]): GanttTask[] {
  return [...list].sort(
    (a, b) => a.startDate.localeCompare(b.startDate) || a.sort - b.sort || a.createdAt.localeCompare(b.createdAt),
  );
}

function computeRange(tasks: GanttTask[]): RangeInfo {
  const today = todayDay();
  const starts = tasks.map((t) => toDay(t.startDate)).filter((x): x is number => x !== null);
  const ends = tasks.map((t) => toDay(t.endDate)).filter((x): x is number => x !== null);
  let lo: number;
  let hi: number;
  if (tasks.length && starts.length && ends.length) {
    lo = Math.min(...starts);
    hi = Math.max(...ends);
    // 今天离任务区间不远时把今天也纳入时间轴，方便对照
    if (today >= lo - 45 && today <= hi + 45) {
      lo = Math.min(lo, today);
      hi = Math.max(hi, today);
    }
    lo -= 3;
    hi += 3;
  } else {
    lo = today - 5;
    hi = today + 25;
  }
  return { start: firstOfMonth(lo), end: lastOfMonth(hi) };
}

function clampPct(v: number): number {
  return Math.min(100, Math.max(0, Math.round(v)));
}

interface ModalState {
  mode: 'new' | 'edit';
  task: GanttTask | null;
}

// ============================ 任务编辑弹窗 ============================

interface TaskModalProps {
  projectId: string;
  projectColor: string;
  task: GanttTask | null;
  onClose: () => void;
  onSaved: (task: GanttTask, isNew: boolean) => void;
  onDeleted: (id: string) => void;
}

function GanttTaskModal({ projectId, projectColor, task, onClose, onSaved, onDeleted }: TaskModalProps) {
  const [title, setTitle] = useState(task?.title ?? '');
  const [owner, setOwner] = useState(task?.owner ?? '');
  const [start, setStart] = useState(task?.startDate ?? todayStr());
  const [end, setEnd] = useState(task?.endDate ?? addDaysYmd(todayStr(), 4));
  const [progress, setProgress] = useState(task?.progress ?? 0);
  const [milestone, setMilestone] = useState(task?.isMilestone ?? false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !busy) onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [busy, onClose]);

  const save = async () => {
    if (busy) return;
    const t = title.trim();
    if (!t) {
      setError('请填写任务名称');
      return;
    }
    const sd = toDay(start);
    if (sd === null) {
      setError('请选择开始日期');
      return;
    }
    let ed = milestone ? sd : toDay(end);
    if (ed === null) {
      setError('请选择截止日期');
      return;
    }
    if (ed < sd) ed = sd; // 截止早于开始 → 自动收敛为同一天
    setError('');
    setBusy(true);
    try {
      if (!task) {
        const created = await api.ganttCreate(projectId, t, owner.trim(), fromDay(sd), fromDay(ed), progress, milestone);
        onSaved(created, true);
      } else {
        const updated = await api.ganttUpdate({
          ...task,
          title: t,
          owner: owner.trim(),
          startDate: fromDay(sd),
          endDate: fromDay(ed),
          progress,
          isMilestone: milestone,
        });
        onSaved(updated, false);
      }
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!task || busy) return;
    if (!confirmDel) {
      setConfirmDel(true);
      setTimeout(() => setConfirmDel(false), 3200);
      return;
    }
    setBusy(true);
    try {
      await api.ganttDelete(task.id);
      onDeleted(task.id);
    } catch (e) {
      setError(String(e));
      setBusy(false);
    }
  };

  return (
    <div
      className="modal-mask"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <form
        className="modal gt-modal"
        role="dialog"
        aria-modal="true"
        aria-label={task ? '编辑任务' : '添加任务'}
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <div className="modal-head">
          <div>
            <h2>{task ? '编辑任务' : '添加任务'}</h2>
            <p className="modal-sub">在甘特图上拖动任务条可整体改期，拖两端可调整工期</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭" disabled={busy}>
            <X size={16} strokeWidth={2.2} />
          </button>
        </div>
        <div className="modal-body">
          <div className="form-grid">
            <label className="field span-2">
              <span>任务名称</span>
              <input
                autoFocus
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="例如：需求评审 / 接口联调 / 灰度发布"
              />
            </label>
            <label className="field">
              <span>负责人</span>
              <input value={owner} maxLength={40} onChange={(e) => setOwner(e.target.value)} placeholder="姓名或角色（可选）" />
            </label>
            <label className="field">
              <span>里程碑</span>
              <span className="gt-check">
                <input type="checkbox" checked={milestone} onChange={(e) => setMilestone(e.target.checked)} />
                <span>设为里程碑（单日节点）</span>
              </span>
            </label>
            <label className="field">
              <span>开始日期</span>
              <input
                type="date"
                value={start}
                onChange={(e) => {
                  const v = e.target.value;
                  setStart(v);
                  const sd = toDay(v);
                  const ed = toDay(end);
                  if (sd !== null && ed !== null && ed < sd && !milestone) setEnd(v);
                }}
              />
            </label>
            <label className="field">
              <span>截止日期{milestone ? '（里程碑 = 开始当天）' : ''}</span>
              <input
                type="date"
                value={milestone ? start : end}
                min={start || undefined}
                disabled={milestone}
                onChange={(e) => setEnd(e.target.value)}
              />
            </label>
            <div className="field span-2">
              <span>完成进度</span>
              <div className="gt-prog-row">
                <input
                  type="range"
                  min={0}
                  max={100}
                  step={5}
                  value={progress}
                  aria-label="完成进度滑块"
                  onChange={(e) => setProgress(Number(e.target.value))}
                />
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={progress}
                  aria-label="完成进度百分比"
                  onChange={(e) => setProgress(clampPct(Number(e.target.value) || 0))}
                />
                <span className="gt-prog-pct">%</span>
                <i className="gt-prog-preview" style={{ ['--gt-c' as string]: projectColor }}>
                  <b style={{ width: `${progress}%` }} />
                </i>
              </div>
            </div>
          </div>
          {error ? <div className="form-error">{error}</div> : null}
        </div>
        <div className="modal-foot">
          <div className="gt-modal-foot-left">
            {task ? (
              <button
                type="button"
                className={`btn small ${confirmDel ? 'danger-solid' : 'ghost danger'}`}
                onClick={() => void remove()}
                disabled={busy}
              >
                <Trash2 size={13} strokeWidth={2} /> {confirmDel ? '再点一次确认删除' : '删除任务'}
              </button>
            ) : (
              <span className="modal-foot-note">保存后可在时间轴上拖动调整</span>
            )}
          </div>
          <div className="modal-foot-actions">
            <button type="button" className="btn ghost small" onClick={onClose} disabled={busy}>
              取消
            </button>
            <button type="submit" className="btn primary small" disabled={busy}>
              {busy ? '保存中…' : task ? '保存修改' : '添加任务'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}

// ============================ 甘特图主体 ============================

export default function GanttView({ project }: { project: Project }) {
  const showToast = useStore((s) => s.showToast);
  const projColor = project.color || presetOf(project.industry).color || '#007aff';

  const [tasks, setTasks] = useState<GanttTask[]>([]);
  const [loading, setLoading] = useState(true);
  const [density, setDensity] = useState<Density>('week');
  const [modal, setModal] = useState<ModalState | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [importing, setImporting] = useState(false);
  const [frozenRange, setFrozenRange] = useState<RangeInfo | null>(null);

  const scrollRef = useRef<HTMLDivElement>(null);
  const dragCleanupRef = useRef<(() => void) | null>(null);
  const tasksRef = useRef<GanttTask[]>(tasks);
  tasksRef.current = tasks;

  // 载入任务
  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .ganttList(project.id)
      .then((list) => {
        if (!alive) return;
        setTasks(sortTasks(list));
        setLoading(false);
      })
      .catch((e) => {
        if (!alive) return;
        setLoading(false);
        showToast(`读取甘特图任务失败：${String(e)}`);
      });
    return () => {
      alive = false;
    };
  }, [project.id, showToast]);

  // 卸载时清理拖动监听
  useEffect(
    () => () => {
      dragCleanupRef.current?.();
    },
    [],
  );

  const computedRange = useMemo(() => computeRange(tasks), [tasks]);
  const range = frozenRange ?? computedRange;
  const rangeStart = range.start;
  const rangeEnd = range.end;
  const today = todayDay();
  const dayW = DENSITY.find((d) => d.key === density)!.dayW;
  const totalDays = rangeEnd - rangeStart + 1;
  const totalW = totalDays * dayW;
  const months = useMemo(() => monthsBetween(rangeStart, rangeEnd), [rangeStart, rangeEnd]);
  const ticks = useMemo(() => ticksBetween(rangeStart, rangeEnd, density), [rangeStart, rangeEnd, density]);
  const weekendStarts = useMemo(() => {
    const arr: number[] = [];
    for (let d = rangeStart; d <= rangeEnd; d++) {
      if (weekdayOf(d) === 6) arr.push(d);
    }
    return arr;
  }, [rangeStart, rangeEnd]);
  const todayOffset = today >= rangeStart && today <= rangeEnd ? (today - rangeStart) * dayW : null;

  const layoutRef = useRef({ rangeStart, dayW });
  layoutRef.current = { rangeStart, dayW };

  function centerOnDay(day: number, smooth = false) {
    const el = scrollRef.current;
    if (!el) return;
    const { rangeStart: rs, dayW: dw } = layoutRef.current;
    const x = LEFT_W + (day - rs) * dw;
    const target = Math.max(0, x - (el.clientWidth - LEFT_W) * 0.4);
    if (smooth) el.scrollTo({ left: target, behavior: 'smooth' });
    else el.scrollLeft = target;
  }

  // 初次载入 / 切换粒度后，把今天（或第一个任务）滚动到视野中
  useEffect(() => {
    if (loading) return;
    const anchor =
      today >= rangeStart && today <= rangeEnd
        ? today
        : tasks.length
          ? toDay(tasks[0].startDate) ?? rangeStart
          : rangeStart;
    const id = requestAnimationFrame(() => centerOnDay(anchor));
    return () => cancelAnimationFrame(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [loading, density]);

  const stats = useMemo(() => {
    const total = tasks.length;
    const milestones = tasks.filter((t) => t.isMilestone).length;
    const work = tasks.filter((t) => !t.isMilestone);
    const avg = work.length ? Math.round(work.reduce((a, t) => a + t.progress, 0) / work.length) : 0;
    const done = tasks.filter((t) => !t.isMilestone && t.progress >= 100).length;
    return { total, milestones, avg, done };
  }, [tasks]);

  const openEdit = (t: GanttTask) => setModal({ mode: 'edit', task: t });

  // ---------- 从待办导入 ----------
  async function importTodos() {
    if (importing) return;
    setImporting(true);
    try {
      const all = await api.listTodos();
      const candidates = all.filter((td) => td.projectId === project.id && !td.done && toDay(td.dueDate) !== null);
      if (!candidates.length) {
        showToast('没有可导入的待办（需要属于本项目、未完成且填写了截止日期）');
        return;
      }
      const existing = tasksRef.current;
      const startToday = todayDay();
      const created: GanttTask[] = [];
      let skipped = 0;
      for (const td of candidates) {
        if (existing.some((t) => t.title === td.title && t.endDate === td.dueDate)) {
          skipped++;
          continue;
        }
        const due = toDay(td.dueDate)!;
        const start = fromDay(Math.min(startToday, due));
        const task = await api.ganttCreate(project.id, td.title, td.owner, start, td.dueDate, 0, false);
        created.push(task);
      }
      if (created.length) setTasks((prev) => sortTasks([...prev, ...created]));
      if (created.length) {
        showToast(`已从待办导入 ${created.length} 个任务${skipped ? `（跳过 ${skipped} 个重复）` : ''}`);
        requestAnimationFrame(() => centerOnDay(toDay(created[0].startDate) ?? startToday, true));
      } else {
        showToast(`这些待办已经在甘特图里了（跳过 ${skipped} 个重复）`);
      }
    } catch (e) {
      showToast(`导入待办失败：${String(e)}`);
    } finally {
      setImporting(false);
    }
  }

  // ---------- 拖动任务条 ----------
  function startBarDrag(e: React.PointerEvent, t: GanttTask, mode: DragMode) {
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    dragCleanupRef.current?.();
    const startX = e.clientX;
    const origStart = t.startDate;
    const origEnd = t.endDate;
    const rStart = toDay(origStart) ?? todayDay();
    const rEnd = toDay(origEnd) ?? rStart;
    const dw = dayW;
    let moved = false;

    setFrozenRange(computedRange);
    setDraggingId(t.id);

    const onMove = (ev: PointerEvent) => {
      const dd = Math.round((ev.clientX - startX) / dw);
      if (!moved && dd === 0) return;
      moved = true;
      let s = rStart + (mode === 'end' ? 0 : dd);
      let e2 = rEnd + (mode === 'start' ? 0 : dd);
      if (mode === 'start') s = Math.min(s, rEnd);
      if (mode === 'end') e2 = Math.max(e2, rStart);
      const ns = fromDay(s);
      const ne = fromDay(e2);
      setTasks((prev) => prev.map((x) => (x.id === t.id ? { ...x, startDate: ns, endDate: ne } : x)));
    };

    const cleanup = () => {
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onCancel);
      dragCleanupRef.current = null;
    };

    const onUp = async () => {
      cleanup();
      setDraggingId(null);
      setFrozenRange(null);
      if (!moved) {
        if (mode === 'move') openEdit(t);
        return;
      }
      const latestTask = tasksRef.current.find((x) => x.id === t.id);
      if (!latestTask) return;
      if (latestTask.startDate === origStart && latestTask.endDate === origEnd) return;
      try {
        const saved = await api.ganttUpdate(latestTask);
        setTasks((prev) => sortTasks(prev.map((x) => (x.id === saved.id ? saved : x))));
      } catch (err) {
        showToast(`保存排期失败：${String(err)}`);
        setTasks((prev) => sortTasks(prev.map((x) => (x.id === t.id ? t : x))));
      }
    };

    const onCancel = () => {
      cleanup();
      setDraggingId(null);
      setFrozenRange(null);
      setTasks((prev) => sortTasks(prev.map((x) => (x.id === t.id ? t : x))));
    };

    dragCleanupRef.current = cleanup;
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onCancel);
  }

  // ---------- 弹窗回调 ----------
  const handleSaved = (saved: GanttTask, isNew: boolean) => {
    setTasks((prev) => sortTasks(isNew ? [...prev, saved] : prev.map((x) => (x.id === saved.id ? saved : x))));
    setModal(null);
    showToast(isNew ? `已添加任务「${saved.title}」` : `已保存任务「${saved.title}」`);
    if (isNew) {
      const d = toDay(saved.startDate);
      if (d !== null) requestAnimationFrame(() => requestAnimationFrame(() => centerOnDay(d, true)));
    }
  };

  const handleDeleted = (id: string) => {
    setTasks((prev) => prev.filter((x) => x.id !== id));
    setModal(null);
    showToast('已删除任务');
  };

  // ---------- 渲染 ----------
  return (
    <div className="gt-view">
      <div className="gt-topbar">
        <div className="gt-summary">
          <b>{project.name}</b>
          <span className="gt-sum-sep">·</span>
          <span>{stats.total} 个任务</span>
          {stats.milestones > 0 ? <span>· {stats.milestones} 个里程碑</span> : null}
          {stats.total > 0 ? (
            <>
              <span>· 已完成 {stats.done}</span>
              <span className="gt-sum-avg">
                整体进度 <b>{stats.avg}%</b>
              </span>
            </>
          ) : null}
        </div>
        <div className="gt-actions">
          <div className="gt-density" role="tablist" aria-label="时间粒度">
            {DENSITY.map((d) => (
              <button
                key={d.key}
                type="button"
                role="tab"
                aria-selected={density === d.key}
                className={density === d.key ? 'active' : ''}
                title={`按${d.label}查看`}
                onClick={() => setDensity(d.key)}
              >
                {d.label}
              </button>
            ))}
          </div>
          <button type="button" className="btn ghost small" onClick={() => centerOnDay(today, true)} title="把今天滚动到视野中">
            <CalendarRange size={14} strokeWidth={2} /> 今天
          </button>
          <button
            type="button"
            className="btn ghost small"
            onClick={() => void importTodos()}
            disabled={importing}
            title="把本项目未完成、带截止日期的待办导入为任务"
          >
            <ListPlus size={14} strokeWidth={2} /> {importing ? '导入中…' : '从待办导入'}
          </button>
          <button type="button" className="btn primary small" onClick={() => setModal({ mode: 'new', task: null })}>
            <Plus size={15} strokeWidth={2.3} /> 添加任务
          </button>
        </div>
      </div>

      {loading ? (
        <div className="gt-loading">
          <div className="spinner dark" /> 正在读取排期…
        </div>
      ) : tasks.length === 0 ? (
        <div className="gt-empty">
          <div className="empty-art">
            <CalendarRange size={44} strokeWidth={1.35} />
          </div>
          <h3>还没有排期任务</h3>
          <p>把项目拆成几个阶段或任务（需求、设计、开发、测试、发布…），填上起止日期，就会在这里画出时间条；里程碑用菱形标出。</p>
          <div className="gt-empty-actions">
            <button type="button" className="btn primary" onClick={() => setModal({ mode: 'new', task: null })}>
              <Plus size={15} strokeWidth={2.3} /> 添加第一个任务
            </button>
            <button type="button" className="btn ghost" onClick={() => void importTodos()} disabled={importing}>
              <ListPlus size={14} strokeWidth={2} /> 从待办导入
            </button>
          </div>
          <small>提示：待办里属于本项目、未完成且带截止日期的条目可以一键导入。</small>
        </div>
      ) : (
        <div className="gt-scroll" ref={scrollRef}>
          <div
            className="gt-inner"
            style={{ width: LEFT_W + totalW, ['--gt-dayw' as string]: `${dayW}px`, ['--gt-c' as string]: projColor }}
          >
            {/* 表头 */}
            <div className="gt-head">
              <div className="gt-head-left" style={{ width: LEFT_W }}>
                <span>任务 / 负责人</span>
                <span className="gt-head-count">{tasks.length}</span>
              </div>
              <div className="gt-head-right" style={{ width: totalW }}>
                <div className="gt-months">
                  {months.map((m) => (
                    <div
                      key={m.key}
                      className="gt-month"
                      style={{ left: (m.startDay - rangeStart) * dayW, width: m.days * dayW }}
                    >
                      <span>{m.label}</span>
                    </div>
                  ))}
                </div>
                <div className="gt-ticks">
                  {ticks.map((tk) => (
                    <div
                      key={tk.day}
                      className={`gt-tick ${density === 'day' ? 'gt-tick-day' : ''} ${tk.weekend ? 'weekend' : ''}`}
                      style={{ left: (tk.day - rangeStart) * dayW }}
                    >
                      {tk.label}
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* 表体 */}
            <div className="gt-grid-body">
              <div className="gt-col-left" style={{ width: LEFT_W }}>
                {tasks.map((t) => (
                  <div
                    key={t.id}
                    className={`gt-label ${draggingId === t.id ? 'active' : ''}`}
                    style={{ height: ROW_H }}
                    role="button"
                    tabIndex={0}
                    title="点击编辑任务"
                    onClick={() => openEdit(t)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter' || e.key === ' ') {
                        e.preventDefault();
                        openEdit(t);
                      }
                    }}
                  >
                    <span className="gt-label-ico" style={{ ['--gt-c' as string]: projColor }}>
                      {t.isMilestone ? <Flag size={13} strokeWidth={2.1} /> : null}
                    </span>
                    <span className="gt-label-main">
                      <span className="gt-label-title">{t.title}</span>
                      <span className="gt-label-sub">
                        {t.owner ? `${t.owner} · ` : ''}
                        {t.isMilestone ? `${shortMd(t.startDate)} · 里程碑` : `${fmtRange(t.startDate, t.endDate)} · ${t.progress}%`}
                      </span>
                    </span>
                  </div>
                ))}
              </div>

              <div className="gt-col-right" style={{ width: totalW, height: tasks.length * ROW_H }}>
                <div className="gt-grid" aria-hidden="true">
                  {density !== 'month'
                    ? weekendStarts.map((d) => (
                        <i
                          key={`w${d}`}
                          className="gt-weekend"
                          style={{
                            left: (d - rangeStart) * dayW,
                            width: Math.min(2, rangeEnd - d + 1) * dayW,
                            height: tasks.length * ROW_H,
                          }}
                        />
                      ))
                    : null}
                  {months.map((m, idx) =>
                    idx === 0 ? null : (
                      <i
                        key={`m${m.key}`}
                        className="gt-month-line"
                        style={{ left: (m.startDay - rangeStart) * dayW, height: tasks.length * ROW_H }}
                      />
                    ),
                  )}
                  {todayOffset !== null ? (
                    <i className="gt-today-line" style={{ left: todayOffset + dayW / 2, height: tasks.length * ROW_H }}>
                      <span>今天</span>
                    </i>
                  ) : null}
                </div>

                {tasks.map((t, i) => {
                  const s = toDay(t.startDate) ?? today;
                  const e = toDay(t.endDate) ?? s;
                  const left = (s - rangeStart) * dayW;
                  const days = Math.max(1, e - s + 1);
                  const title = `${t.title}\n${t.startDate} → ${t.endDate} · 进度 ${t.progress}%${t.owner ? ` · ${t.owner}` : ''}`;
                  if (t.isMilestone) {
                    return (
                      <div
                        key={t.id}
                        className={`gt-ms ${draggingId === t.id ? 'dragging' : ''}`}
                        style={{ left: left + dayW / 2 - 10, top: i * ROW_H + (ROW_H - 20) / 2 }}
                        title={title}
                        onPointerDown={(ev) => startBarDrag(ev, t, 'move')}
                      >
                        <i />
                      </div>
                    );
                  }
                  const width = Math.max(dayW, days * dayW);
                  return (
                    <div
                      key={t.id}
                      className={`gt-bar ${draggingId === t.id ? 'dragging' : ''} ${width < 56 ? 'narrow' : ''}`}
                      style={{ left, width, top: i * ROW_H + (ROW_H - 24) / 2 }}
                      title={title}
                      onPointerDown={(ev) => startBarDrag(ev, t, 'move')}
                    >
                      <i className="gt-bar-fill" style={{ width: `${clampPct(t.progress)}%` }} />
                      <span className="gt-bar-pct">{t.progress}%</span>
                      <span
                        className="gt-bar-handle left"
                        title="拖动调整开始日期"
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          startBarDrag(ev, t, 'start');
                        }}
                      />
                      <span
                        className="gt-bar-handle right"
                        title="拖动调整截止日期"
                        onPointerDown={(ev) => {
                          ev.stopPropagation();
                          startBarDrag(ev, t, 'end');
                        }}
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      )}

      {!loading && tasks.length > 0 ? (
        <div className="gt-legend">
          <span>
            <i className="gt-lg-bar" /> 任务条：拖动改期，拖两端改工期
          </span>
          <span>
            <i className="gt-lg-ms" /> 里程碑
          </span>
          <span>
            <i className="gt-lg-today" /> 今天
          </span>
          <span className="gt-legend-tip">点击任务条或左侧任务名可查看详情、改进度</span>
        </div>
      ) : null}

      {modal ? (
        <GanttTaskModal
          projectId={project.id}
          projectColor={projColor}
          task={modal.task}
          onClose={() => setModal(null)}
          onSaved={handleSaved}
          onDeleted={handleDeleted}
        />
      ) : null}
    </div>
  );
}
