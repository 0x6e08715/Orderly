import { BookOpen, BrainCircuit, ChartGantt, FolderKanban, LayoutDashboard, Library, ListTodo, Settings, Waypoints } from 'lucide-react';
import { useStore, type ModuleKey } from '../store';

const NAV: { key: ModuleKey; label: string; icon: React.ReactNode }[] = [
  { key: 'overview', label: '总览', icon: <LayoutDashboard size={18} strokeWidth={1.9} /> },
  { key: 'projects', label: '项目', icon: <FolderKanban size={18} strokeWidth={1.9} /> },
  { key: 'brainstorm', label: '头脑风暴', icon: <BrainCircuit size={18} strokeWidth={1.9} /> },
  { key: 'gantt', label: '甘特图', icon: <ChartGantt size={18} strokeWidth={1.9} /> },
  { key: 'todos', label: '待办', icon: <ListTodo size={18} strokeWidth={1.9} /> },
  { key: 'knowledge', label: '知识库', icon: <BookOpen size={18} strokeWidth={1.9} /> },
  { key: 'library', label: '资料库', icon: <Library size={18} strokeWidth={1.9} /> },
];

export default function Sidebar() {
  const activeModule = useStore((s) => s.activeModule);
  const setModule = useStore((s) => s.setModule);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);

  return (
    <aside className="sidebar" aria-label="主导航">
      <div className="sb-brand">
        <span className="sb-logo" aria-hidden="true">
          <Waypoints size={15} strokeWidth={2.3} />
        </span>
        <span className="sb-name">Orderly</span>
      </div>

      <div className="sb-section">工作区</div>
      <nav className="sb-nav">
        {NAV.map((it) => (
          <button
            key={it.key}
            className={`sb-item ${activeModule === it.key ? 'active' : ''}`}
            onClick={() => setModule(it.key)}
            title={it.label}
            aria-current={activeModule === it.key ? 'page' : undefined}
          >
            <span className="sb-ico">{it.icon}</span>
            <span className="sb-label">{it.label}</span>
          </button>
        ))}
      </nav>

      <div className="sb-foot">
        <nav className="sb-nav" aria-label="其他">
          <button className="sb-item" onClick={() => setSettingsOpen(true)} title="设置（⌘,）">
            <span className="sb-ico">
              <Settings size={18} strokeWidth={1.9} />
            </span>
            <span className="sb-label">设置…</span>
          </button>
        </nav>
      </div>
    </aside>
  );
}
