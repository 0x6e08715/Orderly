import type { FsNode, Theme } from '../api';

export type MapKind = 'project' | 'root' | 'dir' | 'file' | 'group' | 'theme' | 'theme-item';

export interface MapNode {
  id: string;
  name: string;
  kind: MapKind;
  data: FsNode;
  depth: number;
  x: number;
  y: number;
  w: number;
  h: number;
  childCount: number;
  collapsed: boolean;
  hasChildren: boolean;
  isFinal: boolean;
  versionCount: number;
  ext: string;
  previewKind: string;
  path: string;
  color: string;
}

export interface MapEdge {
  id: string;
  from: MapNode;
  to: MapNode;
  color: string;
}

export interface MapLayout {
  nodes: MapNode[];
  edges: MapEdge[];
  width: number;
  height: number;
  projectNode: MapNode | null;
}

const W = 208;
const H = 36;
const COL_GAP = 66;
const ROW_GAP = 10;

/** 子节点超过该数量的目录 / 主题默认折叠，避免超大目录一打开就把整列摊开 */
export const AUTO_COLLAPSE_CHILDREN = 60;
/** 项目节点总数超过该值时，除了第一层目录外，下级目录 / 主题默认折叠（仍可手动展开或「全部展开」） */
export const AUTO_COLLAPSE_TOTAL = 400;

interface RawNode {
  id: string;
  name: string;
  kind: MapKind;
  data: FsNode;
  children: RawNode[];
  isFinal: boolean;
  versionCount: number;
  ext: string;
  previewKind: string;
  path: string;
}

function fromFs(n: FsNode): RawNode {
  return {
    id: n.id,
    name: n.name,
    kind: n.kind as MapKind,
    data: n,
    children: (n.children ?? []).map(fromFs),
    isFinal: n.isFinal,
    versionCount: n.versionCount,
    ext: n.ext,
    previewKind: n.previewKind,
    path: n.path,
  };
}

function countTree(nodes: FsNode[]): number {
  let c = 0;
  for (const n of nodes) {
    c += 1;
    if (n.children?.length) c += countTree(n.children);
  }
  return c;
}

function themeToRaw(t: Theme): RawNode {
  const children: RawNode[] = t.items.map((it) => ({
    id: `theme-item:${t.id}:${it.path}`,
    name: it.name,
    kind: 'theme-item',
    data: { ...it, kind: it.kind === 'dir' ? 'dir' : 'file' },
    children: [],
    isFinal: false,
    versionCount: 0,
    ext: it.ext,
    previewKind: it.previewKind,
    path: it.path,
  }));
  const data: FsNode = {
    id: `theme:${t.id}`,
    name: t.name,
    path: '',
    kind: 'theme',
    ext: '',
    size: 0,
    mtime: 0,
    children: [],
    fileCount: children.length,
    truncated: false,
    isFinal: false,
    versionCount: 0,
    previewKind: 'folder',
    note: '',
  };
  return {
    id: `theme:${t.id}`,
    name: t.name,
    kind: 'theme',
    data,
    children,
    isFinal: false,
    versionCount: 0,
    ext: '',
    previewKind: 'folder',
    path: '',
  };
}

export function buildMapLayout(
  projectId: string,
  projectName: string,
  projectColor: string,
  roots: FsNode[],
  themes: Theme[],
  collapsed: Record<string, boolean>,
): MapLayout {
  const totalRaw = 1 + countTree(roots) + themes.reduce((a, t) => a + 1 + t.items.length, 0);
  const bigProject = totalRaw > AUTO_COLLAPSE_TOTAL;
  const isCollapsed = (n: RawNode): boolean => {
    // 用户显式展开 / 折叠过的节点始终以用户操作为准
    const v = collapsed[n.id];
    if (v !== undefined) return v;
    if (n.kind === 'group') return true;
    if (n.children.length === 0) return false;
    // 目录 / 主题内容过多时默认折叠，节点上会显示子项数量并可随时展开
    if (n.children.length > AUTO_COLLAPSE_CHILDREN) return true;
    // 大项目默认只展开到第一层目录，下级目录折叠，保持初始画面清爽
    if (bigProject && (n.kind === 'dir' || n.kind === 'theme')) return true;
    return false;
  };
  const projectData: FsNode = {
    id: 'project',
    name: projectName,
    path: '',
    kind: 'project',
    ext: '',
    size: 0,
    mtime: 0,
    children: [],
    fileCount: 0,
    truncated: false,
    isFinal: false,
    versionCount: 0,
    previewKind: 'folder',
    note: '',
  };
  const root: RawNode = {
    id: 'project',
    name: projectName,
    kind: 'project',
    data: projectData,
    children: [...roots.map(fromFs), ...themes.map(themeToRaw)],
    isFinal: false,
    versionCount: 0,
    ext: '',
    previewKind: 'folder',
    path: '',
  };

  const nodes: MapNode[] = [];
  const edges: MapEdge[] = [];
  const heights = new Map<string, number>();

  // pass 1: subtree heights
  function calcHeight(n: RawNode): number {
    if (n.children.length === 0 || isCollapsed(n)) {
      heights.set(n.id, H);
      return H;
    }
    let sum = 0;
    n.children.forEach((c, i) => {
      sum += calcHeight(c);
      if (i > 0) sum += ROW_GAP;
    });
    const h = Math.max(H, sum);
    heights.set(n.id, h);
    return h;
  }
  calcHeight(root);

  // pass 2: place (children first so the parent can be centered on them, then emit edges)
  function placeWithEdges(n: RawNode, depth: number, top: number, branchColor: string): MapNode {
    const collapsedNow = isCollapsed(n);
    const h = heights.get(n.id) ?? H;
    const myColor = n.kind === 'root' ? projectColor : n.kind === 'theme' ? themeColorFor(n.id) : branchColor;
    const childrenToShow = collapsedNow ? [] : n.children;
    let y = top + h / 2 - H / 2;
    if (childrenToShow.length > 0) {
      const childNodes: MapNode[] = [];
      let cursor = top;
      for (const c of childrenToShow) {
        const ch = heights.get(c.id) ?? H;
        childNodes.push(placeWithEdges(c, depth + 1, cursor, myColor));
        cursor += ch + ROW_GAP;
      }
      const first = childNodes[0];
      const last = childNodes[childNodes.length - 1];
      y = (first.y + last.y) / 2;
      const me: MapNode = makeNode(n, depth, y, collapsedNow, myColor);
      nodes.push(me);
      for (const cn of childNodes) {
        edges.push({ id: `${me.id}->${cn.id}`, from: me, to: cn, color: myColor });
      }
      return me;
    }
    const me = makeNode(n, depth, y, collapsedNow, myColor);
    nodes.push(me);
    return me;
  }

  function themeColorFor(id: string): string {
    const t = themes.find((th) => `theme:${th.id}` === id);
    return t?.color ?? '#8b5cf6';
  }

  function makeNode(n: RawNode, depth: number, y: number, isCollapsed: boolean, color: string): MapNode {
    return {
      color,
      id: n.id,
      name: n.name,
      kind: n.kind,
      data: n.data,
      depth,
      x: depth * (W + COL_GAP),
      y,
      w: W,
      h: H,
      childCount: n.children.length,
      collapsed: isCollapsed,
      hasChildren: n.children.length > 0,
      isFinal: n.isFinal,
      versionCount: n.versionCount,
      ext: n.ext,
      previewKind: n.previewKind,
      path: n.path,
    };
  }

  const projectNode = placeWithEdges(root, 0, 0, projectColor);

  // Normalize y so min is 0
  let minY = Infinity;
  let maxX = 0;
  let maxY = 0;
  for (const n of nodes) {
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }
  if (!isFinite(minY)) minY = 0;
  for (const n of nodes) n.y -= minY;
  // 注意：edges 里的 from / to 与 nodes 是同一批对象引用，整体平移 y 后连线端点自动跟随，
  // 不再做 O(节点数 × 边数) 的按 id 重映射（大目录时这就是卡死原因之一）。
  const byId = new Map(nodes.map((n) => [n.id, n]));
  void projectId;
  return { nodes, edges, width: maxX, height: Math.max(H, maxY - minY), projectNode: byId.get(projectNode.id) ?? projectNode };
}

/** Node-accent color lookup used by the renderer. */
export function nodeAccent(n: MapNode, projectColor: string): string {
  switch (n.kind) {
    case 'project':
      return projectColor;
    case 'root':
      return projectColor;
    case 'theme':
      return '#8b5cf6';
    case 'group':
      return n.isFinal ? '#0e9f6e' : '#d97706';
    default:
      return projectColor;
  }
}
