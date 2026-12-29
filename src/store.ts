import { create } from 'zustand';
import { api, type FsNode, type PreviewResult, type Project, type ScanResult, type Theme, type VersionGroup } from './api';
import { applySettings, loadSettings, saveSettings, type AppSettings } from './lib/theme';

export type ModuleKey = 'overview' | 'projects' | 'brainstorm' | 'gantt' | 'todos' | 'knowledge' | 'library';

export interface Selection {
  node: FsNode;
  group?: VersionGroup;
}

/** 从总览跳转到某个项目的指定视图（导图 / 评审记录 / 日报周报），由 Workspace 消费 */
export interface PendingProjectView {
  projectId: string;
  view: 'map' | 'reviews' | 'reports';
  reportKind?: 'daily' | 'weekly';
  reportBackfill?: boolean;
}

interface AppStore {
  projects: Project[];
  activeId: string | null;
  scan: ScanResult | null;
  themes: Theme[];
  loading: boolean;
  scanning: boolean;
  selected: Selection | null;
  preview: PreviewResult | null;
  previewLoading: boolean;
  collapsed: Record<string, boolean>;
  toast: string | null;

  activeModule: ModuleKey;
  /** 由总览发起的项目内视图跳转请求（Workspace 挂载后读取并清除） */
  pendingProjectView: PendingProjectView | null;
  requestProjectView: (v: PendingProjectView) => void;
  clearPendingProjectView: () => void;
  settings: AppSettings;
  settingsOpen: boolean;
  /** 菜单「文件 › 新建项目」/ ⌘N 的待处理请求（等首页挂载后弹出新建项目表单） */
  pendingNewProject: boolean;
  requestNewProject: () => void;
  clearNewProject: () => void;

  init: () => Promise<void>;
  refreshProjects: () => Promise<void>;
  openProject: (id: string) => Promise<void>;
  closeProject: () => void;
  rescan: (silent?: boolean) => Promise<void>;
  toggleCollapsed: (id: string, defaultCollapsed?: boolean) => void;
  setCollapsedMany: (patch: Record<string, boolean>) => void;
  selectNode: (node: FsNode, group?: VersionGroup) => Promise<void>;
  clearSelection: () => void;
  previewPath: (path: string) => Promise<void>;
  setFinal: (group: VersionGroup, path: string) => Promise<void>;
  refreshThemes: () => Promise<void>;
  showToast: (msg: string) => void;

  setModule: (m: ModuleKey) => void;
  setSettingsOpen: (open: boolean) => void;
  updateSettings: (patch: Partial<AppSettings>) => void;
}

const previewCache = new Map<string, PreviewResult>();

export function findNode(nodes: FsNode[], id: string): FsNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.children.length) {
      const r = findNode(n.children, id);
      if (r) return r;
    }
  }
  return null;
}

let toastTimer: ReturnType<typeof setTimeout> | null = null;

const initialSettings = loadSettings();
applySettings(initialSettings);

export const useStore = create<AppStore>((set, get) => ({
  projects: [],
  activeId: null,
  scan: null,
  themes: [],
  loading: true,
  scanning: false,
  selected: null,
  preview: null,
  previewLoading: false,
  collapsed: {},
  toast: null,

  activeModule: 'overview',
  pendingProjectView: null,
  settings: initialSettings,
  settingsOpen: false,
  pendingNewProject: false,

  init: async () => {
    set({ loading: true });
    try {
      const projects = await api.listProjects();
      set({ projects, loading: false });
    } catch (e) {
      set({ loading: false });
      get().showToast(`加载项目失败：${String(e)}`);
    }
  },

  refreshProjects: async () => {
    const projects = await api.listProjects();
    set({ projects });
  },

  openProject: async (id) => {
    set({ activeModule: 'projects', activeId: id, scan: null, themes: [], selected: null, preview: null, collapsed: {}, scanning: true });
    try {
      const [scan, themes] = await Promise.all([api.scanProject(id), api.listThemes(id)]);
      if (get().activeId === id) set({ scan, themes, scanning: false });
    } catch (e) {
      set({ scanning: false });
      get().showToast(`打开项目失败：${String(e)}`);
    }
  },

  closeProject: () => {
    set({ activeId: null, scan: null, themes: [], selected: null, preview: null, collapsed: {} });
  },

  rescan: async (silent = false) => {
    const id = get().activeId;
    if (!id) return;
    if (!silent) set({ scanning: true });
    try {
      const scan = await api.scanProject(id);
      if (get().activeId !== id) return;
      const sel = get().selected;
      let nextSel: Selection | null = sel;
      if (sel && sel.node.kind !== 'theme' && sel.node.kind !== 'project') {
        const fresh = findNode(scan.roots, sel.node.id) ?? findNode(scan.roots, `file:${sel.node.path}`) ?? null;
        if (fresh) {
          if (fresh.kind === 'group') {
            const g = scan.groups.find((x) => `group:${x.key}` === fresh.id);
            nextSel = { node: fresh, group: g };
          } else {
            nextSel = { node: fresh };
          }
        } else {
          // 之前选中的文件 / 文件夹已被移动或删除
          nextSel = null;
        }
      }
      // 文件内容可能刚被修改过：清空预览缓存，并在选中文件仍然存在时重新读取预览
      previewCache.clear();
      set({
        scan,
        scanning: false,
        selected: nextSel,
        ...(nextSel ? {} : { preview: null, previewLoading: false }),
      });
      if (nextSel && nextSel.node.path && ['file', 'group', 'theme-item'].includes(nextSel.node.kind)) {
        void get().previewPath(nextSel.node.path);
      }
    } catch (e) {
      set({ scanning: false });
      if (!silent) get().showToast(`扫描文件夹失败：${String(e)}`);
    }
  },

  toggleCollapsed: (id, defaultCollapsed = false) => {
    const collapsed = { ...get().collapsed };
    const cur = collapsed[id] ?? defaultCollapsed;
    collapsed[id] = !cur;
    set({ collapsed });
  },

  setCollapsedMany: (patch) => {
    set({ collapsed: { ...get().collapsed, ...patch } });
  },

  selectNode: async (node, group) => {
    set({ selected: { node, group } });
    if (!node.path || node.kind === 'dir') {
      set({ preview: null, previewLoading: false });
      return;
    }
    await get().previewPath(node.path);
  },

  clearSelection: () => set({ selected: null, preview: null, previewLoading: false }),

  previewPath: async (path) => {
    const cached = previewCache.get(path);
    if (cached) {
      set({ preview: cached, previewLoading: false });
      return;
    }
    set({ previewLoading: true, preview: null });
    try {
      const res = await api.previewFile(path);
      previewCache.set(path, res);
      if (get().selected?.node.path === path) {
        set({ preview: res, previewLoading: false });
      }
    } catch (e) {
      if (get().selected?.node.path === path) set({ previewLoading: false });
      get().showToast(`预览失败：${String(e)}`);
    }
  },

  setFinal: async (group, path) => {
    const id = get().activeId;
    if (!id) return;
    try {
      const updated = await api.setVersionFinal(id, group.key, path);
      previewCache.delete(path);
      const sel = get().selected;
      let nextSel = sel;
      if (sel && sel.node.kind === 'group' && `group:${group.key}` === sel.node.id) {
        const fresh = findNode(updated.roots, sel.node.id);
        if (fresh) {
          nextSel = { node: fresh, group: updated.groups.find((g) => g.key === group.key) };
        }
      }
      set({ scan: updated, selected: nextSel });
      get().showToast(`已把「${path.split(/[\\/]/).pop()}」设为定稿`);
    } catch (e) {
      get().showToast(`设置定稿失败：${String(e)}`);
    }
  },

  refreshThemes: async () => {
    const id = get().activeId;
    if (!id) return;
    const themes = await api.listThemes(id);
    set({ themes });
  },

  showToast: (msg) => {
    set({ toast: msg });
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => set({ toast: null }), 2600);
  },

  setModule: (m) => set({ activeModule: m }),
  requestProjectView: (v) => set({ pendingProjectView: v, activeModule: 'projects' }),
  clearPendingProjectView: () => set({ pendingProjectView: null }),
  setSettingsOpen: (open) => set({ settingsOpen: open }),
  // 菜单 / 快捷键 / 总览的「新建项目」：无论当前是否打开着某个项目，都回到项目列表并弹出新建表单
  requestNewProject: () =>
    set({
      activeModule: 'projects',
      activeId: null,
      scan: null,
      themes: [],
      selected: null,
      preview: null,
      collapsed: {},
      pendingNewProject: true,
    }),
  clearNewProject: () => set({ pendingNewProject: false }),
  updateSettings: (patch) => {
    const next = { ...get().settings, ...patch };
    saveSettings(next);
    applySettings(next);
    set({ settings: next });
  },
}));
