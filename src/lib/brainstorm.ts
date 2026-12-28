// 头脑风暴画布的数据模型与纯函数工具（不依赖 React）

export type BrainstormTool = 'select' | 'hand' | 'note' | 'mind' | 'pen' | 'eraser';

export interface BNode {
  id: string;
  /** note = 便签（临时记录）；mind = 思维导图节点 */
  kind: 'note' | 'mind';
  x: number;
  y: number;
  w: number;
  h: number;
  text: string;
  color: string;
  /** 仅思维导图节点使用：父节点 id，根节点为 null */
  parentId: string | null;
}

export interface BStroke {
  id: string;
  color: string;
  width: number;
  points: [number, number][];
}

export interface BoardView {
  x: number;
  y: number;
  zoom: number;
}

export interface BoardDoc {
  view: BoardView;
  nodes: BNode[];
  strokes: BStroke[];
  /** 右侧「速记」面板里的临时记录纯文本 */
  scratch: string;
}

export interface CanvasSnap {
  nodes: BNode[];
  strokes: BStroke[];
}

export const NOTE_W = 176;
export const NOTE_H = 124;
export const MIND_W = 168;
export const MIND_H = 46;

export interface Swatch {
  name: string;
  value: string;
  ink: string;
}

/** 便签 / 导图节点用的柔和色板（浅底深字，深浅主题下都清晰） */
export const NOTE_COLORS: Swatch[] = [
  { name: '明黄', value: '#ffe58a', ink: '#3f3200' },
  { name: '暖橙', value: '#ffd3a8', ink: '#4a2900' },
  { name: '樱粉', value: '#ffc7d3', ink: '#4f1226' },
  { name: '丁香紫', value: '#dccfff', ink: '#2e1a5e' },
  { name: '天空蓝', value: '#c3e1ff', ink: '#0c2f56' },
  { name: '薄荷绿', value: '#c4eed0', ink: '#0f3d20' },
  { name: '云灰', value: '#e4e4ea', ink: '#2b2b31' },
];

/** 画笔色板（在浅色与深色画布上都能看清的中高饱和色） */
export const PEN_COLORS: Swatch[] = [
  { name: '朱红', value: '#f2545b', ink: '#ffffff' },
  { name: '橘橙', value: '#f08c2e', ink: '#ffffff' },
  { name: '琥珀', value: '#d9a400', ink: '#ffffff' },
  { name: '翠绿', value: '#2eb872', ink: '#ffffff' },
  { name: '湖蓝', value: '#2f80ed', ink: '#ffffff' },
  { name: '紫罗兰', value: '#8e6be8', ink: '#ffffff' },
  { name: '石墨', value: '#7a808c', ink: '#ffffff' },
];

export const PEN_WIDTHS = [
  { name: '细', value: 2.5 },
  { name: '中', value: 5 },
  { name: '粗', value: 9 },
];

export function inkFor(color: string): string {
  return NOTE_COLORS.find((c) => c.value.toLowerCase() === color.toLowerCase())?.ink ?? '#1d1d1f';
}

export function uid(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 9)}${Date.now().toString(36).slice(-4)}`;
}

export function emptyDoc(): BoardDoc {
  return { view: { x: 0, y: 0, zoom: 1 }, nodes: [], strokes: [], scratch: '' };
}

function finite(v: unknown, fallback: number): number {
  return typeof v === 'number' && Number.isFinite(v) ? v : fallback;
}

/** 宽容解析数据库里的 content JSON，任何脏数据都不会让画布崩掉 */
export function parseDoc(content: string): BoardDoc {
  const doc = emptyDoc();
  if (!content || !content.trim()) return doc;
  let raw: unknown;
  try {
    raw = JSON.parse(content);
  } catch {
    return doc;
  }
  if (!raw || typeof raw !== 'object') return doc;
  const r = raw as Record<string, unknown>;
  const v = (r.view ?? {}) as Record<string, unknown>;
  doc.view = {
    x: finite(v.x, 0),
    y: finite(v.y, 0),
    zoom: Math.min(3, Math.max(0.2, finite(v.zoom, 1))),
  };
  if (typeof r.scratch === 'string') doc.scratch = r.scratch.slice(0, 200_000);
  if (Array.isArray(r.nodes)) {
    for (const item of r.nodes) {
      if (!item || typeof item !== 'object') continue;
      const n = item as Record<string, unknown>;
      const kind = n.kind === 'mind' ? 'mind' : 'note';
      const w = kind === 'mind' ? MIND_W : NOTE_W;
      const h = kind === 'mind' ? MIND_H : NOTE_H;
      doc.nodes.push({
        id: typeof n.id === 'string' && n.id ? n.id : uid('n'),
        kind,
        x: finite(n.x, 0),
        y: finite(n.y, 0),
        w,
        h,
        text: typeof n.text === 'string' ? n.text.slice(0, 4000) : '',
        color: typeof n.color === 'string' && n.color ? n.color : NOTE_COLORS[0].value,
        parentId: kind === 'mind' && typeof n.parentId === 'string' ? n.parentId : null,
      });
    }
    // 清理指向不存在节点或成环的 parentId（退化为根节点）
    const byId = new Map(doc.nodes.filter((n) => n.kind === 'mind').map((n) => [n.id, n]));
    for (const n of doc.nodes) {
      if (!n.parentId) continue;
      if (!byId.has(n.parentId) || n.parentId === n.id) {
        n.parentId = null;
        continue;
      }
      const seen = new Set<string>([n.id]);
      let cur: string | null = n.parentId;
      while (cur) {
        if (seen.has(cur)) {
          n.parentId = null;
          break;
        }
        seen.add(cur);
        cur = byId.get(cur)?.parentId ?? null;
      }
    }
  }
  if (Array.isArray(r.strokes)) {
    for (const item of r.strokes) {
      if (!item || typeof item !== 'object') continue;
      const s = item as Record<string, unknown>;
      const points: [number, number][] = [];
      if (Array.isArray(s.points)) {
        for (const p of s.points) {
          if (Array.isArray(p) && p.length >= 2 && typeof p[0] === 'number' && typeof p[1] === 'number' && Number.isFinite(p[0]) && Number.isFinite(p[1])) {
            points.push([p[0], p[1]]);
            if (points.length >= 4000) break;
          }
        }
      }
      if (!points.length) continue;
      doc.strokes.push({
        id: typeof s.id === 'string' && s.id ? s.id : uid('s'),
        color: typeof s.color === 'string' && s.color ? s.color : PEN_COLORS[4].value,
        width: Math.min(24, Math.max(1, finite(s.width, 5))),
        points,
      });
    }
  }
  return doc;
}

export function snapOf(doc: BoardDoc): CanvasSnap {
  return {
    nodes: doc.nodes.map((n) => ({ ...n })),
    strokes: doc.strokes.map((s) => ({ ...s, points: s.points.map((p) => [p[0], p[1]] as [number, number]) })),
  };
}

export function docCount(doc: BoardDoc): number {
  return doc.nodes.length + doc.strokes.length;
}

/** 把快照写回文档（保留 view 与 scratch） */
export function withSnap(doc: BoardDoc, snap: CanvasSnap): BoardDoc {
  return { ...doc, nodes: snap.nodes, strokes: snap.strokes };
}

/** 内容是否「实质为空」（新建后没动过就不写入数据库的空记录） */
export function isDocPristine(doc: BoardDoc): boolean {
  return doc.nodes.length === 0 && doc.strokes.length === 0;
}

function layoutTree(minds: BNode[]): Map<string, { x: number; y: number }> {
  const out = new Map<string, { x: number; y: number }>();
  if (!minds.length) return out;
  const ids = new Set(minds.map((n) => n.id));
  const roots = minds.filter((n) => !n.parentId || !ids.has(n.parentId));
  const childrenOf = (id: string) => minds.filter((n) => n.parentId === id);
  const gapX = 64;
  const gapY = 16;
  let cursorY = 0;
  const place = (n: BNode, depth: number): number => {
    const kids = childrenOf(n.id);
    let y: number;
    if (!kids.length || depth > 24) {
      y = cursorY;
      cursorY += MIND_H + gapY;
    } else {
      const ys = kids.map((k) => place(k, depth + 1));
      y = (ys[0] + ys[ys.length - 1]) / 2;
    }
    out.set(n.id, { x: depth * (MIND_W + gapX), y });
    return y;
  };
  roots.forEach((r, i) => {
    if (i > 0) cursorY += 26;
    place(r, 0);
  });
  const baseX = Math.min(...minds.map((n) => n.x));
  const baseY = Math.min(...minds.map((n) => n.y));
  for (const [, p] of out) {
    p.x = Math.round(baseX + p.x);
    p.y = Math.round(baseY + p.y);
  }
  return out;
}

/** 自动整理思维导图：根节点在左，子节点按层级向右展开，垂直居中对齐父节点 */
export function autoLayoutMind(nodes: BNode[]): BNode[] {
  const minds = nodes.filter((n) => n.kind === 'mind');
  if (!minds.length) return nodes;
  const pos = layoutTree(minds);
  return nodes.map((n) => {
    const p = pos.get(n.id);
    return p ? { ...n, x: p.x, y: p.y } : n;
  });
}

export function nextChildPos(nodes: BNode[], parent: BNode): { x: number; y: number } {
  const kids = nodes.filter((n) => n.kind === 'mind' && n.parentId === parent.id);
  const last = kids[kids.length - 1];
  if (last) return { x: parent.x + parent.w + 64, y: last.y + MIND_H + 16 };
  return { x: parent.x + parent.w + 64, y: parent.y };
}

export function makeNote(x: number, y: number, color: string, text = ''): BNode {
  return { id: uid('n'), kind: 'note', x: Math.round(x), y: Math.round(y), w: NOTE_W, h: NOTE_H, text, color, parentId: null };
}

export function makeMind(x: number, y: number, color: string, text: string, parentId: string | null = null): BNode {
  return { id: uid('m'), kind: 'mind', x: Math.round(x), y: Math.round(y), w: MIND_W, h: MIND_H, text, color, parentId };
}

/** 新建画布时可选的内置模板 */
export type TemplateKey = 'blank' | 'mind' | 'notes';

export function templateContent(kind: TemplateKey): string {
  if (kind === 'mind') {
    const c = NOTE_COLORS;
    const root = makeMind(0, 90, c[4].value, '中心主题');
    const kids = [
      ['需求与目标', c[0].value],
      ['方案与设计', c[5].value],
      ['风险与问题', c[2].value],
      ['计划与分工', c[3].value],
    ].map(([text, color], i) => ({ ...makeMind(MIND_W + 64, 0, color, text, root.id), y: i * (MIND_H + 16) }));
    const doc: BoardDoc = {
      ...emptyDoc(),
      view: { x: 150, y: 170, zoom: 1 },
      nodes: [root, ...kids],
    };
    return JSON.stringify(doc);
  }
  if (kind === 'notes') {
    const c = NOTE_COLORS;
    const prompts: [string, string, number, number][] = [
      ['头脑风暴 · 想法收集', c[0].value, 0, 0],
      ['用户最痛的地方是什么？', c[2].value, NOTE_W + 28, 0],
      ['有哪些可以复用的现成方案？', c[4].value, 0, NOTE_H + 28],
      ['下一步要验证什么？', c[5].value, NOTE_W + 28, NOTE_H + 28],
    ];
    const doc: BoardDoc = {
      ...emptyDoc(),
      view: { x: 150, y: 110, zoom: 1 },
      nodes: prompts.map(([text, color, x, y]) => makeNote(x, y, color, text)),
    };
    return JSON.stringify(doc);
  }
  return JSON.stringify({ ...emptyDoc(), view: { x: 200, y: 160, zoom: 1 } });
}
