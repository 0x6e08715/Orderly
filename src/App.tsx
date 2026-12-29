import { useEffect } from 'react';
import { listen } from '@tauri-apps/api/event';
import Sidebar from './components/Sidebar';
import Overview from './components/Overview';
import Home from './components/Home';
import Workspace from './components/Workspace';
import Library from './components/Library';
import Knowledge from './components/Knowledge';
import Todos from './components/Todos';
import Brainstorm from './components/Brainstorm';
import Gantt from './components/Gantt';
import SettingsModal from './components/SettingsModal';
import { useStore, type ModuleKey } from './store';
import { applySettings } from './lib/theme';

/** 菜单栏（原生菜单）与快捷键共用的动作：发一个 window 事件给当前视图处理 */
function emitWindow(name: string) {
  window.dispatchEvent(new CustomEvent(name));
}

export default function App() {
  const init = useStore((s) => s.init);
  const activeModule = useStore((s) => s.activeModule);
  const activeId = useStore((s) => s.activeId);
  const scan = useStore((s) => s.scan);
  const toast = useStore((s) => s.toast);
  const settings = useStore((s) => s.settings);
  const settingsOpen = useStore((s) => s.settingsOpen);

  useEffect(() => {
    void init();
  }, [init]);

  // apply theme (light / dark / follow system) + accent
  useEffect(() => {
    applySettings(settings);
    if (settings.themeMode !== 'system') return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => applySettings(useStore.getState().settings);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, [settings]);

  // native menu bar events (see src-tauri/src/lib.rs) + 项目文件夹变化自动刷新
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    let unlistenWatch: (() => void) | undefined;
    let cancelled = false;
    let pendingIds = new Set<string>();
    let watchTimer: ReturnType<typeof setTimeout> | null = null;
    listen<string>('app-menu', (event) => {
      const id = event.payload;
      const st = useStore.getState();
      switch (id) {
        case 'about':
        case 'settings':
          st.setSettingsOpen(true);
          break;
        case 'new-project':
          st.requestNewProject();
          break;
        case 'refresh':
          if (st.activeModule === 'projects' && st.activeId) void st.rescan();
          else emitWindow('orderly:refresh');
          break;
        case 'back':
          st.setModule('projects');
          st.closeProject();
          break;
        case 'mod-projects':
        case 'mod-brainstorm':
        case 'mod-gantt':
        case 'mod-todos':
        case 'mod-knowledge':
        case 'mod-library':
          st.setModule(id.replace('mod-', '') as ModuleKey);
          break;
        case 'search':
          emitWindow('orderly:focus-search');
          break;
        case 'theme-light':
          st.updateSettings({ themeMode: 'light' });
          break;
        case 'theme-dark':
          st.updateSettings({ themeMode: 'dark' });
          break;
        case 'theme-system':
          st.updateSettings({ themeMode: 'system' });
          break;
        default:
          break;
      }
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlisten = fn;
      })
      .catch(() => {
        /* not running inside Tauri (e.g. plain vite preview) */
      });
    // 后端 watcher 每 4 秒对比项目文件夹指纹，变化时推送变化的项目 id；当前打开的项目自动重新扫描
    listen<string[]>('projects-changed', (event) => {
      const st = useStore.getState();
      if (!st.activeId || !event.payload.includes(st.activeId)) return;
      pendingIds = new Set(event.payload);
      if (watchTimer) clearTimeout(watchTimer);
      watchTimer = setTimeout(() => {
        const cur = useStore.getState();
        if (!cur.activeId || !pendingIds.has(cur.activeId)) return;
        void cur.rescan(true).then(() => {
          cur.showToast('检测到文件夹有更新，已自动刷新导图');
        });
      }, 700);
    })
      .then((fn) => {
        if (cancelled) fn();
        else unlistenWatch = fn;
      })
      .catch(() => {
        /* not running inside Tauri */
      });
    return () => {
      cancelled = true;
      unlisten?.();
      unlistenWatch?.();
      if (watchTimer) clearTimeout(watchTimer);
    };
  }, []);

  // keyboard shortcuts (fallback / mirror of the native menu accelerators)
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (!mod || e.altKey) return;
      const k = e.key.toLowerCase();
      if (k === 'k') {
        e.preventDefault();
        emitWindow('orderly:focus-search');
      } else if (k === ',') {
        e.preventDefault();
        useStore.getState().setSettingsOpen(true);
      } else if (k === 'n') {
        e.preventDefault();
        useStore.getState().requestNewProject();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  return (
    <div className="app-shell">
      <Sidebar />
      <main className="app-main">
        {activeModule === 'overview' ? <Overview /> : null}
        {activeModule === 'projects' ? activeId ? <Workspace key={activeId} /> : <Home /> : null}
        {activeModule === 'library' ? <Library /> : null}
        {activeModule === 'knowledge' ? <Knowledge /> : null}
        {activeModule === 'todos' ? <Todos /> : null}
        {activeModule === 'brainstorm' ? <Brainstorm /> : null}
        {activeModule === 'gantt' ? <Gantt /> : null}
      </main>
      {activeModule === 'projects' && activeId && !scan ? (
        <div className="boot-overlay">
          <div className="spinner" />
          <span>正在扫描项目文件夹…</span>
        </div>
      ) : null}
      {toast ? (
        <div className="toast" role="status" aria-live="polite">
          {toast}
        </div>
      ) : null}
      {settingsOpen ? <SettingsModal /> : null}
    </div>
  );
}
