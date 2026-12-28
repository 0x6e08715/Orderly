import { useEffect, useState } from 'react';
import { ChartGantt, FolderKanban } from 'lucide-react';
import { useStore } from '../store';
import { presetOf } from '../lib/industries';
import GanttView from './GanttView';

export default function Gantt() {
  const projects = useStore((s) => s.projects);
  const loading = useStore((s) => s.loading);
  const activeId = useStore((s) => s.activeId);
  const setModule = useStore((s) => s.setModule);

  const [projectId, setProjectId] = useState<string | null>(() => {
    if (activeId && projects.some((p) => p.id === activeId)) return activeId;
    return projects[0]?.id ?? null;
  });

  // 项目列表异步加载 / 变化后，保证当前选中的项目仍然存在
  useEffect(() => {
    if (projectId && projects.some((p) => p.id === projectId)) return;
    const next = activeId && projects.some((p) => p.id === activeId) ? activeId : projects[0]?.id ?? null;
    setProjectId(next);
  }, [projects, activeId, projectId]);

  const project = projects.find((p) => p.id === projectId) ?? null;

  return (
    <div className="module-page gt-page">
      <header className="module-head">
        <div>
          <h1>甘特图</h1>
          <p className="module-sub">给每个软件项目排期：拖动任务条改期、拖两端改工期，里程碑与进度一眼看清</p>
        </div>
        <div className="module-actions">
          <span className="module-count">{projects.length} 个项目</span>
        </div>
      </header>

      <div className="module-body gt-layout">
        <aside className="gt-side">
          <div className="gt-side-title">选择项目</div>
          <div className="gt-proj-list">
            {projects.map((p) => (
              <button
                key={p.id}
                type="button"
                className={`gt-proj-row ${p.id === projectId ? 'active' : ''}`}
                onClick={() => setProjectId(p.id)}
                title={p.name}
              >
                <i style={{ background: p.color || presetOf(p.industry).color }} />
                <span className="gt-proj-main">
                  <b>{p.name}</b>
                  <small>
                    {p.stage || presetOf(p.industry).stages[0]} · 进度 {p.progress}%
                  </small>
                </span>
              </button>
            ))}
            {!loading && projects.length === 0 ? <div className="gt-proj-empty">还没有项目</div> : null}
          </div>
          <div className="gt-side-foot">
            {projects.length === 0 ? (
              <button type="button" className="btn ghost small full" onClick={() => setModule('projects')}>
                <FolderKanban size={14} strokeWidth={2} /> 去新建项目
              </button>
            ) : (
              <div className="gt-side-tip">任务与里程碑按项目保存在本机；新项目建好后会出现在这里。</div>
            )}
          </div>
        </aside>

        <main className="gt-main">
          {loading ? (
            <div className="gt-loading">
              <div className="spinner dark" /> 正在读取项目…
            </div>
          ) : !project ? (
            <div className="gt-welcome">
              <div className="empty-art">
                <ChartGantt size={44} strokeWidth={1.35} />
              </div>
              <h2>先建一个项目，再来排期</h2>
              <p>甘特图按项目保存：新建软件项目后，在左侧选中它，就可以添加任务、里程碑，或从待办导入。</p>
              <button type="button" className="btn primary lg" onClick={() => setModule('projects')}>
                <FolderKanban size={16} strokeWidth={2} /> 去项目列表
              </button>
            </div>
          ) : (
            <GanttView key={project.id} project={project} />
          )}
        </main>
      </div>
    </div>
  );
}
