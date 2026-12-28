import { useEffect, useRef, useState } from 'react';
import {
  BrainCircuit,
  Check,
  Eraser,
  Hand,
  Maximize2,
  Minus,
  MousePointer2,
  Network,
  NotebookPen,
  PenLine,
  Plus,
  Redo2,
  StickyNote,
  Trash2,
  Undo2,
  Workflow,
  X,
} from 'lucide-react';
import { api, type BrainstormBoard, type BrainstormBoardMeta } from '../api';
import { useStore } from '../store';
import { formatUpdated } from '../lib/format';
import {
  autoLayoutMind,
  docCount,
  emptyDoc,
  inkFor,
  makeMind,
  makeNote,
  MIND_H,
  MIND_W,
  nextChildPos,
  NOTE_COLORS,
  NOTE_H,
  NOTE_W,
  parseDoc,
  PEN_COLORS,
  PEN_WIDTHS,
  snapOf,
  templateContent,
  uid,
  withSnap,
  type BNode,
  type BStroke,
  type BoardDoc,
  type BrainstormTool,
  type CanvasSnap,
  type TemplateKey,
} from '../lib/brainstorm';

const SCRATCH_KEY = 'orderly.brainstorm.scratch';

type SaveState = 'idle' | 'dirty' | 'saving' | 'saved' | 'error';

type Interaction =
  | { type: 'pan'; startX: number; startY: number; viewX: number; viewY: number; moved: boolean; clearOnClick: boolean }
  | { type: 'drag'; id: string; startX: number; startY: number; origX: number; origY: number; zoom: number; before: CanvasSnap; moved: boolean }
  | { type: 'draw'; strokeId: string }
  | { type: 'erase'; before: CanvasSnap; erased: boolean };

const TOOLS: { key: BrainstormTool; label: string; hint: string; icon: React.ReactNode }[] = [
  { key: 'select', label: '选择 / 移动', hint: 'V', icon: <MousePointer2 size={16} strokeWidth={2} /> },
  { key: 'hand', label: '平移画布', hint: 'H / 按住空格', icon: <Hand size={16} strokeWidth={2} /> },
  { key: 'note', label: '便签（临时记录）', hint: 'N', icon: <StickyNote size={16} strokeWidth={2} /> },
  { key: 'mind', label: '思维导图节点', hint: 'M', icon: <Network size={16} strokeWidth={2} /> },
  { key: 'pen', label: '画笔（自由画图）', hint: 'P', icon: <PenLine size={16} strokeWidth={2} /> },
  { key: 'eraser', label: '橡皮（擦除笔迹）', hint: 'E', icon: <Eraser size={16} strokeWidth={2} /> },
];

const HINTS: Record<BrainstormTool, string> = {
  select: '拖动空白处平移 · 滚轮平移 · Ctrl+滚轮缩放 · 双击节点编辑 · 选中后 Delete 删除',
  hand: '按住拖动平移画布',
  note: '点击画布放置一张便签，直接输入内容',
  mind: '点击画布放置中心主题；选中节点后按 Tab 或点「子节点」继续展开',
  pen: '按住拖动自由绘制，松开完成一笔',
  eraser: '点击或划过笔迹即可擦除',
};

const TEMPLATES: { key: TemplateKey; title: string; desc: string; tone: string; icon: React.ReactNode }[] = [
  { key: 'blank', title: '空白画布', desc: '从一张白纸开始，想画就画、想贴就贴', tone: '#8e8e93', icon: <PenLine size={20} strokeWidth={2} /> },
  { key: 'mind', title: '思维导图', desc: '中心主题 + 四个分支，双击改字、Tab 加子节点', tone: '#0a84ff', icon: <Network size={20} strokeWidth={2} /> },
  { key: 'notes', title: '便签墙', desc: '四张彩色便签，先把想法临时记下来再整理', tone: '#ff9f0a', icon: <StickyNote size={20} strokeWidth={2} /> },
];

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function strokePath(s: BStroke): string {
  const pts = s.points;
  if (!pts.length) return '';
  if (pts.length === 1) return `M ${pts[0][0]} ${pts[0][1]} L ${pts[0][0] + 0.2} ${pts[0][1] + 0.2}`;
  let d = `M ${pts[0][0]} ${pts[0][1]}`;
  for (let i = 1; i < pts.length; i++) d += ` L ${pts[i][0]} ${pts[i][1]}`;
  return d;
}

function bboxOf(nodes: BNode[], strokes: BStroke[]): { minX: number; minY: number; maxX: number; maxY: number } | null {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const n of nodes) {
    minX = Math.min(minX, n.x);
    minY = Math.min(minY, n.y);
    maxX = Math.max(maxX, n.x + n.w);
    maxY = Math.max(maxY, n.y + n.h);
  }
  for (const s of strokes) {
    for (const [x, y] of s.points) {
      minX = Math.min(minX, x);
      minY = Math.min(minY, y);
      maxX = Math.max(maxX, x);
      maxY = Math.max(maxY, y);
    }
  }
  return Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null;
}

function nowHHMM(): string {
  const d = new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function Brainstorm() {
  const showToast = useStore((s) => s.showToast);

  // ---------- 画布列表 / 当前画布 ----------
  const [metas, setMetas] = useState<BrainstormBoardMeta[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [opening, setOpening] = useState(false);
  const [board, setBoard] = useState<BrainstormBoard | null>(null);
  const [doc, setDoc] = useState<BoardDoc>(emptyDoc);
  const [title, setTitle] = useState('');
  const [busyNew, setBusyNew] = useState(false);
  const [confirmDelId, setConfirmDelId] = useState<string | null>(null);

  // ---------- 工具 / 样式 ----------
  const [tool, setTool] = useState<BrainstormTool>('select');
  const [spaceHeld, setSpaceHeld] = useState(false);
  const [noteColor, setNoteColor] = useState(NOTE_COLORS[0].value);
  const [mindColor, setMindColor] = useState(NOTE_COLORS[4].value);
  const [penColor, setPenColor] = useState(PEN_COLORS[4].value);
  const [penWidth, setPenWidth] = useState(PEN_WIDTHS[1].value);

  // ---------- 选择 / 编辑 / 历史 ----------
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [undoStack, setUndoStack] = useState<CanvasSnap[]>([]);
  const [redoStack, setRedoStack] = useState<CanvasSnap[]>([]);

  // ---------- 保存状态 ----------
  const [saveState, setSaveState] = useState<SaveState>('idle');
  const [savedAt, setSavedAt] = useState('');

  // ---------- 速记面板 ----------
  const [scratchOpen, setScratchOpen] = useState(() => {
    try {
      return localStorage.getItem(SCRATCH_KEY) === '1';
    } catch {
      return false;
    }
  });

  // ---------- refs ----------
  const boardRef = useRef<BrainstormBoard | null>(null);
  const docRef = useRef<BoardDoc>(doc);
  const titleRef = useRef('');
  const dirtyRef = useRef(false);
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveChainRef = useRef<Promise<void>>(Promise.resolve());
  const busyNewRef = useRef(false);
  const canvasRef = useRef<HTMLDivElement>(null);
  const editRef = useRef<HTMLTextAreaElement>(null);
  const editBeforeRef = useRef<CanvasSnap | null>(null);
  const interactionRef = useRef<Interaction | null>(null);
  const spaceRef = useRef(false);

  const applyDoc = (next: BoardDoc) => {
    docRef.current = next;
    setDoc(next);
  };

  const applyTitle = (v: string) => {
    titleRef.current = v;
    setTitle(v);
  };

  function updateView(patch: Partial<BoardDoc['view']>) {
    const d = docRef.current;
    applyDoc({ ...d, view: { ...d.view, ...patch } });
  }

  // ---------- 保存 ----------
  function scheduleSave() {
    dirtyRef.current = true;
    setSaveState('dirty');
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current);
    saveTimerRef.current = setTimeout(() => {
      saveTimerRef.current = null;
      void requestSave();
    }, 800);
  }

  function requestSave(): Promise<void> {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const run = async () => {
      const b = boardRef.current;
      if (!b || !dirtyRef.current) return;
      const docNow = docRef.current;
      const titleNow = titleRef.current.trim() || '未命名画布';
      dirtyRef.current = false;
      const payload = JSON.stringify(docNow);
      setSaveState('saving');
      try {
        const updated = await api.brainstormUpdate(b.id, titleNow, payload);
        const meta: BrainstormBoardMeta = {
          id: b.id,
          title: updated.title,
          itemCount: docCount(docNow),
          createdAt: updated.createdAt,
          updatedAt: updated.updatedAt,
        };
        setMetas((prev) => [meta, ...prev.filter((m) => m.id !== b.id)]);
        if (boardRef.current?.id === b.id) {
          const cur = boardRef.current;
          const nb: BrainstormBoard = { ...cur, title: updated.title, updatedAt: updated.updatedAt };
          boardRef.current = nb;
          setBoard(nb);
          setSavedAt(nowHHMM());
          if (!dirtyRef.current) setSaveState('saved');
        }
      } catch (e) {
        dirtyRef.current = true;
        if (boardRef.current?.id === b.id) setSaveState('error');
        showToast(`保存画布失败：${String(e)}`);
      }
    };
    saveChainRef.current = saveChainRef.current.then(run, run);
    return saveChainRef.current;
  }

  // ---------- 打开 / 新建 / 删除画布 ----------
  function applyBoard(b: BrainstormBoard) {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    const d = parseDoc(b.content);
    boardRef.current = b;
    docRef.current = d;
    dirtyRef.current = false;
    editBeforeRef.current = null;
    interactionRef.current = null;
    boardRef.current = b;
    setBoard(b);
    setDoc(d);
    applyTitle(b.title);
    setSelectedId(null);
    setEditingId(null);
    setUndoStack([]);
    setRedoStack([]);
    setSaveState('saved');
    setSavedAt('');
    setTool('select');
    setConfirmDelId(null);
  }

  async function openBoard(id: string) {
    if (boardRef.current?.id === id) return;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    await requestSave();
    setOpening(true);
    try {
      const b = await api.brainstormGet(id);
      if (!b) {
        showToast('画布不存在，可能已被删除');
        setMetas((prev) => prev.filter((m) => m.id !== id));
        return;
      }
      applyBoard(b);
    } catch (e) {
      showToast(`打开画布失败：${String(e)}`);
    } finally {
      setOpening(false);
    }
  }

  async function createBoard(tpl: TemplateKey) {
    if (busyNewRef.current) return;
    busyNewRef.current = true;
    setBusyNew(true);
    try {
      if (boardRef.current && dirtyRef.current) await requestSave();
      const content = templateContent(tpl);
      const initTitle = tpl === 'mind' ? '未命名导图' : tpl === 'notes' ? '便签墙' : '未命名画布';
      const created = await api.brainstormCreate(initTitle, content);
      const meta: BrainstormBoardMeta = {
        id: created.id,
        title: created.title,
        itemCount: docCount(parseDoc(created.content)),
        createdAt: created.createdAt,
        updatedAt: created.updatedAt,
      };
      setMetas((prev) => [meta, ...prev.filter((m) => m.id !== created.id)]);
      applyBoard(created);
    } catch (e) {
      showToast(`新建画布失败：${String(e)}`);
    } finally {
      busyNewRef.current = false;
      setBusyNew(false);
    }
  }

  async function removeBoard(id: string) {
    if (confirmDelId !== id) {
      setConfirmDelId(id);
      setTimeout(() => setConfirmDelId((cur) => (cur === id ? null : cur)), 3200);
      return;
    }
    setConfirmDelId(null);
    const wasCurrent = boardRef.current?.id === id;
    if (wasCurrent) {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      dirtyRef.current = false;
      boardRef.current = null;
      await saveChainRef.current.catch(() => undefined);
    }
    try {
      await api.brainstormDelete(id);
      const rest = metas.filter((m) => m.id !== id);
      setMetas(rest);
      if (wasCurrent) {
        setBoard(null);
        applyTitle('');
        applyDoc(emptyDoc());
        setSelectedId(null);
        setEditingId(null);
        editBeforeRef.current = null;
        setUndoStack([]);
        setRedoStack([]);
        if (rest.length) void openBoard(rest[0].id);
      }
      showToast('已删除画布');
    } catch (e) {
      if (wasCurrent) {
        dirtyRef.current = true;
        void openBoard(id);
      }
      showToast(`删除失败：${String(e)}`);
    }
  }

  // ---------- 历史（撤销 / 重做） ----------
  function pushUndo(snap: CanvasSnap) {
    setUndoStack((prev) => [...prev.slice(-59), snap]);
    setRedoStack([]);
  }

  function undo() {
    if (editingId || !undoStack.length) return;
    const prev = undoStack[undoStack.length - 1];
    const cur = snapOf(docRef.current);
    setUndoStack(undoStack.slice(0, -1));
    setRedoStack([...redoStack.slice(-59), cur]);
    applyDoc(withSnap(docRef.current, prev));
    setSelectedId((sid) => (sid && prev.nodes.some((n) => n.id === sid) ? sid : null));
    scheduleSave();
  }

  function redo() {
    if (editingId || !redoStack.length) return;
    const next = redoStack[redoStack.length - 1];
    const cur = snapOf(docRef.current);
    setUndoStack([...undoStack.slice(-59), cur]);
    setRedoStack(redoStack.slice(0, -1));
    applyDoc(withSnap(docRef.current, next));
    setSelectedId((sid) => (sid && next.nodes.some((n) => n.id === sid) ? sid : null));
    scheduleSave();
  }

  // ---------- 视口 ----------
  function clientToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const el = canvasRef.current;
    const v = docRef.current.view;
    const left = el ? el.getBoundingClientRect().left : 0;
    const top = el ? el.getBoundingClientRect().top : 0;
    return { x: (clientX - left - v.x) / v.zoom, y: (clientY - top - v.y) / v.zoom };
  }

  function zoomAt(clientX: number, clientY: number, factor: number) {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const v = docRef.current.view;
    const zoom = clamp(v.zoom * factor, 0.2, 3);
    if (zoom === v.zoom) return;
    const px = clientX - rect.left;
    const py = clientY - rect.top;
    const k = zoom / v.zoom;
    updateView({ zoom, x: px - (px - v.x) * k, y: py - (py - v.y) * k });
  }

  function zoomAtCenter(factor: number) {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, factor);
  }

  function resetZoom() {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    zoomAt(rect.left + rect.width / 2, rect.top + rect.height / 2, 1 / docRef.current.view.zoom);
  }

  function fitTo(nodes: BNode[], strokes: BStroke[], persist: boolean) {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const box = bboxOf(nodes, strokes);
    if (!box) {
      updateView({ x: Math.round(rect.width / 2 - 100), y: Math.round(rect.height / 2 - 100), zoom: 1 });
      return;
    }
    const padX = 64;
    const padTop = 92;
    const padBottom = 82;
    const bw = Math.max(60, box.maxX - box.minX);
    const bh = Math.max(60, box.maxY - box.minY);
    const zoom = clamp(Math.min((rect.width - padX * 2) / bw, (rect.height - padTop - padBottom) / bh, 1.2), 0.2, 2);
    const x = padX + (rect.width - padX * 2 - bw * zoom) / 2 - box.minX * zoom;
    const y = padTop + (rect.height - padTop - padBottom - bh * zoom) / 2 - box.minY * zoom;
    updateView({ x, y, zoom });
    if (persist) scheduleSave();
  }

  function fitAll() {
    fitTo(docRef.current.nodes, docRef.current.strokes, true);
  }

  function autoLayout() {
    const minds = docRef.current.nodes.filter((n) => n.kind === 'mind');
    if (minds.length < 2) return;
    if (editingId) finishEdit();
    const before = snapOf(docRef.current);
    const nodes = autoLayoutMind(docRef.current.nodes);
    applyDoc({ ...docRef.current, nodes });
    pushUndo(before);
    scheduleSave();
    const moved = nodes.filter((n) => n.kind === 'mind');
    requestAnimationFrame(() => fitTo(moved, [], false));
  }

  // ---------- 节点操作 ----------
  function startEdit(n: BNode) {
    if (editingId === n.id) return;
    if (editingId) finishEdit();
    setSelectedId(n.id);
    editBeforeRef.current = snapOf(docRef.current);
    setEditingId(n.id);
  }

  function finishEdit() {
    const id = editingId;
    if (!id) return;
    setEditingId(null);
    const before = editBeforeRef.current;
    editBeforeRef.current = null;
    if (!before) return;
    const cur = docRef.current.nodes.find((n) => n.id === id);
    const old = before.nodes.find((n) => n.id === id);
    if (cur && old && cur.text !== old.text) pushUndo(before);
  }

  function updateNodeText(id: string, text: string) {
    const d = docRef.current;
    applyDoc({ ...d, nodes: d.nodes.map((n) => (n.id === id ? { ...n, text } : n)) });
    scheduleSave();
  }

  function deleteNode(id: string) {
    const d = docRef.current;
    const target = d.nodes.find((n) => n.id === id);
    if (!target) return;
    const before = snapOf(d);
    const nodes = d.nodes
      .filter((n) => n.id !== id)
      .map((n) => (n.kind === 'mind' && n.parentId === id ? { ...n, parentId: target.parentId } : n));
    applyDoc({ ...d, nodes });
    pushUndo(before);
    if (selectedId === id) setSelectedId(null);
    if (editingId === id) setEditingId(null);
    scheduleSave();
  }

  function ensureVisible(n: BNode) {
    const el = canvasRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    const v = docRef.current.view;
    let { x, y } = v;
    const sx = n.x * v.zoom + x;
    const sy = n.y * v.zoom + y;
    const right = sx + n.w * v.zoom;
    const bottom = sy + n.h * v.zoom;
    const maxRight = rect.width - 28;
    const maxBottom = rect.height - 84;
    if (right > maxRight) x -= right - maxRight + 36;
    if (sx < 18) x += 18 - sx + 24;
    if (bottom > maxBottom) y -= bottom - maxBottom + 36;
    if (sy < 76) y += 76 - sy + 18;
    if (x !== v.x || y !== v.y) updateView({ x, y });
  }

  function addChild(parentId: string) {
    const parent = docRef.current.nodes.find((n) => n.id === parentId);
    if (!parent || parent.kind !== 'mind') return;
    if (editingId) finishEdit();
    const before = snapOf(docRef.current);
    const pos = nextChildPos(docRef.current.nodes, parent);
    const child = makeMind(pos.x, pos.y, parent.color, '子主题', parent.id);
    applyDoc({ ...docRef.current, nodes: [...docRef.current.nodes, child] });
    pushUndo(before);
    setSelectedId(child.id);
    ensureVisible(child);
    scheduleSave();
    editBeforeRef.current = snapOf(docRef.current);
    setEditingId(child.id);
  }

  function addNoteAt(x: number, y: number) {
    if (editingId) finishEdit();
    const before = snapOf(docRef.current);
    const node = makeNote(x - NOTE_W / 2, y - NOTE_H / 2, noteColor);
    applyDoc({ ...docRef.current, nodes: [...docRef.current.nodes, node] });
    pushUndo(before);
    setSelectedId(node.id);
    setTool('select');
    scheduleSave();
    editBeforeRef.current = snapOf(docRef.current);
    setEditingId(node.id);
  }

  function addMindRootAt(x: number, y: number) {
    if (editingId) finishEdit();
    const before = snapOf(docRef.current);
    const node = makeMind(x - MIND_W / 2, y - MIND_H / 2, mindColor, '中心主题', null);
    applyDoc({ ...docRef.current, nodes: [...docRef.current.nodes, node] });
    pushUndo(before);
    setSelectedId(node.id);
    setTool('select');
    scheduleSave();
    editBeforeRef.current = snapOf(docRef.current);
    setEditingId(node.id);
  }

  function pickNoteColor(value: string) {
    const n = selectedId ? docRef.current.nodes.find((x) => x.id === selectedId) : null;
    if (n) {
      if (n.kind === 'note') setNoteColor(value);
      else setMindColor(value);
      if (n.color !== value) {
        const d = docRef.current;
        const before = snapOf(d);
        applyDoc({ ...d, nodes: d.nodes.map((x) => (x.id === n.id ? { ...x, color: value } : x)) });
        pushUndo(before);
        scheduleSave();
      }
      return;
    }
    if (tool === 'mind') setMindColor(value);
    else setNoteColor(value);
  }

  function chooseTool(t: BrainstormTool) {
    if (editingId) finishEdit();
    setTool(t);
    const el = document.activeElement as HTMLElement | null;
    if (el && typeof el.blur === 'function' && el.tagName === 'BUTTON') el.blur();
  }

  function toggleScratch() {
    setScratchOpen((open) => {
      const next = !open;
      try {
        localStorage.setItem(SCRATCH_KEY, next ? '1' : '0');
      } catch {
        /* ignore */
      }
      return next;
    });
  }

  // ---------- 指针交互 ----------
  function beginPan(e: React.PointerEvent, clearOnClick: boolean) {
    if (e.button === 1) e.preventDefault();
    const v = docRef.current.view;
    interactionRef.current = { type: 'pan', startX: e.clientX, startY: e.clientY, viewX: v.x, viewY: v.y, moved: false, clearOnClick };
  }

  function eraseAt(clientX: number, clientY: number) {
    const it = interactionRef.current;
    if (!it || it.type !== 'erase') return;
    const el = document.elementFromPoint(clientX, clientY) as Element | null;
    const hit = el?.closest?.('[data-stroke-id]') as HTMLElement | null;
    const sid = hit?.dataset?.strokeId;
    if (!sid) return;
    const d = docRef.current;
    if (!d.strokes.some((s) => s.id === sid)) return;
    if (!it.erased) {
      pushUndo(it.before);
      it.erased = true;
    }
    applyDoc({ ...d, strokes: d.strokes.filter((s) => s.id !== sid) });
  }

  function onCanvasPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button === 1) {
      beginPan(e, false);
      return;
    }
    if (e.button !== 0) return;
    const active: BrainstormTool = spaceRef.current ? 'hand' : tool;

    if (active === 'hand') {
      beginPan(e, false);
      return;
    }
    if (active === 'select') {
      beginPan(e, true);
      return;
    }
    if (active === 'note' || active === 'mind') {
      e.preventDefault();
      const p = clientToWorld(e.clientX, e.clientY);
      if (active === 'note') addNoteAt(p.x, p.y);
      else addMindRootAt(p.x, p.y);
      return;
    }
    if (active === 'pen') {
      e.preventDefault();
      if (editingId) finishEdit();
      setSelectedId(null);
      const before = snapOf(docRef.current);
      const p = clientToWorld(e.clientX, e.clientY);
      const stroke: BStroke = {
        id: uid('s'),
        color: penColor,
        width: penWidth,
        points: [[round1(p.x), round1(p.y)]],
      };
      applyDoc({ ...docRef.current, strokes: [...docRef.current.strokes, stroke] });
      pushUndo(before);
      interactionRef.current = { type: 'draw', strokeId: stroke.id };
      return;
    }
    if (active === 'eraser') {
      if (editingId) finishEdit();
      setSelectedId(null);
      const it: Interaction = { type: 'erase', before: snapOf(docRef.current), erased: false };
      interactionRef.current = it;
      eraseAt(e.clientX, e.clientY);
    }
  }

  function onNodePointerDown(e: React.PointerEvent, n: BNode) {
    if (e.button !== 0) return;
    if (editingId === n.id) {
      e.stopPropagation();
      return;
    }
    const active: BrainstormTool = spaceRef.current ? 'hand' : tool;
    if (active === 'hand') {
      e.stopPropagation();
      beginPan(e, false);
      return;
    }
    if (active !== 'select') return;
    e.stopPropagation();
    if (editingId) finishEdit();
    setSelectedId(n.id);
    interactionRef.current = {
      type: 'drag',
      id: n.id,
      startX: e.clientX,
      startY: e.clientY,
      origX: n.x,
      origY: n.y,
      zoom: docRef.current.view.zoom,
      before: snapOf(docRef.current),
      moved: false,
    };
  }

  function handleGlobalMove(e: PointerEvent) {
    const it = interactionRef.current;
    if (!it) return;
    if (it.type === 'pan') {
      const dx = e.clientX - it.startX;
      const dy = e.clientY - it.startY;
      if (!it.moved && Math.hypot(dx, dy) > 3) it.moved = true;
      if (it.moved) {
        const d = docRef.current;
        applyDoc({ ...d, view: { ...d.view, x: it.viewX + dx, y: it.viewY + dy } });
      }
      return;
    }
    if (it.type === 'drag') {
      const dx = (e.clientX - it.startX) / it.zoom;
      const dy = (e.clientY - it.startY) / it.zoom;
      if (!it.moved && Math.hypot(e.clientX - it.startX, e.clientY - it.startY) > 3) it.moved = true;
      if (it.moved) {
        const d = docRef.current;
        applyDoc({
          ...d,
          nodes: d.nodes.map((n) => (n.id === it.id ? { ...n, x: Math.round(it.origX + dx), y: Math.round(it.origY + dy) } : n)),
        });
      }
      return;
    }
    if (it.type === 'draw') {
      const d = docRef.current;
      const stroke = d.strokes.find((s) => s.id === it.strokeId);
      if (!stroke) return;
      const p = clientToWorld(e.clientX, e.clientY);
      const last = stroke.points[stroke.points.length - 1];
      const minDist = 1.1 / d.view.zoom;
      if (last && Math.hypot(p.x - last[0], p.y - last[1]) < minDist) return;
      const nextPoint: [number, number] = [round1(p.x), round1(p.y)];
      applyDoc({
        ...d,
        strokes: d.strokes.map((s) => (s.id === it.strokeId ? { ...s, points: [...s.points, nextPoint] } : s)),
      });
      return;
    }
    if (it.type === 'erase') {
      eraseAt(e.clientX, e.clientY);
    }
  }

  function handleGlobalUp() {
    const it = interactionRef.current;
    if (!it) return;
    interactionRef.current = null;
    if (it.type === 'pan') {
      if (!it.moved && it.clearOnClick) {
        if (editingId) finishEdit();
        setSelectedId(null);
      }
      return;
    }
    if (it.type === 'drag') {
      if (it.moved) {
        pushUndo(it.before);
        scheduleSave();
      }
      return;
    }
    if (it.type === 'draw') {
      const d = docRef.current;
      const s = d.strokes.find((x) => x.id === it.strokeId);
      if (s && s.points.length === 1) {
        const [x, y] = s.points[0];
        applyDoc({
          ...d,
          strokes: d.strokes.map((z) => (z.id === s.id ? { ...z, points: [[x, y], [round1(x + 0.2), round1(y + 0.2)]] } : z)),
        });
      }
      scheduleSave();
      return;
    }
    if (it.type === 'erase') {
      if (it.erased) scheduleSave();
    }
  }

  function handleWheel(e: WheelEvent) {
    if (!boardRef.current) return;
    const el = canvasRef.current;
    if (!el) return;
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      zoomAt(e.clientX, e.clientY, Math.exp(-e.deltaY * 0.0018));
    } else {
      e.preventDefault();
      const d = docRef.current;
      const dx = e.shiftKey ? -e.deltaY : -e.deltaX;
      const dy = e.shiftKey ? 0 : -e.deltaY;
      applyDoc({ ...d, view: { ...d.view, x: d.view.x + dx, y: d.view.y + dy } });
    }
  }

  function handleKeyDown(e: KeyboardEvent) {
    const t = e.target as HTMLElement | null;
    const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
    const mod = e.ctrlKey || e.metaKey;
    if (typing) {
      if (mod && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void requestSave();
      }
      return;
    }
    if (!boardRef.current) return;
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      void requestSave();
      return;
    }
    if (mod && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if (mod && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if (e.code === 'Space') {
      const tag = t?.tagName;
      if (tag === 'BUTTON' || tag === 'A') return;
      e.preventDefault();
      if (!spaceRef.current) {
        spaceRef.current = true;
        setSpaceHeld(true);
      }
      return;
    }
    if (e.key === 'Escape') {
      if (editingId) finishEdit();
      else {
        setSelectedId(null);
        setTool('select');
      }
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      if (selectedId && !editingId) {
        e.preventDefault();
        deleteNode(selectedId);
      }
      return;
    }
    if (e.key === 'Tab' && selectedId && !editingId) {
      const n = docRef.current.nodes.find((x) => x.id === selectedId);
      if (n && n.kind === 'mind') {
        e.preventDefault();
        addChild(n.id);
      }
      return;
    }
    if (!mod && !e.altKey) {
      const k = e.key.toLowerCase();
      if (k === 'v') setTool('select');
      else if (k === 'h') setTool('hand');
      else if (k === 'n') setTool('note');
      else if (k === 'm') setTool('mind');
      else if (k === 'p') setTool('pen');
      else if (k === 'e') setTool('eraser');
    }
  }

  function handleKeyUp(e: KeyboardEvent) {
    if (e.code === 'Space' && spaceRef.current) {
      spaceRef.current = false;
      setSpaceHeld(false);
    }
  }

  // 全局监听通过 latest 转发，避免闭包过期
  const latest = useRef({
    move: (e: PointerEvent) => handleGlobalMove(e),
    up: () => handleGlobalUp(),
    keydown: (e: KeyboardEvent) => handleKeyDown(e),
    keyup: (e: KeyboardEvent) => handleKeyUp(e),
    wheel: (e: WheelEvent) => handleWheel(e),
  });
  latest.current = {
    move: handleGlobalMove,
    up: handleGlobalUp,
    keydown: handleKeyDown,
    keyup: handleKeyUp,
    wheel: handleWheel,
  };

  useEffect(() => {
    const mv = (e: PointerEvent) => latest.current.move(e);
    const up = () => latest.current.up();
    const kd = (e: KeyboardEvent) => latest.current.keydown(e);
    const ku = (e: KeyboardEvent) => latest.current.keyup(e);
    window.addEventListener('pointermove', mv);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    return () => {
      window.removeEventListener('pointermove', mv);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('keydown', kd);
      window.removeEventListener('keyup', ku);
    };
  }, []);

  // 画布存在时挂载非被动滚轮监听（需要 preventDefault）
  const boardId = board?.id ?? null;
  useEffect(() => {
    const el = canvasRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => latest.current.wheel(e);
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [boardId]);

  // 进入编辑时聚焦文本框
  useEffect(() => {
    if (!editingId) return;
    const el = editRef.current;
    if (!el) return;
    el.focus({ preventScroll: true });
    if (el.value === '中心主题' || el.value === '子主题') {
      el.select();
    } else {
      const len = el.value.length;
      try {
        el.setSelectionRange(len, len);
      } catch {
        /* ignore */
      }
    }
  }, [editingId]);

  // 初次加载画布列表
  useEffect(() => {
    let alive = true;
    api
      .brainstormList()
      .then((list) => {
        if (!alive) return;
        setMetas(list);
        setLoaded(true);
        if (list.length > 0) void openBoard(list[0].id);
      })
      .catch((e) => {
        if (!alive) return;
        setLoaded(true);
        showToast(`加载画布列表失败：${String(e)}`);
      });
    return () => {
      alive = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // 离开模块时把未保存的修改落盘
  useEffect(
    () => () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
        saveTimerRef.current = null;
      }
      if (dirtyRef.current) void requestSave();
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  // ---------- 渲染辅助 ----------
  const activeTool: BrainstormTool = spaceHeld ? 'hand' : tool;
  const penMode = activeTool === 'pen' || activeTool === 'eraser';
  const nodes = doc.nodes;
  const mindNodes = nodes.filter((n) => n.kind === 'mind');
  const selectedNode = selectedId ? nodes.find((n) => n.id === selectedId) ?? null : null;
  const orderedNodes = [...nodes].sort((a, b) => Number(a.id === selectedId) - Number(b.id === selectedId));
  const swatchActive = selectedNode ? selectedNode.color : activeTool === 'mind' ? mindColor : noteColor;

  const mindById = new Map<string, BNode>();
  for (const n of mindNodes) mindById.set(n.id, n);
  const links: { key: string; d: string; color: string }[] = [];
  for (const n of mindNodes) {
    if (!n.parentId) continue;
    const p = mindById.get(n.parentId);
    if (!p) continue;
    const forward = n.x + n.w / 2 >= p.x + p.w / 2;
    const sx = forward ? p.x + p.w : p.x;
    const sy = p.y + p.h / 2;
    const ex = forward ? n.x : n.x + n.w;
    const ey = n.y + n.h / 2;
    const bend = Math.max(34, Math.abs(ex - sx) * 0.45) * (forward ? 1 : -1);
    links.push({
      key: `${p.id}->${n.id}`,
      d: `M ${sx} ${sy} C ${sx + bend} ${sy}, ${ex - bend} ${ey}, ${ex} ${ey}`,
      color: p.color,
    });
  }

  const saveLabel =
    saveState === 'saving'
      ? '保存中…'
      : saveState === 'dirty'
        ? '未保存…'
        : saveState === 'error'
          ? '保存失败，点击重试'
          : saveState === 'saved'
            ? savedAt
              ? `已保存 ${savedAt}`
              : '已保存'
            : '';

  const scratchPanel = (
    <aside className="bs-scratch" aria-label="速记" onPointerDown={(e) => e.stopPropagation()}>
      <div className="bs-scratch-head">
        <b>
          <NotebookPen size={14} strokeWidth={2} /> 速记
        </b>
        <span>随画布自动保存</span>
        <button className="icon-btn small" onClick={toggleScratch} aria-label="收起速记" title="收起速记">
          <X size={12} strokeWidth={2.2} />
        </button>
      </div>
      <textarea
        className="bs-scratch-text"
        value={doc.scratch}
        spellCheck={false}
        placeholder={'临时记点东西…\n\n· 会议要点\n· 突然想到的点子\n· 要确认的问题\n\n只保存在本机，不用整理格式。'}
        onChange={(e) => {
          const text = e.target.value;
          applyDoc({ ...docRef.current, scratch: text });
          scheduleSave();
        }}
      />
      <div className="bs-scratch-foot">
        <span>{doc.scratch.length} 字</span>
        <span>方便时再把要点贴到便签上</span>
      </div>
    </aside>
  );

  const renderNote = (n: BNode) => {
    const editing = editingId === n.id;
    const selected = selectedId === n.id;
    return (
      <div
        key={n.id}
        className={`bs-node bs-note ${selected ? 'selected' : ''} ${editing ? 'editing' : ''}`}
        style={{ left: n.x, top: n.y, width: n.w, height: n.h, ['--bs-c' as string]: n.color, ['--bs-ink' as string]: inkFor(n.color) }}
        onPointerDown={(e) => onNodePointerDown(e, n)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          startEdit(n);
        }}
      >
        <textarea
          ref={editing ? editRef : undefined}
          className="bs-note-text"
          value={n.text}
          readOnly={!editing}
          tabIndex={editing ? 0 : -1}
          spellCheck={false}
          placeholder="写点想法…"
          onChange={(e) => updateNodeText(n.id, e.target.value)}
          onBlur={() => {
            if (editingId === n.id) finishEdit();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') {
              e.preventDefault();
              (e.target as HTMLTextAreaElement).blur();
            } else if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
              e.preventDefault();
              (e.target as HTMLTextAreaElement).blur();
            }
          }}
        />
        {selected && !editing ? (
          <button
            type="button"
            className="bs-node-del"
            title="删除便签（Delete）"
            aria-label="删除便签"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation();
              deleteNode(n.id);
            }}
          >
            <X size={11} strokeWidth={2.6} />
          </button>
        ) : null}
      </div>
    );
  };

  const renderMind = (n: BNode) => {
    const editing = editingId === n.id;
    const selected = selectedId === n.id;
    return (
      <div
        key={n.id}
        className={`bs-node bs-mind ${n.parentId ? '' : 'root'} ${selected ? 'selected' : ''} ${editing ? 'editing' : ''}`}
        style={{ left: n.x, top: n.y, width: n.w, height: n.h, ['--bs-c' as string]: n.color, ['--bs-ink' as string]: inkFor(n.color) }}
        onPointerDown={(e) => onNodePointerDown(e, n)}
        onDoubleClick={(e) => {
          e.stopPropagation();
          startEdit(n);
        }}
      >
        {editing ? (
          <textarea
            ref={editRef}
            className="bs-mind-text"
            value={n.text}
            spellCheck={false}
            placeholder="主题"
            onChange={(e) => updateNodeText(n.id, e.target.value)}
            onBlur={() => {
              if (editingId === n.id) finishEdit();
            }}
            onKeyDown={(e) => {
              if (e.key === 'Escape' || (e.key === 'Enter' && !e.shiftKey)) {
                e.preventDefault();
                (e.target as HTMLTextAreaElement).blur();
              }
            }}
          />
        ) : (
          <div className="bs-mind-label">{n.text || '主题'}</div>
        )}
        {selected && !editing ? (
          <div className="bs-mind-bar" onPointerDown={(e) => e.stopPropagation()}>
            <button
              type="button"
              title="添加子节点（Tab）"
              onClick={(e) => {
                e.stopPropagation();
                addChild(n.id);
              }}
            >
              <Plus size={12} strokeWidth={2.5} /> 子节点
            </button>
            <button
              type="button"
              className="danger"
              title="删除节点（Delete）"
              aria-label="删除节点"
              onClick={(e) => {
                e.stopPropagation();
                deleteNode(n.id);
              }}
            >
              <Trash2 size={12} strokeWidth={2} />
            </button>
          </div>
        ) : null}
      </div>
    );
  };

  // ---------- 页面 ----------
  return (
    <div className="module-page bs-page">
      <header className="module-head">
        <div>
          <h1>头脑风暴</h1>
          <p className="module-sub">随手涂画、贴便签做临时记录、拉一张思维导图梳理结构 · 都在同一张无限画布上，自动保存在本机</p>
        </div>
        <div className="module-actions">
          <span className="module-count">{metas.length} 张画布</span>
          <button className="btn primary small" onClick={() => void createBoard('blank')} disabled={busyNew}>
            <Plus size={15} strokeWidth={2.3} /> 新建画布
          </button>
        </div>
      </header>

      <div className="module-body bs-body">
        <aside className="bs-side">
          <div className="bs-side-title">
            <span>我的画布</span>
            <b>{metas.length}</b>
          </div>
          <div className="bs-board-list">
            {metas.length === 0 ? <div className="bs-board-empty">{loaded ? '还没有画布' : '正在读取…'}</div> : null}
            {metas.map((m) => (
              <div key={m.id} className={`bs-board-wrap ${m.id === board?.id ? 'active' : ''}`}>
                <button className="bs-board-row" onClick={() => void openBoard(m.id)} title={m.title}>
                  <span className="bs-board-main">
                    <span className="bs-board-name">{m.title}</span>
                    <span className="bs-board-sub">
                      {m.itemCount > 0 ? `${m.itemCount} 项内容` : '空白画布'} · {formatUpdated(m.updatedAt) || '—'}
                    </span>
                  </span>
                </button>
                <button
                  type="button"
                  className={`bs-board-del ${confirmDelId === m.id ? 'confirm' : ''}`}
                  title={confirmDelId === m.id ? '再点一次确认删除' : '删除画布'}
                  aria-label="删除画布"
                  onClick={() => void removeBoard(m.id)}
                >
                  {confirmDelId === m.id ? <Check size={12} strokeWidth={2.4} /> : <Trash2 size={12} strokeWidth={1.9} />}
                </button>
              </div>
            ))}
          </div>
          <div className="bs-side-foot">
            <button className="btn ghost small full" onClick={() => void createBoard('blank')} disabled={busyNew}>
              <Plus size={14} strokeWidth={2.2} /> 新建空白画布
            </button>
          </div>
        </aside>

        {!loaded || opening ? (
          <div className="bs-loading">
            <div className="spinner dark" /> 正在打开画布…
          </div>
        ) : !board ? (
          <div className="bs-welcome">
            <div className="empty-art">
              <BrainCircuit size={44} strokeWidth={1.35} />
            </div>
            <h2>把脑子里的想法倒出来</h2>
            <p>画图、临时记录、思维导图，都在这张无限画布上完成。不必先想好结构，选一个起点开始：</p>
            <div className="bs-tpl-grid">
              {TEMPLATES.map((t) => (
                <button
                  key={t.key}
                  className="bs-tpl-card"
                  style={{ ['--tpl' as string]: t.tone }}
                  onClick={() => void createBoard(t.key)}
                  disabled={busyNew}
                >
                  <span className="bs-tpl-icon">{t.icon}</span>
                  <b>{t.title}</b>
                  <small>{t.desc}</small>
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="bs-main">
            <div className="bs-main-bar">
              <input
                className="bs-title-input"
                value={title}
                maxLength={60}
                placeholder="未命名画布"
                aria-label="画布名称"
                onChange={(e) => {
                  applyTitle(e.target.value);
                  scheduleSave();
                }}
                onBlur={() => {
                  if (!title.trim()) {
                    applyTitle('未命名画布');
                    scheduleSave();
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === 'Escape') (e.target as HTMLInputElement).blur();
                }}
              />
              {saveState === 'error' ? (
                <button type="button" className={`bs-save ${saveState}`} onClick={() => void requestSave()} title="点击重试保存">
                  {saveLabel}
                </button>
              ) : saveLabel ? (
                <span className={`bs-save ${saveState}`} title="画布会自动保存到本机">
                  {saveState === 'saved' ? <Check size={12} strokeWidth={2.4} /> : null}
                  {saveLabel}
                </span>
              ) : null}
              <span className="bs-bar-spacer" />
              <button
                type="button"
                className={`bs-scratch-toggle ${scratchOpen ? 'active' : ''}`}
                title="打开 / 收起速记（临时记录）"
                aria-pressed={scratchOpen}
                onClick={toggleScratch}
              >
                <NotebookPen size={14} strokeWidth={2} />
                <span>速记</span>
                {!scratchOpen && doc.scratch.trim() ? <i className="bs-dot" aria-hidden="true" /> : null}
              </button>
            </div>

            <div className="bs-main-body">
            <div
              ref={canvasRef}
              className={`bs-canvas tool-${activeTool}`}
              onPointerDown={onCanvasPointerDown}
              onContextMenu={(e) => e.preventDefault()}
            >
              <div
                className="bs-world"
                style={{ transform: `translate(${doc.view.x}px, ${doc.view.y}px) scale(${doc.view.zoom})` }}
              >
                <svg className="bs-links" aria-hidden="true">
                  {links.map((l) => (
                    <path
                      key={l.key}
                      d={l.d}
                      className="bs-link"
                      stroke={l.color}
                      style={{ stroke: `color-mix(in srgb, ${l.color} 68%, var(--ink))` }}
                    />
                  ))}
                </svg>
                <svg className="bs-strokes">
                  {doc.strokes.map((s) => {
                    const d = strokePath(s);
                    return (
                      <g key={s.id}>
                        {activeTool === 'eraser' ? (
                          <path
                            className="bs-stroke-hit"
                            data-stroke-id={s.id}
                            d={d}
                            stroke="transparent"
                            strokeWidth={s.width + 16}
                            fill="none"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                          />
                        ) : null}
                        <path d={d} stroke={s.color} strokeWidth={s.width} fill="none" strokeLinecap="round" strokeLinejoin="round" />
                      </g>
                    );
                  })}
                </svg>
                {orderedNodes.map((n) => (n.kind === 'note' ? renderNote(n) : renderMind(n)))}
              </div>

              {/* 顶部居中：工具栏 */}
              <div className="bs-toolbar bs-overlay" role="toolbar" aria-label="画布工具" onPointerDown={(e) => e.stopPropagation()}>
                {TOOLS.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    className={`bs-tool ${activeTool === t.key ? 'active' : ''}`}
                    title={`${t.label}（${t.hint}）`}
                    aria-label={t.label}
                    aria-pressed={activeTool === t.key}
                    onClick={() => chooseTool(t.key)}
                  >
                    {t.icon}
                  </button>
                ))}
                <span className="bs-divider" />
                {penMode ? (
                  <>
                    <div className="bs-swatches" aria-label="画笔颜色">
                      {PEN_COLORS.map((c) => (
                        <button
                          key={c.value}
                          type="button"
                          className={`bs-swatch ${penColor === c.value ? 'active' : ''}`}
                          style={{ background: c.value }}
                          title={c.name}
                          aria-label={c.name}
                          onClick={() => setPenColor(c.value)}
                        />
                      ))}
                    </div>
                    <span className="bs-divider" />
                    <div className="bs-widths" aria-label="画笔粗细">
                      {PEN_WIDTHS.map((w) => (
                        <button
                          key={w.value}
                          type="button"
                          className={`bs-width ${penWidth === w.value ? 'active' : ''}`}
                          title={`画笔${w.name}`}
                          aria-label={`画笔${w.name}`}
                          onClick={() => setPenWidth(w.value)}
                        >
                          <i style={{ width: Math.max(4, w.value * 1.3), height: Math.max(4, w.value * 1.3), background: penColor }} />
                        </button>
                      ))}
                    </div>
                  </>
                ) : (
                  <div className="bs-swatches" aria-label="节点颜色">
                    {NOTE_COLORS.map((c) => (
                      <button
                        key={c.value}
                        type="button"
                        className={`bs-swatch ${swatchActive === c.value ? 'active' : ''}`}
                        style={{ background: c.value }}
                        title={selectedNode ? `设为${c.name}` : c.name}
                        aria-label={c.name}
                        onClick={() => pickNoteColor(c.value)}
                      />
                    ))}
                  </div>
                )}
                <span className="bs-divider" />
                <button
                  type="button"
                  className="bs-tool"
                  title="撤销（Ctrl+Z）"
                  aria-label="撤销"
                  disabled={!undoStack.length || !!editingId}
                  onClick={undo}
                >
                  <Undo2 size={16} strokeWidth={2} />
                </button>
                <button
                  type="button"
                  className="bs-tool"
                  title="重做（Ctrl+Shift+Z）"
                  aria-label="重做"
                  disabled={!redoStack.length || !!editingId}
                  onClick={redo}
                >
                  <Redo2 size={16} strokeWidth={2} />
                </button>
                <span className="bs-divider" />
                <button
                  type="button"
                  className="bs-tool"
                  title={mindNodes.length > 1 ? '自动整理导图' : '有 2 个以上思维导图节点时可用'}
                  aria-label="自动整理导图"
                  disabled={mindNodes.length < 2}
                  onClick={autoLayout}
                >
                  <Workflow size={16} strokeWidth={2} />
                </button>
              </div>

              {/* 左下：操作提示 */}
              <div className="bs-hint">{HINTS[activeTool]}</div>

              {/* 右下：缩放 */}
              <div className="bs-zoombar bs-overlay" onPointerDown={(e) => e.stopPropagation()}>
                <button type="button" title="缩小" aria-label="缩小" onClick={() => zoomAtCenter(1 / 1.2)}>
                  <Minus size={14} strokeWidth={2.2} />
                </button>
                <button type="button" className="bs-zoom-val" title="重置为 100%" onClick={resetZoom}>
                  {Math.round(doc.view.zoom * 100)}%
                </button>
                <button type="button" title="放大" aria-label="放大" onClick={() => zoomAtCenter(1.2)}>
                  <Plus size={14} strokeWidth={2.2} />
                </button>
                <span className="bs-divider" />
                <button type="button" title="适应全部内容" aria-label="适应全部内容" onClick={fitAll}>
                  <Maximize2 size={14} strokeWidth={2} />
                </button>
              </div>
            </div>
            {scratchOpen ? scratchPanel : null}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
