import { useEffect, useMemo, useRef, useState } from 'react';
import { Check, ChevronLeft, ChevronRight, ListChecks, Plus, X } from 'lucide-react';
import { api, type Todo } from '../api';
import { useStore } from '../store';
import { formatUpdated } from '../lib/format';

const pad2 = (n: number) => String(n).padStart(2, '0');
const ymd = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;

function addDaysStr(base: string, days: number): string {
  const [y, m, d] = base.split('-').map(Number);
  return ymd(new Date(y, m - 1, d + days));
}

const TODAY = ymd(new Date());
const WEEK_END = addDaysStr(TODAY, 7);

type FilterKey = 'open' | 'today' | 'overdue' | 'done' | 'all';

const FILTERS: { key: FilterKey; label: string }[] = [
  { key: 'open', label: '进行中' },
  { key: 'today', label: '今天到期' },
  { key: 'overdue', label: '已逾期' },
  { key: 'done', label: '已完成' },
  { key: 'all', label: '全部' },
];

function isOverdue(t: Todo): boolean {
  return !t.done && !!t.dueDate && t.dueDate < TODAY;
}

export default function Todos() {
  const showToast = useStore((s) => s.showToast);
  const projects = useStore((s) => s.projects);
  const openProject = useStore((s) => s.openProject);

  const [todos, setTodos] = useState<Todo[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterKey>('open');
  const [projectFilter, setProjectFilter] = useState('all');
  const [dayFilter, setDayFilter] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [due, setDue] = useState(TODAY);
  const [owner, setOwner] = useState('');
  const [projectId, setProjectId] = useState('');
  const [adding, setAdding] = useState(false);

  const now = new Date();
  const [calCursor, setCalCursor] = useState({ y: now.getFullYear(), m: now.getMonth() });

  const addInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const reload = () =>
      api
        .listTodos()
        .then((list) => {
          setTodos(list);
          setLoading(false);
        })
        .catch((e) => {
          setLoading(false);
          showToast(`加载待办失败：${String(e)}`);
        });
    reload();
    const onFocus = () => addInputRef.current?.focus();
    window.addEventListener('orderly:focus-search', onFocus);
    window.addEventListener('orderly:refresh', reload);
    return () => {
      window.removeEventListener('orderly:focus-search', onFocus);
      window.removeEventListener('orderly:refresh', reload);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // reset quick-add date when the calendar day filter changes
  useEffect(() => {
    if (dayFilter) {
      setDue(dayFilter);
      const [y, m] = dayFilter.split('-').map(Number);
      setCalCursor({ y, m: m - 1 });
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dayFilter]);

  const projectOf = (id: string) => projects.find((p) => p.id === id) ?? null;

  const counts = useMemo(() => {
    const open = todos.filter((t) => !t.done).length;
    const today = todos.filter((t) => !t.done && t.dueDate === TODAY).length;
    const overdue = todos.filter(isOverdue).length;
    const done = todos.filter((t) => t.done).length;
    const week = todos.filter((t) => !t.done && t.dueDate > TODAY && t.dueDate <= WEEK_END).length;
    return { open, today, overdue, done, week, all: todos.length };
  }, [todos]);

  const add = async () => {
    const text = title.trim();
    if (!text || adding) return;
    setAdding(true);
    try {
      const t = await api.createTodo(text, owner, due || dayFilter || '', projectId, '');
      setTodos((prev) => [t, ...prev]);
      setTitle('');
      setOwner('');
      showToast('已添加待办');
    } catch (e) {
      showToast(`添加失败：${String(e)}`);
    } finally {
      setAdding(false);
    }
  };

  const toggle = async (t: Todo) => {
    try {
      const updated = await api.toggleTodo(t.id, !t.done);
      setTodos((prev) => prev.map((x) => (x.id === t.id ? updated : x)));
    } catch (e) {
      showToast(`操作失败：${String(e)}`);
    }
  };

  const remove = async (t: Todo) => {
    try {
      await api.deleteTodo(t.id);
      setTodos((prev) => prev.filter((x) => x.id !== t.id));
      showToast('已删除待办');
    } catch (e) {
      showToast(`删除失败：${String(e)}`);
    }
  };

  // ---- visibility ----
  const baseFiltered = useMemo(() => {
    return todos.filter((t) => (projectFilter === 'all' ? true : t.projectId === projectFilter));
  }, [todos, projectFilter]);

  const visible = useMemo(() => {
    if (dayFilter) {
      return baseFiltered.filter((t) => t.dueDate === dayFilter).sort((a, b) => Number(a.done) - Number(b.done));
    }
    return baseFiltered.filter((t) => {
      switch (filter) {
        case 'open':
          return !t.done;
        case 'today':
          return !t.done && t.dueDate === TODAY;
        case 'overdue':
          return isOverdue(t);
        case 'done':
          return t.done;
        default:
          return true;
      }
    });
  }, [baseFiltered, filter, dayFilter]);

  const groups = useMemo(() => {
    const order: { key: string; label: string; tone?: string; items: Todo[] }[] = [
      { key: 'overdue', label: `已逾期 (${counts.overdue})`, tone: 'bad', items: [] },
      { key: 'today', label: `今天到期 (${counts.today})`, tone: 'warn', items: [] },
      { key: 'week', label: '未来 7 天', items: [] },
      { key: 'later', label: '更晚', items: [] },
      { key: 'nodate', label: '无日期', items: [] },
      { key: 'done', label: '已完成', tone: 'ok', items: [] },
    ];
    for (const t of visible) {
      if (t.done) order[5].items.push(t);
      else if (!t.dueDate) order[4].items.push(t);
      else if (t.dueDate < TODAY) order[0].items.push(t);
      else if (t.dueDate === TODAY) order[1].items.push(t);
      else if (t.dueDate <= WEEK_END) order[2].items.push(t);
      else order[3].items.push(t);
    }
    for (const g of order) g.items.sort((a, b) => (a.dueDate || '9999').localeCompare(b.dueDate || '9999'));
    return order.filter((g) => g.items.length > 0);
  }, [visible, counts.overdue, counts.today]);

  // ---- calendar ----
  const calendar = useMemo(() => {
    const first = new Date(calCursor.y, calCursor.m, 1);
    const startOffset = (first.getDay() + 6) % 7; // Monday first
    const cells: { date: string; day: number; inMonth: boolean }[] = [];
    for (let i = 0; i < 42; i++) {
      const d = new Date(calCursor.y, calCursor.m, 1 - startOffset + i);
      cells.push({ date: ymd(d), day: d.getDate(), inMonth: d.getMonth() === calCursor.m });
    }
    return cells;
  }, [calCursor]);

  const dayStats = useMemo(() => {
    const map = new Map<string, { open: number; overdue: number; done: number }>();
    for (const t of todos) {
      if (!t.dueDate) continue;
      const cur = map.get(t.dueDate) ?? { open: 0, overdue: 0, done: 0 };
      if (t.done) cur.done += 1;
      else if (t.dueDate < TODAY) cur.overdue += 1;
      else cur.open += 1;
      map.set(t.dueDate, cur);
    }
    return map;
  }, [todos]);

  const shiftMonth = (delta: number) => {
    setCalCursor((c) => {
      const d = new Date(c.y, c.m + delta, 1);
      return { y: d.getFullYear(), m: d.getMonth() };
    });
  };

  const renderRow = (t: Todo) => {
    const proj = projectOf(t.projectId);
    const overdue = isOverdue(t);
    const isToday = !t.done && t.dueDate === TODAY;
    return (
      <div key={t.id} className={`todo-row ${t.done ? 'done' : ''}`}>
        <button className={`todo-check ${t.done ? 'on' : ''}`} onClick={() => void toggle(t)} title={t.done ? '标记为未完成' : '完成'} aria-label={t.done ? '标记为未完成' : '完成'}>
          {t.done ? <Check size={14} strokeWidth={3} /> : null}
        </button>
        <div className="todo-main">
          <div className="todo-title">{t.title}</div>
          <div className="todo-meta">
            {t.dueDate ? (
              <span className={`todo-due ${overdue ? 'bad' : isToday ? 'warn' : ''}`}>
                {overdue ? '已逾期 · ' : isToday ? '今天 · ' : ''}
                {t.dueDate}
              </span>
            ) : null}
            {proj ? (
              <button
                className="todo-proj"
                style={{ ['--pc' as string]: proj.color }}
                onClick={() => {
                  void openProject(proj.id);
                }}
                title={`打开项目：${proj.name}`}
              >
                {proj.name}
              </button>
            ) : null}
            {t.owner ? <span className="todo-owner">@{t.owner}</span> : null}
            {t.done && t.completedAt ? <span className="todo-doneat">完成于 {formatUpdated(t.completedAt)}</span> : null}
          </div>
        </div>
        <button className="todo-del" onClick={() => void remove(t)} title="删除待办" aria-label="删除待办">
          <X size={12} strokeWidth={2.2} />
        </button>
      </div>
    );
  };

  return (
    <div className="module-page todo-page">
      <header className="module-head">
        <div>
          <h1>待办</h1>
          <p className="module-sub">需求评审、联调、测试、发版、复盘，随手记，也可以挂到项目上 · 今天到期的会排在最前面</p>
        </div>
        <div className="module-actions">
          <div className="todo-stats">
            <span className="ts-item">
              <b>{counts.open}</b> 进行中
            </span>
            <span className="ts-item warn">
              <b>{counts.today}</b> 今天
            </span>
            <span className="ts-item bad">
              <b>{counts.overdue}</b> 逾期
            </span>
            <span className="ts-item ok">
              <b>{counts.done}</b> 已完成
            </span>
          </div>
        </div>
      </header>

      <div className="module-body todo-body">
        <section className="todo-main-col">
          <div className="todo-add">
            <input
              ref={addInputRef}
              className="todo-add-input"
              aria-label="新待办"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter') void add();
              }}
              placeholder="记一条待办，回车添加…（例如：评审支付回调幂等方案）"
            />
            <input className="todo-add-date" type="date" value={due} onChange={(e) => setDue(e.target.value)} title="截止日期" />
            <select className="todo-add-proj" value={projectId} onChange={(e) => setProjectId(e.target.value)} title="关联项目（可选）">
              <option value="">不关联项目</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
            <input className="todo-add-owner" value={owner} onChange={(e) => setOwner(e.target.value)} placeholder="负责人" title="负责人（可选）" />
            <button className="btn primary" onClick={() => void add()} disabled={!title.trim() || adding}>
              <Plus size={15} strokeWidth={2.4} /> 添加
            </button>
          </div>

          <div className="todo-filters">
            {FILTERS.map((f) => (
              <button
                key={f.key}
                className={`filter-chip ${!dayFilter && filter === f.key ? 'active' : ''}`}
                onClick={() => {
                  setDayFilter(null);
                  setFilter(f.key);
                }}
              >
                {f.label}
                <i>{counts[f.key]}</i>
              </button>
            ))}
            <span className="todo-filter-gap" />
            <select className="todo-proj-filter" value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)} title="按项目筛选">
              <option value="all">全部项目</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>

          {dayFilter ? (
            <div className="todo-day-banner">
              <span>
                <b>{dayFilter}</b> 的待办 · {visible.length} 项
              </span>
              <button className="btn tiny ghost" onClick={() => setDayFilter(null)}>
                清除日期筛选
              </button>
            </div>
          ) : null}

          <div className="todo-list">
            {loading ? (
              <div className="todo-empty">
                <div className="spinner dark" /> 正在读取待办…
              </div>
            ) : visible.length === 0 ? (
              <div className="todo-empty">
                <div className="pv-ph-ico">
              <ListChecks size={21} strokeWidth={1.7} />
            </div>
                <h3>{todos.length === 0 ? '还没有待办' : '这里没有待办'}</h3>
                <p>{todos.length === 0 ? '在上面输入一句话，回车就记下来了。' : '换个筛选条件看看，或者新增一条。'}</p>
              </div>
            ) : dayFilter || filter === 'done' ? (
              <div className="todo-group">{visible.map(renderRow)}</div>
            ) : (
              groups.map((g) => (
                <div key={g.key} className="todo-group-wrap">
                  <div className={`todo-group-title ${g.tone ?? ''}`}>
                    {g.label}
                    <span>{g.items.length}</span>
                  </div>
                  <div className="todo-group">{g.items.map(renderRow)}</div>
                </div>
              ))
            )}
          </div>
        </section>

        <aside className="todo-cal">
          <div className="cal-head">
            <button className="icon-btn" onClick={() => shiftMonth(-1)} title="上个月" aria-label="上个月">
              <ChevronLeft size={16} strokeWidth={2.2} />
            </button>
            <div className="cal-title">
              {calCursor.y} 年 {calCursor.m + 1} 月
            </div>
            <button className="icon-btn" onClick={() => shiftMonth(1)} title="下个月" aria-label="下个月">
              <ChevronRight size={16} strokeWidth={2.2} />
            </button>
            <button
              className="btn tiny ghost"
              onClick={() => {
                const d = new Date();
                setCalCursor({ y: d.getFullYear(), m: d.getMonth() });
              }}
            >
              今天
            </button>
          </div>
          <div className="cal-grid cal-weekdays">
            {['一', '二', '三', '四', '五', '六', '日'].map((w) => (
              <span key={w}>{w}</span>
            ))}
          </div>
          <div className="cal-grid cal-days">
            {calendar.map((c) => {
              const st = dayStats.get(c.date);
              const cls = [
                'cal-day',
                c.inMonth ? '' : 'dim',
                c.date === TODAY ? 'today' : '',
                c.date === dayFilter ? 'selected' : '',
              ].join(' ');
              return (
                <button
                  key={c.date}
                  className={cls}
                  onClick={() => {
                    if (dayFilter === c.date) setDayFilter(null);
                    else setDayFilter(c.date);
                  }}
                  title={`${c.date}${st ? ` · 进行中 ${st.open} · 逾期 ${st.overdue} · 已完成 ${st.done}` : ''}`}
                >
                  <span className="cal-num">{c.day}</span>
                  <span className="cal-dots">
                    {st && st.overdue > 0 ? <i className="dot bad" /> : null}
                    {st && st.open > 0 ? <i className="dot" /> : null}
                    {st && st.done > 0 ? <i className="dot ok" /> : null}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="cal-legend">
            <span>
              <i className="dot" /> 待办
            </span>
            <span>
              <i className="dot bad" /> 逾期
            </span>
            <span>
              <i className="dot ok" /> 已完成
            </span>
          </div>
          <div className="cal-tip">点某一天可以只看那天的安排，再点一次取消。添加待办时会把日期填成那一天。</div>
        </aside>
      </div>
    </div>
  );
}
