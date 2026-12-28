import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronLeft, Folder, Plus, RefreshCw, Search, X } from 'lucide-react';
import { openUrl } from '@tauri-apps/plugin-opener';
import { api, type FsNode, type SearchHit, type Theme, type VersionGroup } from '../api';
import { presetOf } from '../lib/industries';
import { baseName, extBadge, formatUpdated } from '../lib/format';
import { mondayYmd, todayYmd } from '../lib/reportDate';
import { useStore } from '../store';
import MindMap from './MindMap';
import PreviewPanel from './PreviewPanel';
import ProjectModal from './ProjectModal';
import ReportsView, { type ReportOpenRequest } from './ReportsView';

const THEME_COLORS = ['#af52de', '#ff9500', '#007aff', '#34c759', '#ff3b30', '#ff2d55'];

function findNodeById(nodes: FsNode[], id: string): FsNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.children.length) {
      const r = findNodeById(n.children, id);
      if (r) return r;
    }
  }
  return null;
}
function findNodeByPath(nodes: FsNode[], path: string): FsNode | null {
  for (const n of nodes) {
    if ((n.kind === 'file' || n.kind === 'dir' || n.kind === 'group') && n.path === path) return n;
    if (n.children.length) {
      const r = findNodeByPath(n.children, path);
      if (r) return r;
    }
  }
  return null;
}

function themeToNode(t: Theme): FsNode {
  return {
    id: `theme:${t.id}`,
    name: t.name,
    path: '',
    kind: 'theme',
    ext: '',
    size: 0,
    mtime: 0,
    children: [],
    fileCount: t.items.length,
    truncated: false,
    isFinal: false,
    versionCount: 0,
    previewKind: 'folder',
    note: '',
  };
}

export default function Workspace() {
  const activeId = useStore((s) => s.activeId) as string;
  const projects = useStore((s) => s.projects);
  const scan = useStore((s) => s.scan);
  const themes = useStore((s) => s.themes);
  const scanning = useStore((s) => s.scanning);
  const selected = useStore((s) => s.selected);
  const closeProject = useStore((s) => s.closeProject);
  const rescan = useStore((s) => s.rescan);
  const selectNode = useStore((s) => s.selectNode);
  const setFinal = useStore((s) => s.setFinal);
  const refreshThemes = useStore((s) => s.refreshThemes);
  const showToast = useStore((s) => s.showToast);

  const project = projects.find((p) => p.id === activeId) ?? null;

  const [modalOpen, setModalOpen] = useState(false);
  const [focusTarget, setFocusTarget] = useState<{ id: string; nonce: number } | null>(null);
  const [searchQ, setSearchQ] = useState('');
  const [hits, setHits] = useState<SearchHit[] | null>(null);
  const [searching, setSearching] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [themeDraft, setThemeDraft] = useState<string | null>(null);
  const [themeColor, setThemeColor] = useState(THEME_COLORS[0]);
  const [workspaceView, setWorkspaceView] = useState<'map' | 'reports'>('map');
  const [reportRequest, setReportRequest] = useState<ReportOpenRequest | null>(null);
  const [reportSummary, setReportSummary] = useState({ todayDaily: false, weekWeekly: false });
  const searchSeq = useRef(0);
  const searchBoxRef = useRef<HTMLDivElement>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // 项目信息面板里的「今日日报 / 本周周报」是否已写（按项目读取汇报列表判断）
  const loadReportSummary = async () => {
    try {
      const list = await api.listReports(activeId);
      const today = todayYmd();
      setReportSummary({
        todayDaily: list.some((r) => r.kind === 'daily' && r.reportDate === today),
        weekWeekly: list.some((r) => r.kind === 'weekly' && r.reportDate === mondayYmd(today)),
      });
    } catch {
      /* 汇报摘要失败不影响导图 */
    }
  };

  useEffect(() => {
    void loadReportSummary();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const openReports = (kind?: 'daily' | 'weekly') => {
    if (kind) setReportRequest({ kind, nonce: Date.now() });
    setWorkspaceView('reports');
  };

  // ⌘K / 菜单「显示 › 搜索」
  useEffect(() => {
    const onFocusSearch = () => {
      searchInputRef.current?.focus();
      searchInputRef.current?.select();
    };
    window.addEventListener('orderly:focus-search', onFocusSearch);
    return () => window.removeEventListener('orderly:focus-search', onFocusSearch);
  }, []);

  // debounce search
  useEffect(() => {
    const q = searchQ.trim();
    if (!q) {
      setHits(null);
      setSearching(false);
      return;
    }
    setSearching(true);
    const seq = ++searchSeq.current;
    const timer = setTimeout(async () => {
      try {
        const res = await api.searchFiles(q, activeId);
        if (seq === searchSeq.current) {
          setHits(res);
          setSearching(false);
        }
      } catch {
        if (seq === searchSeq.current) {
          setHits([]);
          setSearching(false);
        }
      }
    }, 240);
    return () => clearTimeout(timer);
  }, [searchQ, activeId]);

  // close search dropdown on outside click
  useEffect(() => {
    const onDown = (e: MouseEvent) => {
      if (searchBoxRef.current && !searchBoxRef.current.contains(e.target as Node)) setSearchOpen(false);
    };
    window.addEventListener('mousedown', onDown);
    return () => window.removeEventListener('mousedown', onDown);
  }, []);

  const preset = presetOf(project?.industry);
  const totalSizeText = useMemo(() => {
    if (!scan) return '';
    return `${scan.totalFiles} 个文件`;
  }, [scan]);

  if (!project) return null;

  const focusNodeById = (id: string) => {
    setFocusTarget({ id, nonce: Date.now() });
  };

  const pickHit = (hit: SearchHit) => {
    setSearchOpen(false);
    if (!scan) return;
    const existing = findNodeByPath(scan.roots, hit.path);
    if (existing) {
      void selectNode(existing);
      focusNodeById(existing.id);
      return;
    }
    const ext = hit.name.includes('.') ? hit.name.split('.').pop()!.toLowerCase() : '';
    const pseudo: FsNode = {
      id: `file:${hit.path}`,
      name: hit.name,
      path: hit.path,
      kind: 'file',
      ext,
      size: hit.size,
      mtime: hit.mtime,
      children: [],
      fileCount: 0,
      truncated: false,
      isFinal: false,
      versionCount: 0,
      previewKind: hit.previewKind,
      note: '',
    };
    void selectNode(pseudo);
  };

  const focusGroup = (g: VersionGroup) => {
    if (!scan) return;
    const gn = findNodeById(scan.roots, `group:${g.key}`);
    if (gn) {
      void selectNode(gn, g);
      focusNodeById(gn.id);
    } else {
      showToast('该版本组当前不在画布上（文件夹可能已变化）');
    }
  };

  const focusTheme = (t: Theme) => {
    void selectNode(themeToNode(t));
    focusNodeById(`theme:${t.id}`);
  };

  const createTheme = async () => {
    const name = (themeDraft ?? '').trim();
    if (!name) return;
    try {
      await api.createTheme(activeId, name, themeColor);
      await refreshThemes();
      setThemeDraft(null);
      setThemeColor(THEME_COLORS[0]);
      showToast(`已创建主题「${name}」`);
    } catch (e) {
      showToast(`创建主题失败：${String(e)}`);
    }
  };

  const removeTheme = async (t: Theme) => {
    try {
      await api.deleteTheme(activeId, t.id);
      await refreshThemes();
      showToast(`已删除主题「${t.name}」`);
    } catch (e) {
      showToast(`删除主题失败：${String(e)}`);
    }
  };

  return (
    <div className="workspace">
      <header className="topbar">
        <button className="icon-btn back" onClick={closeProject} title="返回项目列表" aria-label="返回项目列表">
          <ChevronLeft size={20} strokeWidth={2.2} />
        </button>
        <div className="tb-title">
          <div className="tb-name-row">
            <span className="tb-dot" style={{ background: project.color }} />
            <h2 title={project.name}>{project.name}</h2>
          </div>
          <div className="tb-meta">
            {[project.client, project.code, project.owner, totalSizeText].filter(Boolean).join(' · ') || '未填写项目信息'}
          </div>
        </div>

        <div className="tb-seg" role="tablist" aria-label="项目视图">
          <button role="tab" aria-selected={workspaceView === 'map'} className={workspaceView === 'map' ? 'active' : ''} onClick={() => setWorkspaceView('map')}>
            导图
          </button>
          <button role="tab" aria-selected={workspaceView === 'reports'} className={workspaceView === 'reports' ? 'active' : ''} onClick={() => openReports()}>
            日报周报
          </button>
        </div>

        <div className="tb-search" ref={searchBoxRef}>
          <div className="search-input">
            <Search size={15} strokeWidth={2} />
            <input
              ref={searchInputRef}
              value={searchQ}
              aria-label="搜索项目文件"
              onChange={(e) => {
                setSearchQ(e.target.value);
                setSearchOpen(true);
              }}
              onFocus={() => setSearchOpen(true)}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setSearchOpen(false);
                  (e.target as HTMLInputElement).blur();
                }
              }}
              placeholder="搜索项目文件（空格分词，! 排除）"
            />
            {searchQ ? (
              <button
                className="search-clear"
                onClick={() => {
                  setSearchQ('');
                  setHits(null);
                }}
                aria-label="清空"
              >
                <X size={11} strokeWidth={2.6} />
              </button>
            ) : null}
          </div>
          {searchOpen && searchQ.trim() ? (
            <div className="search-drop">
              {searching ? (
                <div className="search-state">
                  <div className="spinner dark" /> 正在搜索…
                </div>
              ) : hits && hits.length > 0 ? (
                <>
                  <div className="search-count">找到 {hits.length} 个文件（最多显示 150 个）</div>
                  {hits.map((h) => (
                    <button key={h.path} className="search-hit" onClick={() => pickHit(h)} title={h.path}>
                      <span className={`sh-badge pk-${h.previewKind}`}>{extBadge(h.name.includes('.') ? h.name.split('.').pop()! : '') || 'FILE'}</span>
                      <span className="sh-main">
                        <b>{h.name}</b>
                        <small>{h.dir}</small>
                      </span>
                    </button>
                  ))}
                </>
              ) : (
                <div className="search-state">没有找到匹配的文件</div>
              )}
            </div>
          ) : null}
        </div>

        <div className="tb-actions">
          <button className={`btn ghost small ${scanning ? 'is-busy' : ''}`} onClick={() => void rescan()} title="重新扫描关联文件夹" disabled={scanning}>
            <RefreshCw size={14} strokeWidth={2} className={scanning ? 'spin' : ''} />
            刷新
          </button>
          <button className="btn ghost small" onClick={() => setModalOpen(true)}>
            编辑项目
          </button>
        </div>
      </header>

      <div className="workspace-body">
        {workspaceView === 'reports' ? (
          <ReportsView project={project} openRequest={reportRequest} onChanged={() => void loadReportSummary()} />
        ) : (
          <>
        <aside className="info-panel">
          <section className="side-card">
            <div className="sc-head">
              <h4>项目信息</h4>
              <button className="link-btn" onClick={() => setModalOpen(true)}>
                编辑
              </button>
            </div>
            <div className="sc-chips">
              <span className="chip industry" style={{ ['--pc' as string]: project.color }}>
                {preset.label}
              </span>
              <span className="chip stage">{project.stage || preset.stages[0]}</span>
              {project.status ? <span className="chip status">{project.status}</span> : null}
            </div>
            <div className="sc-progress">
              <div className="bar">
                <i style={{ width: `${Math.max(2, project.progress)}%`, background: project.color }} />
              </div>
              <span>{project.progress}%</span>
            </div>
            <dl className="kv">
              <dt>{preset.clientLabel}</dt>
              <dd>{project.client || '—'}</dd>
              <dt>{preset.codeLabel}</dt>
              <dd>{project.code || '—'}</dd>
              <dt>{preset.locationLabel}</dt>
              <dd>{project.location || '—'}</dd>
              <dt>{preset.ownerLabel}</dt>
              <dd>{project.owner || '—'}</dd>
              {project.repoUrl ? (
                <>
                  <dt>代码仓库</dt>
                  <dd>
                    <button
                      className="repo-link"
                      title={`${project.repoUrl}\n点击在浏览器中打开`}
                      onClick={() => {
                        const url = /^https?:\/\//i.test(project.repoUrl) ? project.repoUrl : `https://${project.repoUrl}`;
                        openUrl(url).catch(() => showToast('无法打开链接'));
                      }}
                    >
                      {project.repoUrl}
                    </button>
                  </dd>
                </>
              ) : null}
              {project.techStack ? (
                <>
                  <dt>技术栈</dt>
                  <dd>{project.techStack}</dd>
                </>
              ) : null}
              <dt>{preset.timeLabel}</dt>
              <dd>
                {project.startDate || '—'} → {project.dueDate || '—'}
              </dd>
              <dt>最近更新</dt>
              <dd>{formatUpdated(project.updatedAt) || '—'}</dd>
            </dl>
            {project.description ? <p className="sc-desc">{project.description}</p> : null}
            <div className="sc-folders">
              <div className="sc-sub">关联文件夹</div>
              {project.folders.length === 0 ? <div className="sc-muted">尚未关联文件夹</div> : null}
              {project.folders.map((f) => (
                <button
                  key={f}
                  className="folder-link"
                  title={`${f}\n点击在资源管理器中打开`}
                  onClick={() =>
                    api
                      .openInExplorer(f)
                      .then((warn) => {
                        if (warn) showToast(warn);
                      })
                      .catch((e) => showToast(String(e)))
                  }
                >
                  <Folder size={14} strokeWidth={1.9} />
                  <span className="fl-name">{baseName(f)}</span>
                </button>
              ))}
            </div>
          </section>

          <section className="side-card">
            <div className="sc-head">
              <h4>日报周报</h4>
              <button className="link-btn" onClick={() => openReports()}>
                全部
              </button>
            </div>
            <div className="rp-mini-list">
              <button className="rp-mini-row" onClick={() => openReports('daily')} title="打开或新建今天的日报">
                <span className="rp-mini-title">今日日报</span>
                <span className={`rp-chip ${reportSummary.todayDaily ? 'ok' : ''}`}>{reportSummary.todayDaily ? '已写' : '未写'}</span>
              </button>
              <button className="rp-mini-row" onClick={() => openReports('weekly')} title="打开或新建本周的周报">
                <span className="rp-mini-title">本周周报</span>
                <span className={`rp-chip ${reportSummary.weekWeekly ? 'ok' : ''}`}>{reportSummary.weekWeekly ? '已写' : '未写'}</span>
              </button>
            </div>
          </section>

          <section className="side-card">
            <div className="sc-head">
              <h4>版本组</h4>
              <span className="sc-count">{scan?.groups.length ?? 0}</span>
            </div>
            {scan && scan.groups.length === 0 ? (
              <div className="sc-muted">没有发现同名多版本文件。文件名带 v2、修改稿、最终版、(1) 等字样时，会自动识别成版本组。</div>
            ) : null}
            <div className="vg-list">
              {(scan?.groups ?? []).map((g) => (
                <button key={g.key} className="vg-row" onClick={() => focusGroup(g)} title={`定稿：${g.finalPath}`}>
                  <span className="vg-badge">{extBadge(g.ext) || 'FILE'}</span>
                  <span className="vg-main">
                    <b>
                      {g.base}
                      {g.ext ? `.${g.ext}` : ''}
                    </b>
                    <small>
                      {g.members.length} 个版本 · 定稿：{baseName(g.finalPath)}
                    </small>
                  </span>
                </button>
              ))}
            </div>
          </section>

          <section className="side-card">
            <div className="sc-head">
              <h4>主题</h4>
              <span className="sc-count">{themes.length}</span>
            </div>
            <div className="sc-muted small">同一份文件可以归入多个主题，原文件不搬家。</div>
            <div className="theme-list">
              {themes.map((t) => (
                <div key={t.id} className="theme-row">
                  <button className="theme-main" onClick={() => focusTheme(t)}>
                    <i style={{ background: t.color }} />
                    <span className="theme-name">{t.name}</span>
                    <span className="theme-cnt">{t.items.length}</span>
                  </button>
                  <button className="theme-del" title="删除主题（不影响文件）" aria-label="删除主题" onClick={() => void removeTheme(t)}>
                    <X size={12} strokeWidth={2.2} />
                  </button>
                </div>
              ))}
            </div>

            {themeDraft === null ? (
              <button className="btn ghost small full" onClick={() => setThemeDraft('')}>
                <Plus size={14} strokeWidth={2.2} /> 新建主题
              </button>
            ) : (
              <div className="theme-new">
                <input
                  autoFocus
                  value={themeDraft}
                  onChange={(e) => setThemeDraft(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void createTheme();
                    if (e.key === 'Escape') setThemeDraft(null);
                  }}
                  placeholder="主题名称，如：汇报材料 / 合同依据"
                />
                <div className="theme-new-row">
                  <div className="color-row small">
                    {THEME_COLORS.map((c) => (
                      <button key={c} className={`color-dot small ${themeColor === c ? 'active' : ''}`} style={{ background: c }} onClick={() => setThemeColor(c)} />
                    ))}
                  </div>
                  <div className="theme-new-btns">
                    <button className="btn tiny ghost" onClick={() => setThemeDraft(null)}>
                      取消
                    </button>
                    <button className="btn tiny primary" onClick={() => void createTheme()} disabled={!themeDraft.trim()}>
                      创建
                    </button>
                  </div>
                </div>
              </div>
            )}
          </section>
        </aside>

        <main className="canvas-area">
          <MindMap focusTarget={focusTarget} onEditProject={() => setModalOpen(true)} />
          {selected ? <PreviewPanel /> : null}
        </main>
          </>
        )}
      </div>

      <ProjectModal open={modalOpen} project={project} onClose={() => setModalOpen(false)} />
    </div>
  );
}
