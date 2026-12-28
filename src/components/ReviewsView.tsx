import { useEffect, useMemo, useRef, useState } from 'react';
import { ClipboardCheck, MessageSquareText, Plus, Save, Trash2 } from 'lucide-react';
import { api, type Project, type Review } from '../api';
import { useStore } from '../store';
import { todayYmd } from '../lib/reportDate';
import { formatUpdated } from '../lib/format';

const KINDS = ['需求评审', '设计评审', '测试评审', '发布评审', '复盘', '其他'];
const RESULTS = ['待定', '通过', '有条件通过', '不通过'];

interface Draft {
  title: string;
  reviewDate: string;
  kind: string;
  host: string;
  attendees: string;
  target: string;
  result: string;
  notes: string;
  actions: string;
}

function draftOf(r: Review): Draft {
  return {
    title: r.title,
    reviewDate: r.reviewDate,
    kind: r.kind || '需求评审',
    host: r.host,
    attendees: r.attendees,
    target: r.target,
    result: r.result || '待定',
    notes: r.notes,
    actions: r.actions,
  };
}

function resultClass(r: string): string {
  if (r === '通过') return 'ok';
  if (r === '有条件通过') return 'warn';
  if (r === '不通过') return 'bad';
  return 'none';
}

function sortReviews(list: Review[]): Review[] {
  return [...list].sort((a, b) => b.reviewDate.localeCompare(a.reviewDate) || b.createdAt.localeCompare(a.createdAt));
}

const EMPTY_DRAFT: Draft = {
  title: '',
  reviewDate: '',
  kind: '需求评审',
  host: '',
  attendees: '',
  target: '',
  result: '待定',
  notes: '',
  actions: '',
};

export default function ReviewsView({ project, onChanged }: { project: Project; onChanged: () => void }) {
  const showToast = useStore((s) => s.showToast);

  const [reviews, setReviews] = useState<Review[]>([]);
  const [loading, setLoading] = useState(true);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [draft, setDraft] = useState<Draft>(EMPTY_DRAFT);
  const [saving, setSaving] = useState(false);
  const [creating, setCreating] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const selected = useMemo(() => reviews.find((r) => r.id === selectedId) ?? null, [reviews, selectedId]);
  const dirty = selected
    ? (Object.keys(draft) as (keyof Draft)[]).some((k) => draft[k].trim() !== (draftOf(selected)[k] ?? '').trim())
    : false;

  const load = (r: Review) => {
    setSelectedId(r.id);
    setDraft(draftOf(r));
    setConfirmDelete(false);
  };

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api
      .listReviews(project.id)
      .then((list) => {
        if (!alive) return;
        setReviews(list);
        setLoading(false);
        if (list.length) load(list[0]);
        else {
          setSelectedId(null);
          setDraft(EMPTY_DRAFT);
        }
      })
      .catch((e) => {
        if (!alive) return;
        setLoading(false);
        showToast(`加载评审记录失败：${String(e)}`);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project.id]);

  const confirmLeave = () => !dirty || window.confirm('当前评审记录有未保存的修改，切换后会丢失，继续吗？');

  const selectReview = (r: Review) => {
    if (r.id === selectedId) return;
    if (!confirmLeave()) return;
    load(r);
  };

  const createNew = async () => {
    if (creating || loading) return;
    if (!confirmLeave()) return;
    setCreating(true);
    try {
      const created = await api.saveReview({
        id: null,
        projectId: project.id,
        title: '未命名评审',
        reviewDate: todayYmd(),
        kind: '需求评审',
        host: project.owner || '',
        attendees: '',
        target: '',
        result: '待定',
        notes: '',
        actions: '',
      });
      setReviews((prev) => sortReviews([created, ...prev]));
      setSelectedId(created.id);
      setDraft(draftOf(created));
      setConfirmDelete(false);
      onChanged();
      showToast('已新建评审记录，直接修改并保存');
    } catch (e) {
      showToast(`新建评审记录失败：${String(e)}`);
    } finally {
      setCreating(false);
    }
  };

  const save = async () => {
    if (!selected || saving) return;
    if (!draft.title.trim()) {
      showToast('请填写评审主题');
      return;
    }
    setSaving(true);
    try {
      const saved = await api.saveReview({
        id: selected.id,
        projectId: project.id,
        title: draft.title.trim(),
        reviewDate: draft.reviewDate || todayYmd(),
        kind: draft.kind,
        host: draft.host.trim(),
        attendees: draft.attendees.trim(),
        target: draft.target.trim(),
        result: draft.result,
        notes: draft.notes,
        actions: draft.actions,
      });
      setReviews((prev) => sortReviews(prev.map((r) => (r.id === saved.id ? saved : r))));
      setDraft(draftOf(saved));
      setConfirmDelete(false);
      onChanged();
      showToast('已保存评审记录');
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
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (selectedId) {
          e.preventDefault();
          void saveRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId]);

  const remove = async () => {
    if (!selected) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3500);
      return;
    }
    try {
      await api.deleteReview(selected.id);
      const rest = reviews.filter((r) => r.id !== selected.id);
      setReviews(rest);
      if (rest.length) load(rest[0]);
      else {
        setSelectedId(null);
        setDraft(EMPTY_DRAFT);
      }
      onChanged();
      showToast(`已删除评审记录「${selected.title}」`);
    } catch (e) {
      showToast(`删除失败：${String(e)}`);
    }
  };

  const setField = (key: keyof Draft, value: string) => setDraft((d) => ({ ...d, [key]: value }));

  const kindOptions = useMemo(() => {
    const cur = draft.kind;
    return cur && !KINDS.includes(cur) ? [cur, ...KINDS] : KINDS;
  }, [draft.kind]);

  const resultOptions = useMemo(() => {
    const cur = draft.result;
    return cur && !RESULTS.includes(cur) ? [cur, ...RESULTS] : RESULTS;
  }, [draft.result]);

  return (
    <div className="rv-page">
      <aside className="rv-side">
        <button type="button" className="btn primary rv-new" onClick={() => void createNew()} disabled={creating || loading}>
          <Plus size={15} strokeWidth={2.3} /> {creating ? '正在新建…' : '新建评审记录'}
        </button>
        <div className="rv-side-tip">需求 / 设计 / 测试 / 发布评审与复盘都记在这里：结论、意见与跟进事项，随项目台账一起导出。</div>
        <div className="rv-list">
          {loading ? (
            <div className="rv-list-empty">正在读取评审记录…</div>
          ) : reviews.length === 0 ? (
            <div className="rv-list-empty">还没有评审记录。点上方「新建评审记录」记下第一次评审。</div>
          ) : (
            reviews.map((r) => (
              <button key={r.id} type="button" className={`rv-item ${r.id === selectedId ? 'active' : ''}`} onClick={() => selectReview(r)}>
                <span className="rv-item-top">
                  <span className="rv-kind">{r.kind || '评审'}</span>
                  <span className="rv-item-date">{r.reviewDate}</span>
                </span>
                <span className="rv-item-title">
                  {r.title}
                  {r.id === selectedId && dirty ? <i className="kb-dirty-dot" title="有未保存的修改" /> : null}
                </span>
                <span className="rv-item-sub">
                  <span className={`rv-chip ${resultClass(r.result)}`}>{r.result || '待定'}</span>
                  <span className="rv-item-host">{r.host ? `主持：${r.host}` : r.target || '—'}</span>
                </span>
              </button>
            ))
          )}
        </div>
      </aside>

      <main className="rv-main">
        {loading ? (
          <div className="rv-loading">
            <div className="spinner dark" /> 正在读取评审记录…
          </div>
        ) : !selected ? (
          <div className="rv-welcome">
            <div className="empty-art">
              <ClipboardCheck size={44} strokeWidth={1.35} />
            </div>
            <h2>还没有评审记录</h2>
            <p>每次需求评审、设计评审、测试评审、发布评审或复盘，记下时间、参与人、结论与跟进事项；导出项目台账时会一并带上。</p>
            <button type="button" className="btn primary lg" onClick={() => void createNew()} disabled={creating}>
              <Plus size={16} strokeWidth={2.3} /> 新建第一条评审记录
            </button>
          </div>
        ) : (
          <>
            <div className="rv-toolbar">
              <MessageSquareText size={17} strokeWidth={1.9} className="rv-toolbar-ico" />
              <input
                className="rv-title-input"
                value={draft.title}
                maxLength={120}
                onChange={(e) => setField('title', e.target.value)}
                placeholder="评审主题（例如：支付模块需求评审）"
              />
              <button type="button" className="btn primary small" onClick={() => void save()} disabled={saving || !dirty}>
                <Save size={13} strokeWidth={2} /> {saving ? '保存中…' : dirty ? '保存' : '已保存'}
              </button>
              <button
                type="button"
                className={`btn small ${confirmDelete ? 'danger-solid' : 'ghost danger'}`}
                onClick={() => void remove()}
              >
                <Trash2 size={13} strokeWidth={2} /> {confirmDelete ? '再点一次确认删除' : '删除'}
              </button>
            </div>

            <div className="rv-body">
              <div className="rv-meta-grid">
                <label className="field">
                  <span>评审日期</span>
                  <input type="date" value={draft.reviewDate} onChange={(e) => setField('reviewDate', e.target.value)} />
                </label>
                <label className="field">
                  <span>评审类型</span>
                  <select value={draft.kind} onChange={(e) => setField('kind', e.target.value)}>
                    {kindOptions.map((k) => (
                      <option key={k} value={k}>
                        {k}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>评审结论</span>
                  <select value={draft.result} onChange={(e) => setField('result', e.target.value)}>
                    {resultOptions.map((r) => (
                      <option key={r} value={r}>
                        {r}
                      </option>
                    ))}
                  </select>
                </label>
                <label className="field">
                  <span>主持人</span>
                  <input value={draft.host} maxLength={40} onChange={(e) => setField('host', e.target.value)} placeholder="姓名或角色" />
                </label>
                <label className="field rv-span-2">
                  <span>参与人</span>
                  <input
                    value={draft.attendees}
                    onChange={(e) => setField('attendees', e.target.value)}
                    placeholder="多个参与人用顿号或逗号分隔"
                  />
                </label>
                <label className="field rv-span-2">
                  <span>评审对象 / 版本</span>
                  <input
                    value={draft.target}
                    onChange={(e) => setField('target', e.target.value)}
                    placeholder="例如：《需求规格说明书》v2.0 / 支付模块 迭代 3"
                  />
                </label>
              </div>

              <label className="field rv-block">
                <span>意见与问题</span>
                <textarea
                  rows={7}
                  value={draft.notes}
                  onChange={(e) => setField('notes', e.target.value)}
                  placeholder={'记录评审中提出的意见、问题与风险，一行一条：\n1. 退款流程缺少异常处理分支\n2. 超时重试策略需与运维确认'}
                />
              </label>

              <label className="field rv-block">
                <span>跟进事项</span>
                <textarea
                  rows={5}
                  value={draft.actions}
                  onChange={(e) => setField('actions', e.target.value)}
                  placeholder={'评审后的待办、责任人与完成时间，一行一条：\n- 补充退款异常流程 — 张三 — 1/8 前'}
                />
              </label>
            </div>

            <div className="rv-status">
              <span className={dirty ? 'dirty' : ''}>{dirty ? '● 有未保存的修改' : '已保存'}</span>
              <span>
                Ctrl + S 保存 · 最近更新 {formatUpdated(selected.updatedAt) || selected.updatedAt}
              </span>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
