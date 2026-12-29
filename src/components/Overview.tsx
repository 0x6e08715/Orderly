import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUpRight,
  BookOpen,
  BrainCircuit,
  CalendarCheck,
  CalendarClock,
  ChartGantt,
  Check,
  ChevronRight,
  CircleAlert,
  ClipboardCheck,
  Eye,
  EyeOff,
  Flag,
  FolderKanban,
  Library,
  ListTodo,
  NotebookPen,
  Plus,
  RefreshCw,
  Sparkles,
  SquarePen,
  TrendingUp,
} from 'lucide-react';
import {
  api,
  type BrainstormBoardMeta,
  type GanttTask,
  type KbPage,
  type LibraryData,
  type Project,
  type Report,
  type Review,
  type Todo,
} from '../api';
import { useStore } from '../store';
import { presetOf } from '../lib/industries';
import { addDaysYmd, mondayYmd, todayYmd, weekdayLabel } from '../lib/reportDate';
import { formatUpdated } from '../lib/format';

interface RawData {
  projects: Project[];
  todos: Todo[];
  library: LibraryData;
  kb: KbPage[];
  boards: BrainstormBoardMeta[];
  reports: Record<string, Report[]>;
  gantt: Record<string, GanttTask[]>;
  reviews: Record<string, Review[]>;
}

type ScheduleKind = 'overdue' | 'milestone' | 'start' | 'end';

interface ScheduleItem {
  key: string;
  project: Project;
  title: string;
  date: string;
  dateLabel: string;
  kind: ScheduleKind;
  kindLabel: string;
  owner: string;
  progress: number;
}

function clampPct(v: number): number {
  return Math.min(100, Math.max(0, Math.round(v || 0)));
}

function greetingText(): string {
  const h = new Date().getHours();
  if (h < 6) return '夜深了';
  if (h < 12) return '早上好';
  if (h < 14) return '中午好';
  if (h < 18) return '下午好';
  return '晚上好';
}

function mdShort(ymd: string): string {
  return `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8, 10))}`;
}

function dayDiff(fromYmd: string, toYmd: string): number {
  const a = Date.parse(`${fromYmd}T00:00:00`);
  const b = Date.parse(`${toYmd}T00:00:00`);
  return Math.round((b - a) / 86_400_000);
}

function schedDateLabel(date: string, today: string, tomorrow: string): string {
  if (date === today) return '今天';
  if (date === tomorrow) return '明天';
  return mdShort(date);
}

function resultTone(result: string): string {
  if (result === '通过') return 'ok';
  if (result === '有条件通过') return 'warn';
  if (result === '不通过') return 'bad';
  return 'none';
}

function useCountUp(target: number, duration = 900): number {
  const [val, setVal] = useState(target);
  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
      setVal(target);
      return;
    }
    let raf = 0;
    const start = performance.now();
    setVal(0);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - t, 3);
      setVal(Math.round(target * eased));
      if (t < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target, duration]);
  return val;
}

function CountUp({ value }: { value: number }) {
  return <>{useCountUp(value)}</>;
}

interface CardHeadProps {
  icon: React.ReactNode;
  title: string;
  extra?: React.ReactNode;
  /** 显示「隐藏项目名称」小眼睛按钮 */
  eye?: boolean;
  hideNames?: boolean;
  onEye?: () => void;
}

function CardHead({ icon, title, extra, eye, hideNames, onEye }: CardHeadProps) {
  return (
    <div className="ov-card-head">
      <h3>
        {icon}
        <span>{title}</span>
      </h3>
      <div className="ov-card-tools">
        {extra ? <span className="ov-card-extra">{extra}</span> : null}
        {eye ? (
          <button
            type="button"
            className={`ov-eye-mini ${hideNames ? 'active' : ''}`}
            onClick={onEye}
            title={hideNames ? '显示项目名称' : '隐藏项目名称（总览所有卡片同步）'}
            aria-label={hideNames ? '显示项目名称' : '隐藏项目名称'}
            aria-pressed={!!hideNames}
          >
            {hideNames ? <EyeOff size={14} strokeWidth={2} /> : <Eye size={14} strokeWidth={2} />}
          </button>
        ) : null}
      </div>
    </div>
  );
}

/** 隐藏项目名称时使用的代称：项目 A / 项目 B / … */
function projectAlias(index: number): string {
  return index < 26 ? `项目 ${String.fromCharCode(65 + index)}` : `项目 ${index + 1}`;
}

const HIDE_NAMES_KEY = 'orderly.overview.hideNames';

export default function Overview() {
  const setModule = useStore((s) => s.setModule);
  const openProject = useStore((s) => s.openProject);
  const requestProjectView = useStore((s) => s.requestProjectView);

  const [data, setData] = useState<RawData | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [checking, setChecking] = useState<Set<string>>(new Set());
  const [hideNames, setHideNames] = useState<boolean>(() => {
    try {
      return localStorage.getItem(HIDE_NAMES_KEY) === '1';
    } catch {
      return false;
    }
  });
  const toggleHideNames = () => {
    setHideNames((v) => {
      const next = !v;
      try {
        localStorage.setItem(HIDE_NAMES_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  };
  const aliveRef = useRef(true);

  const load = useCallback(async (silent = false) => {
    if (silent) setRefreshing(true);
    else setLoading(true);
    try {
      const projects = await api.listProjects();
      const [todos, library, kb, boards] = await Promise.all([api.listTodos(), api.getLibrary(), api.getKb(), api.brainstormList()]);
      const entries = await Promise.all(
        projects.map(async (p) => {
          const [reports, gantt, reviews] = await Promise.all([api.listReports(p.id), api.ganttList(p.id), api.listReviews(p.id)]);
          return [p.id, { reports, gantt, reviews }] as const;
        }),
      );
      if (!aliveRef.current) return;
      const next: RawData = { projects, todos, library, kb, boards, reports: {}, gantt: {}, reviews: {} };
      for (const [id, v] of entries) {
        next.reports[id] = v.reports;
        next.gantt[id] = v.gantt;
        next.reviews[id] = v.reviews;
      }
      setData(next);
      // 同步到全局 store，其它模块切换过去时直接是最新的项目列表
      useStore.setState({ projects });
    } catch (e) {
      if (aliveRef.current) useStore.getState().showToast(`加载总览失败：${String(e)}`);
    } finally {
      if (aliveRef.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    aliveRef.current = true;
    void load();
    const onRefresh = () => void load(true);
    window.addEventListener('orderly:refresh', onRefresh);
    return () => {
      aliveRef.current = false;
      window.removeEventListener('orderly:refresh', onRefresh);
    };
  }, [load]);

  const today = todayYmd();
  const thisMonday = mondayYmd(today);
  const tomorrow = addDaysYmd(today, 1);
  const horizon = addDaysYmd(today, 14);

  const derived = useMemo(() => {
    if (!data) return null;
    const { projects, todos } = data;
    const archived = projects.filter((p) => /归档|结清/.test(p.status)).length;
    const active = projects.length - archived;
    const avgProgress = projects.length ? Math.round(projects.reduce((a, p) => a + (p.progress || 0), 0) / projects.length) : 0;
    const best = projects.length ? [...projects].sort((a, b) => (b.progress || 0) - (a.progress || 0))[0] : null;
    const projectName = new Map(projects.map((p) => [p.id, p.name]));

    // ---- 待办 ----
    const openTodos = todos
      .filter((t) => !t.done)
      .sort((a, b) => (a.dueDate || '9999-99-99').localeCompare(b.dueDate || '9999-99-99') || a.createdAt.localeCompare(b.createdAt));
    const overdueTodos = openTodos.filter((t) => t.dueDate && t.dueDate < today).length;
    const dueTodayTodos = openTodos.filter((t) => t.dueDate === today).length;
    const doneTodos = todos.length - openTodos.length;

    // ---- 汇报打卡 / 趋势数据 ----
    const todayDaily = new Set<string>();
    const weekWeekly = new Set<string>();
    const dailyByDate: Record<string, number> = {};
    for (const p of projects) {
      for (const r of data.reports[p.id] ?? []) {
        if (r.kind === 'daily') {
          dailyByDate[r.reportDate] = (dailyByDate[r.reportDate] ?? 0) + 1;
          if (r.reportDate === today) todayDaily.add(p.id);
        } else if (r.kind === 'weekly' && r.reportDate === thisMonday) {
          weekWeekly.add(p.id);
        }
      }
    }
    const trend = Array.from({ length: 7 }, (_, i) => {
      const date = addDaysYmd(today, i - 6);
      return {
        date,
        weekday: i === 6 ? '今天' : weekdayLabel(date).replace('周', ''),
        md: mdShort(date),
        reports: dailyByDate[date] ?? 0,
        todos: todos.filter((t) => t.done && (t.completedAt || '').slice(0, 10) === date).length,
      };
    });
    const trendMax = Math.max(1, ...trend.map((d) => Math.max(d.reports, d.todos)));
    const trendReports = trend.reduce((a, d) => a + d.reports, 0);
    const trendTodos = trend.reduce((a, d) => a + d.todos, 0);

    // ---- 甘特排期 ----
    let totalTasks = 0;
    let milestones = 0;
    let activeTasks = 0;
    let overdueTasks = 0;
    const schedule: ScheduleItem[] = [];
    for (const p of projects) {
      for (const t of data.gantt[p.id] ?? []) {
        totalTasks += 1;
        if (t.isMilestone) milestones += 1;
        const sDay = t.startDate;
        const eDay = t.endDate || t.startDate;
        if (t.isMilestone) {
          if (sDay >= today && sDay <= horizon) {
            schedule.push({
              key: `${p.id}:${t.id}:ms`,
              project: p,
              title: t.title,
              date: sDay,
              dateLabel: schedDateLabel(sDay, today, tomorrow),
              kind: 'milestone',
              kindLabel: '里程碑',
              owner: t.owner,
              progress: 0,
            });
          }
          continue;
        }
        const done = t.progress >= 100;
        if (!done && eDay >= today && sDay <= today) activeTasks += 1;
        if (!done && eDay < today) {
          overdueTasks += 1;
          schedule.push({
            key: `${p.id}:${t.id}:over`,
            project: p,
            title: t.title,
            date: eDay,
            dateLabel: `逾期 ${Math.max(1, -dayDiff(eDay, today))} 天`,
            kind: 'overdue',
            kindLabel: '已逾期',
            owner: t.owner,
            progress: t.progress,
          });
          continue;
        }
        if (done) continue;
        if (sDay >= today && sDay <= horizon) {
          schedule.push({
            key: `${p.id}:${t.id}:st`,
            project: p,
            title: t.title,
            date: sDay,
            dateLabel: sDay === today ? '今天开始' : `${mdShort(sDay)} 开始`,
            kind: 'start',
            kindLabel: '开始',
            owner: t.owner,
            progress: t.progress,
          });
        }
        if (eDay > today && eDay <= horizon) {
          schedule.push({
            key: `${p.id}:${t.id}:en`,
            project: p,
            title: t.title,
            date: eDay,
            dateLabel: `${mdShort(eDay)} 截止`,
            kind: 'end',
            kindLabel: '截止',
            owner: t.owner,
            progress: t.progress,
          });
        }
      }
    }
    schedule.sort((a, b) => a.date.localeCompare(b.date));
    const upcomingCount = schedule.filter((x) => x.kind !== 'overdue').length;

    // ---- 评审记录 ----
    const allReviews: { review: Review; project: Project }[] = [];
    for (const p of projects) {
      for (const r of data.reviews[p.id] ?? []) allReviews.push({ review: r, project: p });
    }
    allReviews.sort(
      (a, b) => b.review.reviewDate.localeCompare(a.review.reviewDate) || b.review.createdAt.localeCompare(a.review.createdAt),
    );

    const aliasOf = new Map(projects.map((p, i) => [p.id, projectAlias(i)]));

    return {
      projects,
      projectName,
      aliasOf,
      archived,
      active,
      avgProgress,
      best,
      openTodos,
      overdueTodos,
      dueTodayTodos,
      doneTodos,
      todayDaily,
      weekWeekly,
      trend,
      trendMax,
      trendReports,
      trendTodos,
      totalTasks,
      milestones,
      activeTasks,
      overdueTasks,
      schedule,
      upcomingCount,
      reviews: allReviews,
      libraryItems: data.library.items.length,
      libraryTypes: data.library.types.length,
      kbPages: data.kb.length,
      boards: data.boards.length,
    };
  }, [data, today, thisMonday, tomorrow, horizon]);

  const toggleTodo = async (t: Todo) => {
    if (checking.has(t.id)) return;
    setChecking((prev) => new Set(prev).add(t.id));
    try {
      await api.toggleTodo(t.id, true);
      await new Promise((r) => setTimeout(r, 420));
      await load(true);
    } catch (e) {
      useStore.getState().showToast(`更新待办失败：${String(e)}`);
    } finally {
      setChecking((prev) => {
        const next = new Set(prev);
        next.delete(t.id);
        return next;
      });
    }
  };

  const goProject = (p: Project, view: 'map' | 'reviews' | 'reports' = 'map', reportKind?: 'daily' | 'weekly') => {
    if (view === 'map') {
      setModule('projects');
    } else {
      requestProjectView({ projectId: p.id, view, reportKind });
    }
    void openProject(p.id);
  };

  const newProject = () => useStore.getState().requestNewProject();

  if (loading && !data) {
    return (
      <div className="ov-page">
        <div className="ov-aurora" aria-hidden="true">
          <i className="ov-blob b1" />
          <i className="ov-blob b2" />
          <i className="ov-blob b3" />
        </div>
        <div className="ov-loading">
          <div className="spinner dark" /> 正在汇总本机项目数据…
        </div>
      </div>
    );
  }

  if (!derived) {
    return (
      <div className="ov-page">
        <div className="ov-aurora" aria-hidden="true">
          <i className="ov-blob b1" />
          <i className="ov-blob b2" />
          <i className="ov-blob b3" />
        </div>
        <div className="ov-loading">
          <CircleAlert size={18} strokeWidth={2} /> 暂时没有读到数据
          <button className="btn ghost small" onClick={() => void load()}>
            重新加载
          </button>
        </div>
      </div>
    );
  }

  const d = derived;
  const totalProjects = d.projects.length;
  const todayFull = `${today.slice(0, 4)} 年 ${Number(today.slice(5, 7))} 月 ${Number(today.slice(8, 10))} 日 ${weekdayLabel(today)}`;
  const schedHasFoot = d.upcomingCount > 5 || d.overdueTasks > 0;
  const schedShown = d.schedule.slice(0, schedHasFoot ? 4 : 5);
  /** 隐藏项目名称时改用「项目 A / 项目 B…」代称（投屏 / 录屏演示时保护项目名） */
  const nameOf = (p: Project): string => (hideNames ? d.aliasOf.get(p.id) ?? '项目' : p.name);

  const kpis: {
    key: string;
    tone: string;
    icon: React.ReactNode;
    label: string;
    value: React.ReactNode;
    sub: string;
    ring?: number;
    alert?: boolean;
  }[] = [
    {
      key: 'projects',
      tone: 'blue',
      icon: <FolderKanban size={19} strokeWidth={1.9} />,
      label: '全部项目',
      value: <CountUp value={d.projects.length} />,
      sub: `进行中 ${d.active} · 已归档 ${d.archived}`,
    },
    {
      key: 'progress',
      tone: 'purple',
      icon: <TrendingUp size={19} strokeWidth={1.9} />,
      label: '平均进度',
      value: (
        <>
          <CountUp value={d.avgProgress} />
          <em>%</em>
        </>
      ),
      sub: d.best ? `最高 ${clampPct(d.best.progress)}%` : '暂无项目',
      ring: d.avgProgress,
    },
    {
      key: 'todos',
      tone: 'orange',
      icon: <ListTodo size={19} strokeWidth={1.9} />,
      label: '未完成待办',
      value: <CountUp value={d.openTodos.length} />,
      sub:
        d.openTodos.length === 0
          ? d.doneTodos > 0
            ? `全部完成，共 ${d.doneTodos} 条`
            : '还没有待办'
          : `逾期 ${d.overdueTodos} · 今日到期 ${d.dueTodayTodos}`,
      alert: d.overdueTodos > 0,
    },
    {
      key: 'reports',
      tone: 'green',
      icon: <NotebookPen size={19} strokeWidth={1.9} />,
      label: '汇报打卡',
      value:
        totalProjects === 0 ? (
          '—'
        ) : (
          <>
            <CountUp value={d.todayDaily.size} />
            <em>/{totalProjects}</em>
          </>
        ),
      sub: totalProjects === 0 ? '新建项目后开始记录' : `本周周报已写 ${d.weekWeekly.size}/${totalProjects}`,
    },
    {
      key: 'gantt',
      tone: 'teal',
      icon: <ChartGantt size={19} strokeWidth={1.9} />,
      label: '排期任务',
      value: <CountUp value={d.totalTasks} />,
      sub: `进行中 ${d.activeTasks} · 里程碑 ${d.milestones}${d.overdueTasks > 0 ? ` · 逾期 ${d.overdueTasks}` : ''}`,
      alert: d.overdueTasks > 0,
    },
  ];

  const modules: {
    key: string;
    label: string;
    tone: string;
    icon: React.ReactNode;
    count: number;
    unit: string;
    sub: string;
    onClick: () => void;
  }[] = [
    {
      key: 'brainstorm',
      label: '头脑风暴',
      tone: 'purple',
      icon: <BrainCircuit size={19} strokeWidth={1.9} />,
      count: d.boards,
      unit: '张画布',
      sub: '便签 · 导图 · 画笔',
      onClick: () => setModule('brainstorm'),
    },
    {
      key: 'gantt',
      label: '甘特图',
      tone: 'blue',
      icon: <ChartGantt size={19} strokeWidth={1.9} />,
      count: d.totalTasks,
      unit: '个任务',
      sub: `${d.milestones} 个里程碑 · 逾期 ${d.overdueTasks}`,
      onClick: () => setModule('gantt'),
    },
    {
      key: 'todos',
      label: '待办',
      tone: 'orange',
      icon: <ListTodo size={19} strokeWidth={1.9} />,
      count: d.openTodos.length,
      unit: '条未完成',
      sub: `已完成 ${d.doneTodos} 条`,
      onClick: () => setModule('todos'),
    },
    {
      key: 'knowledge',
      label: '知识库',
      tone: 'green',
      icon: <BookOpen size={19} strokeWidth={1.9} />,
      count: d.kbPages,
      unit: '篇页面',
      sub: 'Markdown · 历史版本',
      onClick: () => setModule('knowledge'),
    },
    {
      key: 'library',
      label: '资料库',
      tone: 'pink',
      icon: <Library size={19} strokeWidth={1.9} />,
      count: d.libraryItems,
      unit: '份资料',
      sub: `${d.libraryTypes} 个类型`,
      onClick: () => setModule('library'),
    },
    {
      key: 'reviews',
      label: '评审记录',
      tone: 'teal',
      icon: <ClipboardCheck size={19} strokeWidth={1.9} />,
      count: d.reviews.length,
      unit: '条记录',
      sub: d.reviews[0] ? `最近：${d.reviews[0].review.reviewDate}` : '按项目记录评审',
      onClick: () => {
        const target = d.reviews[0]?.project ?? d.projects[0];
        if (target) goProject(target, 'reviews');
        else setModule('projects');
      },
    },
  ];

  return (
    <div className="ov-page">
      <div className="ov-aurora" aria-hidden="true">
        <i className="ov-blob b1" />
        <i className="ov-blob b2" />
        <i className="ov-blob b3" />
      </div>

      <div className="ov-inner">
        <header className="ov-head" style={{ ['--i' as string]: 0 }}>
          <div className="ov-head-main">
            <div className="ov-kicker">
              <Sparkles size={13} strokeWidth={2} /> OVERVIEW · 本地总览
            </div>
            <h1>
              {greetingText()}，这是你的<span className="ov-grad-text">项目总览</span>
            </h1>
            <p className="ov-sub">
              {todayFull} · {totalProjects} 个项目 · {d.openTodos.length} 条待办未完成 · 全部数据只保存在本机
            </p>
          </div>
          <div className="ov-head-actions">
            <button
              type="button"
              className={`ov-eye-btn ${hideNames ? 'active' : ''}`}
              onClick={toggleHideNames}
              title={hideNames ? '显示项目名称' : '隐藏项目名称：把总览里的项目名替换为「项目 A / 项目 B…」，适合投屏 / 录屏'}
              aria-pressed={hideNames}
            >
              {hideNames ? <EyeOff size={15} strokeWidth={2} /> : <Eye size={15} strokeWidth={2} />}
              <span>{hideNames ? '已隐藏项目名称' : '隐藏项目名称'}</span>
            </button>
            <button type="button" className="btn ov-ghost-btn" onClick={() => void load(true)} disabled={refreshing} title="刷新总览（Ctrl + R）">
              <RefreshCw size={15} strokeWidth={2} className={refreshing ? 'spin' : ''} /> 刷新
            </button>
            <button type="button" className="btn primary ov-new-btn" onClick={newProject}>
              <Plus size={16} strokeWidth={2.4} /> 新建项目
            </button>
          </div>
        </header>

        <section className="ov-kpis">
          {kpis.map((k, i) => (
            <div
              key={k.key}
              className={`ov-kpi ov-glass ov-tone ${k.tone} ${k.alert ? 'is-alert' : ''}`}
              style={{ ['--i' as string]: i + 1 }}
            >
              <span className="ov-kpi-ico">{k.icon}</span>
              <div className="ov-kpi-main">
                <span className="ov-kpi-label">{k.label}</span>
                <span className="ov-kpi-value">{k.value}</span>
                <span className="ov-kpi-sub" title={k.sub}>
                  {k.sub}
                </span>
              </div>
              {typeof k.ring === 'number' ? (
                <svg className="ov-ring" viewBox="0 0 44 44" aria-hidden="true">
                  <circle className="ov-ring-bg" cx="22" cy="22" r="18" />
                  <circle
                    className="ov-ring-fg"
                    cx="22"
                    cy="22"
                    r="18"
                    style={{ strokeDasharray: 113.1, strokeDashoffset: 113.1 * (1 - clampPct(k.ring) / 100) }}
                  />
                </svg>
              ) : null}
            </div>
          ))}
        </section>

        <section className="ov-grid">
          {/* 项目进度 */}
          <div className="ov-cell span-7" style={{ ['--i' as string]: 6 }}>
            <section className="ov-card ov-glass">
              <CardHead
                icon={<FolderKanban size={16} strokeWidth={2} />}
                title="项目进度"
                extra={
                  <>
                    <span className="ov-count-pill">{d.active}</span> 进行中
                  </>
                }
                eye
                hideNames={hideNames}
                onEye={toggleHideNames}
              />
              {d.projects.length === 0 ? (
                <div className="ov-empty">
                  <div className="ov-empty-ico">
                    <FolderKanban size={22} strokeWidth={1.7} />
                  </div>
                  <b>还没有项目</b>
                  <p>新建一个软件项目，关联项目文件夹后，思维导图、甘特图、评审与汇报都会汇总到这里。</p>
                  <button type="button" className="btn primary small" onClick={newProject}>
                    <Plus size={14} strokeWidth={2.4} /> 新建第一个项目
                  </button>
                </div>
              ) : (
                <div className="ov-projects-list">
                  {d.projects.map((p, idx) => {
                    const preset = presetOf(p.industry);
                    const pct = clampPct(p.progress);
                    return (
                      <button
                        key={p.id}
                        type="button"
                        className="ov-proj-row"
                        style={{ ['--pc' as string]: p.color || preset.color || '#007aff', ['--d' as string]: `${idx * 65}ms` }}
                        onClick={() => goProject(p)}
                        title={`打开项目「${nameOf(p)}」`}
                      >
                        <span className="ov-proj-bullet" />
                        <span className="ov-proj-main">
                          <span className="ov-proj-top">
                            <b>{nameOf(p)}</b>
                            <em className="ov-proj-stage">{p.status || '未设置状态'}</em>
                          </span>
                          <span className="ov-proj-meta">
                            {preset.label} · {p.stage || preset.stages[0]} · {p.folders.length} 个文件夹 · 更新于 {formatUpdated(p.updatedAt) || '—'}
                          </span>
                          <span className="ov-pbar">
                            <i style={{ width: `${Math.max(2, pct)}%` }} />
                          </span>
                        </span>
                        <span className="ov-proj-pct">{pct}%</span>
                        <ChevronRight size={16} strokeWidth={2} className="ov-proj-arrow" />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          </div>

          {/* 日报周报打卡 */}
          <div className="ov-cell span-5" style={{ ['--i' as string]: 7 }}>
            <section className="ov-card ov-glass">
              <CardHead
                icon={<NotebookPen size={16} strokeWidth={2} />}
                title="日报周报打卡"
                extra={
                  totalProjects > 0 ? (
                    <>
                      今日日报 <span className="ov-count-pill">{d.todayDaily.size}/{totalProjects}</span>
                    </>
                  ) : null
                }
                eye
                hideNames={hideNames}
                onEye={toggleHideNames}
              />
              {d.projects.length === 0 ? (
                <div className="ov-empty">
                  <div className="ov-empty-ico">
                    <NotebookPen size={22} strokeWidth={1.7} />
                  </div>
                  <b>还没有可以打卡的项目</b>
                  <p>新建项目后，这里会显示每个项目今日日报、本周周报的填写情况，点一下就能去写或补写。</p>
                </div>
              ) : (
                <div className="ov-check-list">
                  {d.projects.map((p) => {
                    const hasDaily = d.todayDaily.has(p.id);
                    const hasWeekly = d.weekWeekly.has(p.id);
                    return (
                      <div key={p.id} className="ov-check-row" style={{ ['--pc' as string]: p.color || '#007aff' }}>
                        <button type="button" className="ov-check-name" onClick={() => goProject(p, 'reports')} title={`打开「${nameOf(p)}」的日报周报`}>
                          <i />
                          <span>{nameOf(p)}</span>
                        </button>
                        <div className="ov-check-pills">
                          <button
                            type="button"
                            className={`ov-pill ${hasDaily ? 'done' : ''}`}
                            onClick={() => goProject(p, 'reports', 'daily')}
                            title={hasDaily ? '今日日报已写，点击查看' : '今日日报还没写，点击去写'}
                          >
                            {hasDaily ? <Check size={12} strokeWidth={2.6} /> : <SquarePen size={12} strokeWidth={2} />}
                            今日日报{hasDaily ? '已写' : '未写'}
                          </button>
                          <button
                            type="button"
                            className={`ov-pill ${hasWeekly ? 'done' : ''}`}
                            onClick={() => goProject(p, 'reports', 'weekly')}
                            title={hasWeekly ? '本周周报已写，点击查看' : '本周周报还没写，点击去写'}
                          >
                            {hasWeekly ? <Check size={12} strokeWidth={2.6} /> : <SquarePen size={12} strokeWidth={2} />}
                            本周周报{hasWeekly ? '已写' : '未写'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
              <div className="ov-card-foot">
                点未写的标签直接去写；想补之前的，进入项目「日报周报」→「补写往日 / 往期」
              </div>
            </section>
          </div>

          {/* 待办提醒 */}
          <div className="ov-cell span-5" style={{ ['--i' as string]: 8 }}>
            <section className="ov-card ov-glass">
              <CardHead
                icon={<ListTodo size={16} strokeWidth={2} />}
                title="待办提醒"
                extra={
                  <button type="button" className="ov-link-btn" onClick={() => setModule('todos')}>
                    全部待办 <ArrowUpRight size={13} strokeWidth={2.2} />
                  </button>
                }
                eye
                hideNames={hideNames}
                onEye={toggleHideNames}
              />
              {d.openTodos.length === 0 ? (
                <div className="ov-empty ov-empty-slim">
                  <div className="ov-empty-ico ok">
                    <Check size={22} strokeWidth={2.2} />
                  </div>
                  <b>{d.doneTodos > 0 ? '待办全部完成' : '还没有待办'}</b>
                  <p>{d.doneTodos > 0 ? `已经完成 ${d.doneTodos} 条，去待办里添加新的计划吧。` : '把接下来要做的事记成待办，到期和逾期会在这里提醒你。'}</p>
                  <button type="button" className="btn ghost small" onClick={() => setModule('todos')}>
                    <Plus size={14} strokeWidth={2.2} /> 去添加待办
                  </button>
                </div>
              ) : (
                <div className="ov-todo-list">
                  {d.openTodos.slice(0, 4).map((t) => {
                    const isChecking = checking.has(t.id);
                    const diff = t.dueDate ? dayDiff(today, t.dueDate) : null;
                    let dueLabel = '';
                    let dueTone = '';
                    if (diff !== null) {
                      if (diff < 0) {
                        dueLabel = `逾期 ${-diff} 天`;
                        dueTone = 'overdue';
                      } else if (diff === 0) {
                        dueLabel = '今天到期';
                        dueTone = 'today';
                      } else if (diff === 1) {
                        dueLabel = '明天到期';
                        dueTone = 'soon';
                      } else {
                        dueLabel = `${mdShort(t.dueDate)} 到期`;
                      }
                    }
                    const pname = t.projectId
                      ? hideNames
                        ? d.aliasOf.get(t.projectId) ?? '项目'
                        : d.projectName.get(t.projectId)
                      : undefined;
                    return (
                      <div key={t.id} className={`ov-todo-row ${isChecking ? 'is-checking' : ''}`}>
                        <button
                          type="button"
                          className="ov-todo-check"
                          onClick={() => void toggleTodo(t)}
                          aria-label={`完成待办：${t.title}`}
                          title="标记完成"
                          disabled={isChecking}
                        >
                          <Check size={12} strokeWidth={3} />
                        </button>
                        <span className="ov-todo-main">
                          <span className="ov-todo-title">{t.title}</span>
                          <span className="ov-todo-meta">{[pname, t.owner ? `负责人：${t.owner}` : ''].filter(Boolean).join(' · ') || '无关联项目'}</span>
                        </span>
                        {dueLabel ? <span className={`ov-due ${dueTone}`}>{dueLabel}</span> : null}
                      </div>
                    );
                  })}
                  {d.openTodos.length > 4 ? (
                    <button type="button" className="ov-more-link" onClick={() => setModule('todos')}>
                      还有 {d.openTodos.length - 4} 条待办，查看全部 →
                    </button>
                  ) : null}
                </div>
              )}
            </section>
          </div>

          {/* 近期排期 */}
          <div className="ov-cell span-4" style={{ ['--i' as string]: 9 }}>
            <section className="ov-card ov-glass">
              <CardHead
                icon={<ChartGantt size={16} strokeWidth={2} />}
                title="近期排期"
                extra={
                  <button type="button" className="ov-link-btn" onClick={() => setModule('gantt')}>
                    甘特图 <ArrowUpRight size={13} strokeWidth={2.2} />
                  </button>
                }
                eye
                hideNames={hideNames}
                onEye={toggleHideNames}
              />
              {d.schedule.length === 0 ? (
                <div className="ov-empty ov-empty-slim">
                  <div className="ov-empty-ico">
                    <CalendarClock size={22} strokeWidth={1.7} />
                  </div>
                  <b>近期没有排期</b>
                  <p>未来 14 天没有要开始或截止的任务；去甘特图给项目排个期吧。</p>
                  <button type="button" className="btn ghost small" onClick={() => setModule('gantt')}>
                    打开甘特图
                  </button>
                </div>
              ) : (
                <>
                <div className="ov-sched-list">
                  {schedShown.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      className={`ov-sched-row kind-${item.kind}`}
                      onClick={() => setModule('gantt')}
                      title={`${nameOf(item.project)} · ${item.title}`}
                    >
                      <span className="ov-sched-ico">
                        {item.kind === 'overdue' ? (
                          <CircleAlert size={15} strokeWidth={2} />
                        ) : item.kind === 'milestone' ? (
                          <Flag size={15} strokeWidth={2} />
                        ) : item.kind === 'start' ? (
                          <CalendarClock size={15} strokeWidth={2} />
                        ) : (
                          <CalendarCheck size={15} strokeWidth={2} />
                        )}
                      </span>
                      <span className="ov-sched-main">
                        <span className="ov-sched-title">{item.title}</span>
                        <span className="ov-sched-meta">
                          <i style={{ background: item.project.color || '#007aff' }} />
                          {item.kindLabel} · {nameOf(item.project)}
                          {item.owner ? ` · ${item.owner}` : ''}
                        </span>
                      </span>
                      <span className="ov-sched-date">{item.dateLabel}</span>
                    </button>
                  ))}
                </div>
                {schedHasFoot ? (
                  <div className="ov-card-foot ov-foot-inline">
                    {d.overdueTasks > 0 ? <span className="ov-warn-text">有 {d.overdueTasks} 个任务已逾期</span> : null}
                    {d.upcomingCount > 5 ? <span>未来 14 天共 {d.upcomingCount} 项排期</span> : null}
                  </div>
                ) : null}
                </>
              )}
            </section>
          </div>

          {/* 最近评审 */}
          <div className="ov-cell span-3" style={{ ['--i' as string]: 10 }}>
            <section className="ov-card ov-glass">
              <CardHead
                icon={<ClipboardCheck size={16} strokeWidth={2} />}
                title="最近评审"
                extra={<span className="ov-count-pill">{d.reviews.length}</span>}
                eye
                hideNames={hideNames}
                onEye={toggleHideNames}
              />
              {d.reviews.length === 0 ? (
                <div className="ov-empty ov-empty-slim">
                  <div className="ov-empty-ico">
                    <ClipboardCheck size={22} strokeWidth={1.7} />
                  </div>
                  <b>暂无评审记录</b>
                  <p>进入项目「评审记录」页签，记录需求、设计、测试、发布评审的结论与跟进事项。</p>
                  {d.projects[0] ? (
                    <button type="button" className="btn ghost small" onClick={() => goProject(d.projects[0], 'reviews')}>
                      去记录评审
                    </button>
                  ) : null}
                </div>
              ) : (
                <div className="ov-review-list">
                  {d.reviews.slice(0, 4).map(({ review: r, project: p }) => (
                    <button key={r.id} type="button" className="ov-review-row" onClick={() => goProject(p, 'reviews')} title={`打开「${nameOf(p)}」的评审记录`}>
                      <span className="ov-review-top">
                        <span className={`ov-res-chip ${resultTone(r.result)}`}>{r.result || '待定'}</span>
                        <span className="ov-review-date">{r.reviewDate}</span>
                      </span>
                      <span className="ov-review-title">{r.title}</span>
                      <span className="ov-review-meta">
                        {r.kind || '评审'} · {nameOf(p)}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* 近 7 天趋势 */}
          <div className="ov-cell span-5" style={{ ['--i' as string]: 11 }}>
            <section className="ov-card ov-glass">
              <CardHead
                icon={<TrendingUp size={16} strokeWidth={2} />}
                title="近 7 天工作趋势"
                extra={
                  <span className="ov-legend">
                    <span>
                      <i className="dot todo" /> 完成待办 {d.trendTodos}
                    </span>
                    <span>
                      <i className="dot daily" /> 写日报 {d.trendReports}
                    </span>
                  </span>
                }
              />
              <div className="ov-chart" role="img" aria-label="近 7 天完成待办与写日报数量柱状图">
                {d.trend.map((day, i) => (
                  <div
                    key={day.date}
                    className={`ov-col ${i === 6 ? 'is-today' : ''}`}
                    title={`${day.date}：完成待办 ${day.todos} 条，写日报 ${day.reports} 篇`}
                  >
                    <span className="ov-col-vals">
                      {day.todos > 0 ? <b className="todo">{day.todos}</b> : null}
                      {day.reports > 0 ? <b className="daily">{day.reports}</b> : null}
                    </span>
                    <div className="ov-bars">
                      <i
                        className="bar todo"
                        style={{
                          height: `${(day.todos / d.trendMax) * 100}%`,
                          minHeight: day.todos > 0 ? 7 : 0,
                          ['--d' as string]: `${i * 55}ms`,
                        }}
                      />
                      <i
                        className="bar daily"
                        style={{
                          height: `${(day.reports / d.trendMax) * 100}%`,
                          minHeight: day.reports > 0 ? 7 : 0,
                          ['--d' as string]: `${i * 55 + 35}ms`,
                        }}
                      />
                    </div>
                    <span className="ov-col-label">{day.weekday}</span>
                    <span className="ov-col-date">{day.md}</span>
                  </div>
                ))}
              </div>
              {d.trendTodos === 0 && d.trendReports === 0 ? <div className="ov-card-foot">最近 7 天还没有完成待办或写日报，从今天开始记录吧。</div> : null}
            </section>
          </div>

          {/* 模块入口 */}
          <div className="ov-cell span-7" style={{ ['--i' as string]: 12 }}>
            <section className="ov-card ov-glass">
              <CardHead icon={<Sparkles size={16} strokeWidth={2} />} title="模块入口" extra="点击直达" />
              <div className="ov-mod-grid">
                {modules.map((m, i) => (
                  <button
                    key={m.key}
                    type="button"
                    className={`ov-mod-tile ov-tone ${m.tone}`}
                    style={{ ['--i' as string]: i }}
                    onClick={m.onClick}
                  >
                    <span className="ov-mod-ico">{m.icon}</span>
                    <span className="ov-mod-text">
                      <b>{m.label}</b>
                      <span className="ov-mod-num">
                        <CountUp value={m.count} />
                        <small>{m.unit}</small>
                      </span>
                      <small className="ov-mod-sub">{m.sub}</small>
                    </span>
                    <ArrowUpRight size={15} strokeWidth={2.2} className="ov-mod-arrow" />
                  </button>
                ))}
              </div>
            </section>
          </div>
        </section>
      </div>
    </div>
  );
}
