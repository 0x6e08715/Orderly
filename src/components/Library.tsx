import { useEffect, useMemo, useRef, useState } from 'react';
import { Folder, FolderInput, FolderPlus, Library as LibraryIcon, Plus, Search, X } from 'lucide-react';
import { open } from '@tauri-apps/plugin-dialog';
import { openPath } from '@tauri-apps/plugin-opener';
import { api, type LibraryData, type LibraryItem, type LibraryItemPatch, type PreviewResult } from '../api';
import { useStore } from '../store';
import { formatBytes, formatTime, previewKindLabel } from '../lib/format';
import PreviewContent from './PreviewContent';

const TYPE_COLORS = ['#ff3b30', '#af52de', '#30b0c7', '#34c759', '#ff9500', '#8e8e93', '#ff2d55', '#007aff'];
const STATUSES = ['', '现行', '废止', '被替代'];

interface Draft {
  title: string;
  typeId: string;
  code: string;
  status: string;
  tags: string;
  note: string;
}

function draftOf(it: LibraryItem): Draft {
  return { title: it.title, typeId: it.typeId, code: it.code, status: it.status, tags: it.tags, note: it.note };
}

function statusClass(s: string): string {
  if (s === '现行') return 'st-ok';
  if (s === '被替代') return 'st-warn';
  if (s === '废止') return 'st-bad';
  return 'st-none';
}

export default function Library() {
  const showToast = useStore((s) => s.showToast);
  const projects = useStore((s) => s.projects);

  const [data, setData] = useState<LibraryData | null>(null);
  const [linkOpen, setLinkOpen] = useState(false);
  const [linking, setLinking] = useState(false);
  const linkPopRef = useRef<HTMLDivElement>(null);
  const [activeType, setActiveType] = useState('all');
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewResult | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const [addingType, setAddingType] = useState(false);
  const [typeName, setTypeName] = useState('');
  const [typeColor, setTypeColor] = useState(TYPE_COLORS[0]);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const reload = () =>
      api
        .getLibrary()
        .then(setData)
        .catch((e) => showToast(`加载资料库失败：${String(e)}`));
    reload();
    const onFocus = () => searchRef.current?.focus();
    window.addEventListener('orderly:focus-search', onFocus);
    window.addEventListener('orderly:refresh', reload);
    return () => {
      window.removeEventListener('orderly:focus-search', onFocus);
      window.removeEventListener('orderly:refresh', reload);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const selected = useMemo(() => data?.items.find((it) => it.id === selectedId) ?? null, [data, selectedId]);

  // keep draft in sync when the selected item changes
  useEffect(() => {
    setDraft(selected ? draftOf(selected) : null);
    setConfirmDelete(false);
    setLinkOpen(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedId]);

  // 关闭「引用到项目」下拉
  useEffect(() => {
    if (!linkOpen) return;
    const onDown = (e: MouseEvent) => {
      if (linkPopRef.current && !linkPopRef.current.contains(e.target as Node)) setLinkOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, [linkOpen]);

  const linkToProject = async (projectId: string) => {
    if (!selected || linking) return;
    setLinking(true);
    try {
      const res = await api.linkLibraryToProject(selected.id, projectId);
      setLinkOpen(false);
      // 如果被引用的正是当前打开的项目，同步刷新工作区里的主题，切回导图马上能看到「资料库引用」
      const st = useStore.getState();
      if (st.activeId === projectId) void st.refreshThemes();
      showToast(
        res.already
          ? `项目「${res.projectName}」的主题「${res.themeName}」里已有这份资料`
          : `已引用到项目「${res.projectName}」的主题「${res.themeName}」`,
      );
    } catch (e) {
      showToast(`引用到项目失败：${String(e)}`);
    } finally {
      setLinking(false);
    }
  };

  // load preview when selection changes
  useEffect(() => {
    let cancelled = false;
    if (!selected || selected.isDir) {
      setPreview(null);
      setPreviewLoading(false);
      return;
    }
    setPreviewLoading(true);
    setPreview(null);
    api
      .previewFile(selected.filePath)
      .then((res) => {
        if (!cancelled) {
          setPreview(res);
          setPreviewLoading(false);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setPreviewLoading(false);
          showToast(`预览失败：${String(e)}`);
        }
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selected?.id]);

  const items = useMemo(() => {
    if (!data) return [];
    const query = q.trim().toLowerCase();
    return data.items.filter((it) => {
      if (activeType !== 'all' && it.typeId !== activeType) return false;
      if (!query) return true;
      return [it.title, it.code, it.tags, it.note, it.typeName, it.filePath].some((s) => s.toLowerCase().includes(query));
    });
  }, [data, activeType, q]);

  const dirty = useMemo(() => {
    if (!selected || !draft) return false;
    const base = draftOf(selected);
    return (Object.keys(base) as (keyof Draft)[]).some((k) => base[k] !== draft[k]);
  }, [selected, draft]);

  const addPaths = async (paths: string[]) => {
    if (!paths.length) return;
    setBusy(true);
    try {
      const before = data?.items.length ?? 0;
      const next = await api.addLibraryItems(paths);
      setData(next);
      const added = next.items.length - before;
      showToast(added > 0 ? `已加入 ${added} 份资料` : '这些资料已经在资料库里了');
    } catch (e) {
      showToast(`加入资料失败：${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const addFiles = async () => {
    try {
      const res = await open({ multiple: true, title: '选择要加入资料库的文件' });
      if (!res) return;
      await addPaths(Array.isArray(res) ? res : [res]);
    } catch (e) {
      showToast(`选择文件失败：${String(e)}`);
    }
  };

  const addFolder = async () => {
    try {
      const res = await open({ directory: true, multiple: false, title: '选择一个资料文件夹' });
      if (!res) return;
      await addPaths([Array.isArray(res) ? res[0] : res]);
    } catch (e) {
      showToast(`选择文件夹失败：${String(e)}`);
    }
  };

  const createType = async () => {
    const name = typeName.trim();
    if (!name) return;
    try {
      const next = await api.createLibraryType(name, typeColor);
      setData(next);
      setTypeName('');
      setAddingType(false);
      showToast(`已新建类型「${name}」`);
    } catch (e) {
      showToast(String(e));
    }
  };

  const removeType = async (id: string, name: string) => {
    try {
      const next = await api.deleteLibraryType(id);
      setData(next);
      if (activeType === id) setActiveType('all');
      showToast(`已删除类型「${name}」，相关资料已归入「其他资料」`);
    } catch (e) {
      showToast(String(e));
    }
  };

  const saveDraft = async () => {
    if (!selected || !draft) return;
    setSaving(true);
    try {
      const patch: LibraryItemPatch = { id: selected.id, ...draft };
      const next = await api.updateLibraryItem(patch);
      setData(next);
      showToast('资料信息已保存');
    } catch (e) {
      showToast(`保存失败：${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const removeItem = async () => {
    if (!selected) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3500);
      return;
    }
    try {
      const next = await api.deleteLibraryItem(selected.id);
      setData(next);
      setSelectedId(null);
      showToast('已从资料库移除（原文件仍在原位置，未被删除）');
    } catch (e) {
      showToast(`移除失败：${String(e)}`);
    }
  };

  const setDraftField = <K extends keyof Draft>(k: K, v: Draft[K]) => setDraft((d) => (d ? { ...d, [k]: v } : d));

  return (
    <div className="module-page lib-page">
      <header className="module-head">
        <div>
          <h1>资料库</h1>
          <p className="module-sub">标准规范、文档模板、产品技术文档和截图原型统一归档 · 只记录位置，原文件不搬家</p>
        </div>
        <div className="module-actions">
          <button className="btn ghost" onClick={() => void addFolder()} disabled={busy}>
            <FolderPlus size={15} strokeWidth={2} /> 添加文件夹
          </button>
          <button className="btn primary" onClick={() => void addFiles()} disabled={busy}>
            <Plus size={15} strokeWidth={2.4} /> 添加资料文件
          </button>
        </div>
      </header>

      <div className="module-body lib-body">
        <aside className="lib-side">
          <div className="lib-side-title">资料类型</div>
          <button className={`lib-type-row ${activeType === 'all' ? 'active' : ''}`} onClick={() => setActiveType('all')}>
            <i className="lib-dot all" />
            <span>全部资料</span>
            <b>{data?.items.length ?? 0}</b>
          </button>
          {(data?.types ?? []).map((t) => (
            <div key={t.id} className={`lib-type-wrap ${activeType === t.id ? 'active' : ''}`}>
              <button className="lib-type-row" onClick={() => setActiveType(t.id)}>
                <i className="lib-dot" style={{ background: t.color }} />
                <span>{t.name}</span>
                <b>{t.count}</b>
              </button>
              {t.id !== 'other' ? (
                <button className="lib-type-del" title="删除类型（资料移到其他资料）" aria-label="删除类型" onClick={() => void removeType(t.id, t.name)}>
                  <X size={11} strokeWidth={2.2} />
                </button>
              ) : null}
            </div>
          ))}

          {addingType ? (
            <div className="lib-new-type">
              <input
                autoFocus
                value={typeName}
                onChange={(e) => setTypeName(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter') void createType();
                  if (e.key === 'Escape') setAddingType(false);
                }}
                placeholder="类型名称，如：测试资料 / 竞品分析"
              />
              <div className="lib-new-type-row">
                <div className="color-row small">
                  {TYPE_COLORS.map((c) => (
                    <button key={c} className={`color-dot small ${typeColor === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setTypeColor(c)} />
                  ))}
                </div>
                <div className="theme-new-btns">
                  <button className="btn tiny ghost" onClick={() => setAddingType(false)}>
                    取消
                  </button>
                  <button className="btn tiny primary" onClick={() => void createType()} disabled={!typeName.trim()}>
                    创建
                  </button>
                </div>
              </div>
            </div>
          ) : (
            <button className="btn ghost small full lib-add-type" onClick={() => setAddingType(true)}>
              <Plus size={14} strokeWidth={2.2} /> 新建类型
            </button>
          )}

          <div className="lib-side-tip">
            <b>自动识别</b>
            文件名像「GBT 8567-2006 …」的会归入标准规范并记下编号（自动规范成 GB/T）；带「合同」「模板」「接口 / 文档 / 方案」字样的自动归类，截图和原型图归入「截图与原型」，随时可改。
          </div>
        </aside>

        <section className="lib-main">
          <div className="lib-search-row">
            <div className="search-input lib-search">
              <Search size={15} strokeWidth={2} />
              <input ref={searchRef} value={q} aria-label="搜索资料" onChange={(e) => setQ(e.target.value)} placeholder="按名称、编号、标签搜索资料…" />
              {q ? (
                <button className="search-clear" onClick={() => setQ('')} aria-label="清空">
                  <X size={11} strokeWidth={2.6} />
                </button>
              ) : null}
            </div>
            <span className="lib-count">共 {items.length} 份</span>
          </div>

          <div className="lib-list">
            {items.length === 0 ? (
              <div className="lib-empty">
                <div className="pv-ph-ico">
                  <LibraryIcon size={21} strokeWidth={1.7} />
                </div>
                <h3>{data && data.items.length > 0 ? '没有符合条件的资料' : '资料库还是空的'}</h3>
                <p>{data && data.items.length > 0 ? '换个关键词或类型试试。' : '把常用的标准规范、文档模板、接口文档和原型截图加进来，项目里随时引用。'}</p>
                {!data || data.items.length === 0 ? (
                  <button className="btn primary" onClick={() => void addFiles()}>
                    <Plus size={15} strokeWidth={2.4} /> 添加资料文件
                  </button>
                ) : null}
              </div>
            ) : (
              items.map((it) => (
                <button
                  key={it.id}
                  className={`lib-row ${selectedId === it.id ? 'active' : ''}`}
                  onClick={() => setSelectedId(it.id)}
                  title={it.filePath}
                >
                  <span className={`lib-badge pk-${it.previewKind}`}>{previewKindLabel(it.previewKind, it.filePath.split('.').pop() ?? '')}</span>
                  <span className="lib-row-main">
                    <span className="lib-row-title">
                      <span className="lib-title-text">{it.title}</span>
                      {it.code ? <em className="lib-code">{it.code}</em> : null}
                      {it.status ? <em className={`lib-status ${statusClass(it.status)}`}>{it.status}</em> : null}
                    </span>
                    <span className="lib-row-sub">
                      <i className="lib-dot" style={{ background: it.typeColor }} />
                      {it.typeName}
                      {it.tags ? ` · ${it.tags}` : ''} · {formatTime(it.mtime)}
                    </span>
                  </span>
                  <span className="lib-row-size">{formatBytes(it.size)}</span>
                </button>
              ))
            )}
          </div>
        </section>

        {selected && draft ? (
          <aside className="lib-detail">
            <header className="lib-detail-head">
              <div className="lib-detail-titles">
                <span className="lib-type-chip" style={{ ['--pc' as string]: selected.typeColor }}>
                  {selected.typeName}
                </span>
                <div className="lib-detail-title" title={selected.title}>
                  {selected.title}
                </div>
                <div className="lib-detail-path" title={selected.filePath}>
                  {selected.filePath}
                </div>
              </div>
              <button className="icon-btn" onClick={() => setSelectedId(null)} title="关闭" aria-label="关闭">
                <X size={15} strokeWidth={2.2} />
              </button>
            </header>

            <div className="lib-detail-actions">
              <div className="lib-link-wrap" ref={linkPopRef}>
                <button
                  type="button"
                  className={`btn ghost small ${linkOpen ? 'active' : ''}`}
                  onClick={() => setLinkOpen((o) => !o)}
                  title="把这份资料作为引用加入某个项目的「资料库引用」主题（不移动原文件）"
                >
                  <FolderInput size={13} strokeWidth={2} /> 引用到项目
                </button>
                {linkOpen ? (
                  <div className="lib-link-pop" role="menu" aria-label="选择要引用的项目">
                    <div className="lib-link-pop-title">引用到哪个项目？</div>
                    {projects.length === 0 ? (
                      <div className="lib-link-empty">还没有项目，请先到「项目」里新建一个。</div>
                    ) : (
                      projects.map((p) => (
                        <button
                          key={p.id}
                          type="button"
                          className="lib-link-row"
                          disabled={linking}
                          onClick={() => void linkToProject(p.id)}
                        >
                          <i style={{ background: p.color || '#007aff' }} />
                          <span>{p.name}</span>
                        </button>
                      ))
                    )}
                    <div className="lib-link-pop-tip">会在该项目下新建 / 加入主题「资料库引用」，导图里即可看到。</div>
                  </div>
                ) : null}
              </div>
              <button className="btn ghost small" onClick={() => openPath(selected.filePath).catch((e) => showToast(`无法打开：${String(e)}`))}>
                用系统程序打开
              </button>
              <button
                className="btn ghost small"
                onClick={() =>
                  api
                    .revealInExplorer(selected.filePath)
                    .then((warn) => {
                      if (warn) showToast(warn);
                    })
                    .catch((e) => showToast(String(e)))
                }
              >
                在文件夹中显示
              </button>
              <button className={`btn small ${confirmDelete ? 'danger-solid' : 'ghost danger'}`} onClick={() => void removeItem()}>
                {confirmDelete ? '再点一次确认移除' : '从资料库移除'}
              </button>
            </div>

            <div className="lib-detail-body">
              <section className="lib-form">
                <label className="field">
                  <span>标题</span>
                  <input value={draft.title} onChange={(e) => setDraftField('title', e.target.value)} />
                </label>
                <div className="lib-form-grid">
                  <label className="field">
                    <span>类型</span>
                    <select value={draft.typeId} onChange={(e) => setDraftField('typeId', e.target.value)}>
                      {(data?.types ?? []).map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>编号 / 标准号</span>
                    <input value={draft.code} onChange={(e) => setDraftField('code', e.target.value)} placeholder="例如 GB/T 8567-2006" />
                  </label>
                  <label className="field">
                    <span>状态</span>
                    <select value={draft.status} onChange={(e) => setDraftField('status', e.target.value)}>
                      {STATUSES.map((s) => (
                        <option key={s} value={s}>
                          {s || '—'}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="field">
                    <span>标签（逗号分隔）</span>
                    <input value={draft.tags} onChange={(e) => setDraftField('tags', e.target.value)} placeholder="如：需求, 支付, v2.0" />
                  </label>
                </div>
                <label className="field">
                  <span>备注</span>
                  <textarea rows={2} value={draft.note} onChange={(e) => setDraftField('note', e.target.value)} placeholder="适用范围、版本说明、来源链接…" />
                </label>
                <div className="lib-form-foot">
                  <span className="lib-size-note">
                    {formatBytes(selected.size)} · 更新于 {formatTime(selected.mtime)}
                  </span>
                  <button className="btn primary small" disabled={!dirty || saving} onClick={() => void saveDraft()}>
                    {saving ? '保存中…' : dirty ? '保存修改' : '已保存'}
                  </button>
                </div>
              </section>

              <section className="lib-preview">
                {selected.isDir ? (
                  <div className="pv-placeholder">
                    <div className="pv-ph-ico">
                      <Folder size={21} strokeWidth={1.7} />
                    </div>
                    <h4>资料文件夹</h4>
                    <p>这是一个文件夹引用，点击上方「在文件夹中显示」打开它。</p>
                  </div>
                ) : (
                  <PreviewContent preview={preview} loading={previewLoading} compact onError={showToast} />
                )}
              </section>
            </div>
          </aside>
        ) : null}
      </div>
    </div>
  );
}
