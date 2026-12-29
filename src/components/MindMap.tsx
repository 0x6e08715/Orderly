import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { BookmarkPlus, Check, Eye, Folder, FolderOpen, Minus, Plus, Waypoints } from 'lucide-react';
import { api, type FsNode } from '../api';
import { useStore } from '../store';
import { buildMapLayout, type MapEdge, type MapNode } from '../lib/layout';
import { extBadge } from '../lib/format';

interface FocusTarget {
  id: string;
  nonce: number;
}

interface Props {
  focusTarget: FocusTarget | null;
  onEditProject: () => void;
}

interface CtxMenu {
  x: number;
  y: number;
  node: MapNode;
}

function FileBadge({ ext, previewKind }: { ext: string; previewKind: string }) {
  const text = extBadge(ext) || 'FILE';
  return <span className={`mn-ext pk-${previewKind}`}>{text}</span>;
}

export default function MindMap({ focusTarget, onEditProject }: Props) {
  const activeId = useStore((s) => s.activeId);
  const projects = useStore((s) => s.projects);
  const scan = useStore((s) => s.scan);
  const themes = useStore((s) => s.themes);
  const collapsed = useStore((s) => s.collapsed);
  const selected = useStore((s) => s.selected);
  const toggleCollapsed = useStore((s) => s.toggleCollapsed);
  const setCollapsedMany = useStore((s) => s.setCollapsedMany);
  const selectNode = useStore((s) => s.selectNode);
  const setFinal = useStore((s) => s.setFinal);
  const refreshThemes = useStore((s) => s.refreshThemes);
  const showToast = useStore((s) => s.showToast);
  const clearSelection = useStore((s) => s.clearSelection);

  const project = projects.find((p) => p.id === activeId) ?? null;

  const [size, setSize] = useState({ w: 900, h: 600 });
  const [view, setView] = useState({ x: 40, y: 40, k: 1 });
  const [menu, setMenu] = useState<CtxMenu | null>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const fittedRef = useRef<string | null>(null);
  const pendingFitRef = useRef(false);
  const panRef = useRef<{ sx: number; sy: number; vx: number; vy: number; moved: boolean } | null>(null);
  const pendingFocusRef = useRef<FocusTarget | null>(null);

  const layout = useMemo(() => {
    if (!project || !scan) return null;
    return buildMapLayout(project.id, project.name, project.color || '#007aff', scan.roots, themes, collapsed);
  }, [project, scan, themes, collapsed]);

  // 只渲染视口内的节点与连线（带屏外缓冲）：即使展开上千个文件，DOM 里也只有几十个元素
  const visible = useMemo(() => {
    if (!layout) return { nodes: [] as MapNode[], edges: [] as MapEdge[] };
    const k = Math.max(0.05, view.k);
    const pad = 160 / k;
    const left = -view.x / k - pad;
    const top = -view.y / k - pad;
    const right = (size.w - view.x) / k + pad;
    const bottom = (size.h - view.y) / k + pad;
    const nodes: MapNode[] = [];
    for (const n of layout.nodes) {
      if (n.x + n.w < left || n.x > right || n.y + n.h < top || n.y > bottom) continue;
      nodes.push(n);
    }
    const edges: MapEdge[] = [];
    for (const e of layout.edges) {
      const y1 = e.from.y + e.from.h / 2;
      const y2 = e.to.y + e.to.h / 2;
      const minY = y1 < y2 ? y1 : y2;
      const maxY = y1 < y2 ? y2 : y1;
      if (maxY + 14 < top || minY - 14 > bottom) continue;
      const x1 = e.from.x + e.from.w;
      const x2 = e.to.x;
      const minX = x1 < x2 ? x1 : x2;
      const maxX = x1 < x2 ? x2 : x1;
      if (maxX + 14 < left || minX - 14 > right) continue;
      edges.push(e);
    }
    return { nodes, edges };
  }, [layout, view, size.w, size.h]);

  const fitView = useCallback(
    (l = layout, s = size) => {
      if (!l || s.w <= 0) return;
      const pad = 56;
      // 大项目允许缩得更小，方便一眼看全貌（内容很少时仍保持 1:1 左右）
      const k = Math.max(0.12, Math.min(1.05, Math.min((s.w - pad * 2) / Math.max(1, l.width), (s.h - pad * 2) / Math.max(1, l.height))));
      setView({
        k,
        x: Math.max(24, (s.w - l.width * k) / 2),
        y: Math.max(24, (s.h - l.height * k) / 2),
      });
    },
    [layout, size],
  );

  // track container size
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      const r = el.getBoundingClientRect();
      setSize({ w: r.width, h: r.height });
    });
    ro.observe(el);
    const r = el.getBoundingClientRect();
    setSize({ w: r.width, h: r.height });
    return () => ro.disconnect();
  }, []);

  // auto fit once per project
  useEffect(() => {
    if (!layout || size.w < 10 || !activeId) return;
    if (fittedRef.current === activeId) return;
    fittedRef.current = activeId;
    fitView(layout, size);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [layout, size.w, size.h, activeId]);

  // re-fit after collapse-all / expand-all
  useEffect(() => {
    if (pendingFitRef.current && layout && size.w > 10) {
      pendingFitRef.current = false;
      fitView(layout, size);
    }
  }, [layout, size, fitView]);

  // wheel zoom (non-passive)
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = el.getBoundingClientRect();
      const mx = e.clientX - rect.left;
      const my = e.clientY - rect.top;
      setView((v) => {
        const factor = Math.exp(-e.deltaY * 0.0014);
        const nk = Math.min(2.2, Math.max(0.12, v.k * factor));
        const ratio = nk / v.k;
        return { k: nk, x: mx - (mx - v.x) * ratio, y: my - (my - v.y) * ratio };
      });
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, []);

  // 找到某个节点在目录树 / 主题里的祖先 id 链（用于自动展开被折叠或默认折叠的层级）
  const findAncestorChain = (targetId: string): string[] | null => {
    for (const t of themes) {
      if (`theme:${t.id}` === targetId) return [];
      for (const it of t.items) {
        if (`theme-item:${t.id}:${it.path}` === targetId) return [`theme:${t.id}`];
      }
    }
    if (!scan) return null;
    const walk = (nodes: FsNode[], trail: string[]): string[] | null => {
      for (const n of nodes) {
        if (n.id === targetId) return trail;
        if (n.children.length) {
          const r = walk(n.children, [...trail, n.id]);
          if (r) return r;
        }
      }
      return null;
    };
    return walk(scan.roots, ['project']);
  };

  // focus a node when requested by the side panel / search
  useEffect(() => {
    if (!focusTarget || !layout || size.w < 10) return;
    const n = layout.nodes.find((x) => x.id === focusTarget.id);
    if (!n) {
      // 目标藏在折叠的目录 / 大目录默认折叠层级里：先把祖先展开，布局更新后再聚焦
      if (pendingFocusRef.current?.nonce !== focusTarget.nonce) {
        const chain = findAncestorChain(focusTarget.id);
        if (chain && chain.length) {
          pendingFocusRef.current = focusTarget;
          const patch: Record<string, boolean> = {};
          for (const id of chain) patch[id] = false;
          setCollapsedMany(patch);
        }
      }
      return;
    }
    pendingFocusRef.current = null;
    setView((v) => {
      const k = Math.max(0.75, Math.min(v.k, 1));
      return { k, x: size.w / 2 - (n.x + n.w / 2) * k, y: size.h / 2 - (n.y + n.h / 2) * k };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [focusTarget, layout, size.w, size.h]);

  // 按需遍历（点击「全部折叠 / 展开」时才收集 id，平时不额外持有大数组）
  const collectTreeIds = (): string[] => {
    const ids: string[] = ['project'];
    const walk = (nodes: FsNode[]) => {
      for (const n of nodes) {
        ids.push(n.id);
        if (n.children.length) walk(n.children);
      }
    };
    if (scan) walk(scan.roots);
    for (const t of themes) {
      ids.push(`theme:${t.id}`);
      for (const it of t.items) ids.push(`theme-item:${t.id}:${it.path}`);
    }
    return ids;
  };

  /** 一键折叠：保留项目节点、关联的项目文件夹和主题，收起其下所有子目录与版本组 */
  const collapseAll = () => {
    const patch: Record<string, boolean> = {};
    for (const id of collectTreeIds()) patch[id] = true;
    patch['project'] = false;
    for (let i = 0; i < (scan?.roots.length ?? 0); i++) patch[`root:${i}`] = false;
    pendingFitRef.current = true;
    setCollapsedMany(patch);
  };

  /** 一键展开：所有目录、版本组、主题全部展开 */
  const expandAll = () => {
    const patch: Record<string, boolean> = {};
    for (const id of collectTreeIds()) patch[id] = false;
    pendingFitRef.current = true;
    setCollapsedMany(patch);
  };

  const zoomBy = (factor: number) => {
    setView((v) => {
      const nk = Math.min(2.2, Math.max(0.12, v.k * factor));
      const cx = size.w / 2;
      const cy = size.h / 2;
      const ratio = nk / v.k;
      return { k: nk, x: cx - (cx - v.x) * ratio, y: cy - (cy - v.y) * ratio };
    });
  };

  const onPointerDown = (e: React.PointerEvent) => {
    if (e.button !== 0) return;
    if ((e.target as HTMLElement).closest('.mm-node, .mm-controls, .mm-hint')) return;
    panRef.current = { sx: e.clientX, sy: e.clientY, vx: view.x, vy: view.y, moved: false };
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const onPointerMove = (e: React.PointerEvent) => {
    const p = panRef.current;
    if (!p) return;
    const dx = e.clientX - p.sx;
    const dy = e.clientY - p.sy;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) p.moved = true;
    setView((v) => ({ ...v, x: p.vx + dx, y: p.vy + dy }));
  };
  const onPointerUp = (e: React.PointerEvent) => {
    const p = panRef.current;
    panRef.current = null;
    try {
      (e.currentTarget as HTMLElement).releasePointerCapture(e.pointerId);
    } catch {
      /* noop */
    }
    if (p && !p.moved) clearSelection();
  };

  const handleSelect = (n: MapNode) => {
    if (n.kind === 'group') {
      const g = scan?.groups.find((x) => `group:${x.key}` === n.id);
      void selectNode(n.data, g);
    } else {
      void selectNode(n.data);
    }
  };

  const findGroupOfPath = (path: string) => scan?.groups.find((g) => g.members.some((m) => m.path === path)) ?? null;

  const addToTheme = async (themeId: string, n: MapNode) => {
    if (!activeId) return;
    try {
      await api.addToTheme(activeId, themeId, n.path, n.name, n.kind === 'dir' ? 'dir' : 'file');
      await refreshThemes();
      showToast(`已归入主题「${themes.find((t) => t.id === themeId)?.name ?? ''}」`);
    } catch (e) {
      showToast(`归入主题失败：${String(e)}`);
    }
  };

  const openMenu = (e: React.MouseEvent, n: MapNode) => {
    e.preventDefault();
    e.stopPropagation();
    const mw = 236;
    const mh = 300;
    const x = Math.min(e.clientX, window.innerWidth - mw - 8);
    const y = Math.min(e.clientY, window.innerHeight - mh - 8);
    setMenu({ x, y, node: n });
  };

  const closeMenu = () => setMenu(null);

  useEffect(() => {
    if (!menu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenu(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [menu]);

  const emptyProject = scan && scan.roots.length === 0 && themes.length === 0;

  const menuNode = menu?.node ?? null;
  const menuGroup = menuNode && menuNode.path ? findGroupOfPath(menuNode.path) : null;
  const menuCanTheme = menuNode && ['root', 'dir', 'file', 'group'].includes(menuNode.kind) && menuNode.path;
  // 可存入资料库的文件：版本组取定稿文件，普通文件 / 主题引用取自身路径
  const menuFileSource = menuNode
    ? menuNode.kind === 'group'
      ? menuGroup?.finalPath || menuNode.path
      : menuNode.kind === 'file' || menuNode.kind === 'theme-item'
        ? menuNode.path
        : ''
    : '';

  const storeToLibrary = async (path: string) => {
    try {
      const label = `来自项目「${project?.name ?? '未命名项目'}」`;
      const res = await api.storeFileToLibrary(path, label);
      showToast(res.deduped ? `资料库里已有这份文件的存档：「${res.title}」` : `已存入资料库：「${res.title}」`);
    } catch (e) {
      showToast(`存入资料库失败：${String(e)}`);
    }
  };

  return (
    <div
      ref={containerRef}
      className="mm-canvas"
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {emptyProject ? (
        <div className="mm-empty">
          <div className="mm-empty-card">
            <h3>这个项目还没有关联文件夹</h3>
            <p>添加一个已有的项目文件夹，Orderly 会按目录结构自动生成思维导图，文件留在原位置不动。</p>
            <button className="btn primary" onClick={onEditProject}>
              关联项目文件夹
            </button>
          </div>
        </div>
      ) : null}

      {layout ? (
        <div
          className="mm-world"
          style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.k})`, transformOrigin: '0 0' }}
        >
          <svg className="mm-edges" width={1} height={1} aria-hidden="true">
            {visible.edges.map((e) => {
              const x1 = e.from.x + e.from.w;
              const y1 = e.from.y + e.from.h / 2;
              const x2 = e.to.x;
              const y2 = e.to.y + e.to.h / 2;
              const dx = Math.max(26, (x2 - x1) * 0.5);
              const d = `M ${x1} ${y1} C ${x1 + dx} ${y1}, ${x2 - dx} ${y2}, ${x2} ${y2}`;
              return <path key={e.id} d={d} fill="none" stroke={e.color} strokeWidth={1.7} strokeOpacity={0.38} strokeLinecap="round" />;
            })}
          </svg>

          {visible.nodes.map((n) => {
            const isSel = selected?.node.id === n.id;
            const dimmed = false;
            return (
              <div
                key={n.id}
                className={`mm-node kind-${n.kind} ${isSel ? 'selected' : ''} ${dimmed ? 'dimmed' : ''} ${n.collapsed ? 'is-collapsed' : ''}`}
                style={{ left: n.x, top: n.y, width: n.w, height: n.h, ['--accent' as string]: n.color }}
                onPointerDown={(e) => e.stopPropagation()}
                onClick={(e) => {
                  e.stopPropagation();
                  handleSelect(n);
                }}
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  if (n.hasChildren) toggleCollapsed(n.id, n.kind === 'group');
                }}
                onContextMenu={(e) => openMenu(e, n)}
                title={n.path || n.name}
              >
                {n.kind === 'project' ? (
                  <>
                    <span className="mn-proj-glyph">
                      <Waypoints size={16} strokeWidth={2.2} />
                    </span>
                    <span className="mn-label">{n.name}</span>
                  </>
                ) : null}

                {n.kind === 'root' || n.kind === 'dir' ? (
                  <>
                    <Folder size={15} strokeWidth={1.9} className="mn-folder" style={{ color: n.color }} />
                    <span className="mn-label">{n.name}</span>
                    {n.childCount > 0 ? <span className="mn-count">{n.childCount}</span> : null}
                    {n.data.truncated ? (
                      <span
                        className="mn-trunc"
                        title={
                          n.childCount > 0
                            ? '该目录内容过多，导图只显示了前一部分；其余文件可在顶部搜索中查找'
                            : '该目录层级过深或无法读取，未展开内容'
                        }
                      >
                        部分
                      </span>
                    ) : null}
                  </>
                ) : null}

                {n.kind === 'theme' ? (
                  <>
                    <span className="mn-hash" style={{ background: n.color }}>
                      #
                    </span>
                    <span className="mn-label">{n.name}</span>
                    {n.childCount > 0 ? <span className="mn-count">{n.childCount}</span> : null}
                  </>
                ) : null}

                {n.kind === 'group' ? (
                  <>
                    <FileBadge ext={n.ext} previewKind={n.previewKind} />
                    <span className="mn-label">{n.name}</span>
                    <span className="mn-ver">{n.versionCount} 版</span>
                  </>
                ) : null}

                {n.kind === 'file' || n.kind === 'theme-item' ? (
                  <>
                    <FileBadge ext={n.ext} previewKind={n.previewKind} />
                    <span className="mn-label">{n.name}</span>
                    {n.isFinal ? <span className="mn-final" title="定稿">定稿</span> : null}
                  </>
                ) : null}

                {n.hasChildren ? (
                  <button
                    className={`mn-toggle ${n.collapsed ? 'plus' : 'minus'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCollapsed(n.id, n.kind === 'group');
                    }}
                    onPointerDown={(e) => e.stopPropagation()}
                    title={n.collapsed ? '展开' : '折叠'}
                  >
                    {n.collapsed ? <Plus size={12} strokeWidth={2.4} /> : <Minus size={12} strokeWidth={2.4} />}
                  </button>
                ) : null}
              </div>
            );
          })}
        </div>
      ) : null}

      {!emptyProject ? (
        <div className="mm-controls">
          <button onClick={() => zoomBy(1.2)} title="放大" aria-label="放大">
            <Plus size={14} strokeWidth={2.2} />
          </button>
          <span className="mm-zoom">{Math.round(view.k * 100)}%</span>
          <button onClick={() => zoomBy(1 / 1.2)} title="缩小" aria-label="缩小">
            <Minus size={14} strokeWidth={2.2} />
          </button>
          <i className="mm-sep" />
          <button onClick={collapseAll} title="折叠所有目录，只保留第一层">
            全部折叠
          </button>
          <button onClick={expandAll} title="展开所有目录与版本组">
            全部展开
          </button>
          <i className="mm-sep" />
          <button onClick={() => fitView()} title="适应画布">
            适应
          </button>
        </div>
      ) : null}

      {!emptyProject ? <div className="mm-hint">拖动平移 · 滚轮缩放 · 双击展开/折叠 · 右键更多操作</div> : null}

      {menu && menuNode ? (
        <>
          <div className="ctx-mask" onClick={closeMenu} onContextMenu={(e) => { e.preventDefault(); closeMenu(); }} />
          <div className="ctx-menu" style={{ left: menu.x, top: menu.y }}>
            <div className="ctx-title" title={menuNode.name}>
              {menuNode.name}
            </div>
            {menuNode.path && ['file', 'group', 'theme-item'].includes(menuNode.kind) ? (
              <button
                className="ctx-item"
                onClick={() => {
                  closeMenu();
                  handleSelect(menuNode);
                }}
              >
                <Eye size={15} strokeWidth={1.9} /> 预览
              </button>
            ) : null}
            {menuGroup && menuNode.path !== menuGroup.finalPath ? (
              <button
                className="ctx-item"
                onClick={() => {
                  closeMenu();
                  void setFinal(menuGroup, menuNode.path);
                }}
              >
                <Check size={15} strokeWidth={2} /> 设为定稿
              </button>
            ) : null}
            {menuNode.path ? (
              <button
                className="ctx-item"
                onClick={() => {
                  closeMenu();
                  api
                    .revealInExplorer(menuNode.path)
                    .then((warn) => {
                      if (warn) showToast(warn);
                    })
                    .catch((err) => showToast(String(err)));
                }}
              >
                <FolderOpen size={15} strokeWidth={1.9} /> 在资源管理器中显示
              </button>
            ) : null}
            {menuFileSource ? (
              <button
                className="ctx-item"
                title="复制一份到资料库存档，并自动识别类型与标准编号"
                onClick={() => {
                  const src = menuFileSource;
                  closeMenu();
                  void storeToLibrary(src);
                }}
              >
                <BookmarkPlus size={15} strokeWidth={1.9} /> 存入资料库
              </button>
            ) : null}
            {menuCanTheme ? (
              <>
                <div className="ctx-divider" />
                <div className="ctx-section">归入主题</div>
                {themes.length === 0 ? <div className="ctx-empty">先在左侧新建一个主题</div> : null}
                {themes.map((t) => (
                  <button
                    key={t.id}
                    className="ctx-item"
                    onClick={() => {
                      closeMenu();
                      void addToTheme(t.id, menuNode);
                    }}
                  >
                    <span className="ctx-dot" style={{ background: t.color }} /> {t.name}
                    <Plus size={14} strokeWidth={2} className="ctx-plus" />
                  </button>
                ))}
              </>
            ) : null}
          </div>
        </>
      ) : null}
    </div>
  );
}
