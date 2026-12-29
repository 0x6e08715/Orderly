import { useEffect, useMemo, useState } from 'react';
import { Folder, FolderKanban, Plus } from 'lucide-react';
import { api, type Project } from '../api';
import { presetOf } from '../lib/industries';
import { formatUpdated } from '../lib/format';
import { useStore } from '../store';
import ProjectModal from './ProjectModal';
import CountUp from './CountUp';

function stageIndex(p: Project): { idx: number; total: number } {
  const preset = presetOf(p.industry);
  const idx = preset.stages.indexOf(p.stage);
  return { idx: idx >= 0 ? idx : 0, total: preset.stages.length };
}

export default function Home() {
  const projects = useStore((s) => s.projects);
  const loading = useStore((s) => s.loading);
  const openProject = useStore((s) => s.openProject);
  const refreshProjects = useStore((s) => s.refreshProjects);
  const showToast = useStore((s) => s.showToast);

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Project | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const stats = useMemo(() => {
    const total = projects.length;
    const archived = projects.filter((p) => /归档|结清/.test(p.status)).length;
    const running = total - archived;
    const avg = total ? Math.round(projects.reduce((a, p) => a + p.progress, 0) / total) : 0;
    const folders = projects.reduce((a, p) => a + p.folders.length, 0);
    return { total, running, archived, avg, folders };
  }, [projects]);

  const startCreate = () => {
    setEditing(null);
    setModalOpen(true);
  };

  // 菜单栏「文件 › 新建项目」/ ⌘N：无论从哪个模块触发，回到首页后弹出新建项目表单
  const pendingNewProject = useStore((s) => s.pendingNewProject);
  const clearNewProject = useStore((s) => s.clearNewProject);
  useEffect(() => {
    if (!pendingNewProject) return;
    clearNewProject();
    setEditing(null);
    setModalOpen(true);
  }, [pendingNewProject, clearNewProject]);
  const startEdit = (p: Project) => {
    setEditing(p);
    setModalOpen(true);
  };
  const remove = async (p: Project) => {
    if (confirmId !== p.id) {
      setConfirmId(p.id);
      setTimeout(() => setConfirmId((cur) => (cur === p.id ? null : cur)), 3000);
      return;
    }
    try {
      await api.deleteProject(p.id);
      await refreshProjects();
      showToast(`已移除项目「${p.name}」（不影响硬盘上的文件）`);
    } catch (e) {
      showToast(`删除失败：${String(e)}`);
    }
    setConfirmId(null);
  };

  return (
    <div className="home">
      <header className="home-head">
        <div>
          <h1>项目</h1>
        </div>
        <button className="btn primary lg" onClick={startCreate}>
          <Plus size={16} strokeWidth={2.4} /> 新建项目
        </button>
      </header>

      <section className="stat-row">
        <div className="stat-card">
          <span className="stat-label">全部项目</span>
          <strong className="stat-num">
            <CountUp value={stats.total} />
          </strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">进行中</span>
          <strong className="stat-num accent">
            <CountUp value={stats.running} />
          </strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">已归档</span>
          <strong className="stat-num">
            <CountUp value={stats.archived} />
          </strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">平均进度</span>
          <strong className="stat-num">
            <CountUp value={stats.avg} />%
          </strong>
        </div>
        <div className="stat-card">
          <span className="stat-label">关联文件夹</span>
          <strong className="stat-num">
            <CountUp value={stats.folders} />
          </strong>
        </div>
      </section>

      {loading ? (
        <div className="home-loading">
          <div className="spinner dark" /> 正在读取本地数据…
        </div>
      ) : projects.length === 0 ? (
        <div className="home-empty">
          <div className="empty-art">
            <FolderKanban size={44} strokeWidth={1.35} />
          </div>
          <h2>还没有项目</h2>
          <button className="btn primary lg" onClick={startCreate}>
            <Plus size={16} strokeWidth={2.4} /> 新建第一个项目
          </button>
        </div>
      ) : (
        <div className="project-grid">
          {projects.map((p) => {
            const preset = presetOf(p.industry);
            const si = stageIndex(p);
            return (
              <article
                key={p.id}
                className="project-card"
                style={{ ['--pc' as string]: p.color || preset.color }}
                role="button"
                tabIndex={0}
                aria-label={`打开项目 ${p.name}`}
                onClick={() => void openProject(p.id)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    void openProject(p.id);
                  }
                }}
              >
                <div className="pc-top">
                  <span className="pc-industry">{preset.label}</span>
                  <span className={`pc-status s-${p.status}`}>{p.status || '未设置'}</span>
                </div>
                <h3 className="pc-name">
                  <i className="pc-dot" style={{ background: p.color || preset.color }} aria-hidden="true" />
                  <span className="pc-name-text">{p.name}</span>
                </h3>
                <div className="pc-meta">
                  <span>{p.client || '未填写' + preset.clientLabel}</span>
                  {p.code ? <span className="pc-code">{p.code}</span> : null}
                </div>
                <div className="pc-stage-row">
                  <span className="pc-stage">{p.stage || preset.stages[0]}</span>
                  <span className="pc-stage-idx">
                    阶段 {si.idx + 1}/{si.total}
                  </span>
                </div>
                <div className="pc-progress">
                  <div className="pc-bar">
                    <i style={{ width: `${Math.max(2, Math.min(100, p.progress))}%`, background: p.color || preset.color }} />
                  </div>
                  <span className="pc-pct">{p.progress}%</span>
                </div>
                <div className="pc-foot">
                  <span className="pc-foot-folders" title={p.folders.join('\n')}>
                    <Folder size={13} strokeWidth={1.9} /> {p.folders.length} 个文件夹
                  </span>
                  <span>更新于 {formatUpdated(p.updatedAt) || '—'}</span>
                </div>
                <div className="pc-actions">
                  <button
                    className="btn ghost small"
                    onClick={(e) => {
                      e.stopPropagation();
                      startEdit(p);
                    }}
                  >
                    编辑
                  </button>
                  <button
                    className={`btn small ${confirmId === p.id ? 'danger-solid' : 'ghost danger'}`}
                    onClick={(e) => {
                      e.stopPropagation();
                      void remove(p);
                    }}
                  >
                    {confirmId === p.id ? '再点一次确认移除' : '移除'}
                  </button>
                </div>
              </article>
            );
          })}
          <button className="project-card add-card" onClick={startCreate}>
            <span className="add-circle">
              <Plus size={20} strokeWidth={2} />
            </span>
            <span>新建项目</span>
          </button>
        </div>
      )}

      <ProjectModal open={modalOpen} project={editing} onClose={() => setModalOpen(false)} />
    </div>
  );
}
