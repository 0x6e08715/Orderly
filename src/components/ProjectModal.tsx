import { useEffect, useState } from 'react';
import { FolderPlus, Folder, X } from 'lucide-react';
import { open } from '@tauri-apps/plugin-dialog';
import { api, type NewProjectInput, type Project } from '../api';
import { DEFAULT_INDUSTRY, INDUSTRIES, PROJECT_COLORS, presetOf } from '../lib/industries';
import { useStore } from '../store';

interface Props {
  open: boolean;
  project?: Project | null;
  onClose: () => void;
}

interface FormState {
  name: string;
  industry: string;
  stage: string;
  status: string;
  progress: number;
  client: string;
  code: string;
  location: string;
  owner: string;
  startDate: string;
  dueDate: string;
  color: string;
  description: string;
  folders: string[];
  repoUrl: string;
  techStack: string;
}

function emptyForm(): FormState {
  const p = presetOf(DEFAULT_INDUSTRY);
  return {
    name: '',
    industry: p.id,
    stage: p.stages[0],
    status: p.statuses[0],
    progress: 0,
    client: '',
    code: '',
    location: '',
    owner: '',
    startDate: '',
    dueDate: '',
    color: p.color,
    description: '',
    folders: [],
    repoUrl: '',
    techStack: '',
  };
}

function formFromProject(p: Project): FormState {
  return {
    name: p.name,
    industry: p.industry || 'other',
    stage: p.stage,
    status: p.status,
    progress: p.progress,
    client: p.client,
    code: p.code,
    location: p.location,
    owner: p.owner,
    startDate: p.startDate,
    dueDate: p.dueDate,
    color: p.color,
    description: p.description,
    folders: [...p.folders],
    repoUrl: p.repoUrl ?? '',
    techStack: p.techStack ?? '',
  };
}

export default function ProjectModal({ open: isOpen, project, onClose }: Props) {
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const refreshProjects = useStore((s) => s.refreshProjects);
  const openProject = useStore((s) => s.openProject);
  const rescan = useStore((s) => s.rescan);
  const showToast = useStore((s) => s.showToast);

  useEffect(() => {
    if (isOpen) {
      setForm(project ? formFromProject(project) : emptyForm());
      setError('');
    }
  }, [isOpen, project]);

  useEffect(() => {
    if (!isOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  if (!isOpen) return null;
  const preset = presetOf(form.industry);

  const setField = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const changeIndustry = (id: string) => {
    const p = presetOf(id);
    setForm((f) => ({
      ...f,
      industry: id,
      stage: p.stages.includes(f.stage) && project ? f.stage : p.stages[0],
      status: p.statuses.includes(f.status) && project ? f.status : p.statuses[0],
      color: project ? f.color : p.color,
    }));
  };

  const pickFolders = async () => {
    try {
      const res = await open({ directory: true, multiple: true, title: '选择项目文件夹' });
      if (!res) return;
      const picked = Array.isArray(res) ? res : [res];
      setForm((f) => ({ ...f, folders: Array.from(new Set([...f.folders, ...picked])) }));
    } catch (e) {
      showToast(`选择文件夹失败：${String(e)}`);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      setError('请填写项目名称');
      return;
    }
    setSaving(true);
    setError('');
    try {
      if (project) {
        const updated: Project = { ...project, ...form, name: form.name.trim(), progress: Math.max(0, Math.min(100, Number(form.progress) || 0)) };
        await api.updateProject(updated);
        await refreshProjects();
        if (useStore.getState().activeId === project.id) await rescan(true);
        showToast('项目已更新');
      } else {
        const input: NewProjectInput = { ...form, name: form.name.trim() };
        const created = await api.createProject(input);
        await refreshProjects();
        await openProject(created.id);
        showToast('项目已创建，导图已生成');
      }
      onClose();
    } catch (err) {
      setError(String(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && onClose()}>
      <form className="modal project-modal" role="dialog" aria-modal="true" aria-label={project ? '编辑项目' : '新建项目'} onSubmit={submit}>
        <div className="modal-head">
          <div>
            <h2>{project ? '编辑项目' : '新建项目'}</h2>
            <p className="modal-sub">{project ? '修改项目信息、阶段与关联文件夹' : '选好项目类型，阶段和字段叫法自动配好；关联文件夹后自动生成导图'}</p>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label="关闭">
            <X size={15} strokeWidth={2.2} />
          </button>
        </div>

        <div className="modal-body">
          <div className="form-grid">
            <label className="field span-2">
              <span>项目名称 *</span>
              <input autoFocus value={form.name} onChange={(e) => setField('name', e.target.value)} placeholder="例如：订单中心 v2.0 重构" />
            </label>

            <label className="field">
              <span>项目类型</span>
              <select value={form.industry} onChange={(e) => changeIndustry(e.target.value)}>
                {INDUSTRIES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>当前阶段</span>
              <select value={form.stage} onChange={(e) => setField('stage', e.target.value)}>
                {Array.from(new Set([...(form.stage ? [form.stage] : []), ...preset.stages])).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>状态</span>
              <select value={form.status} onChange={(e) => setField('status', e.target.value)}>
                {Array.from(new Set([...(form.status ? [form.status] : []), ...preset.statuses])).map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </label>

            <label className="field">
              <span>进度 · {form.progress}%</span>
              <input type="range" min={0} max={100} step={5} value={form.progress} onChange={(e) => setField('progress', Number(e.target.value))} />
            </label>

            <label className="field">
              <span>{preset.clientLabel}</span>
              <input value={form.client} onChange={(e) => setField('client', e.target.value)} placeholder="单位 / 客户名称" />
            </label>

            <label className="field">
              <span>{preset.ownerLabel}</span>
              <input value={form.owner} onChange={(e) => setField('owner', e.target.value)} placeholder="负责人姓名" />
            </label>

            <label className="field">
              <span>{preset.codeLabel}</span>
              <input value={form.code} onChange={(e) => setField('code', e.target.value)} placeholder="编号 / 合同号" />
            </label>

            <label className="field">
              <span>{preset.locationLabel}</span>
              <input value={form.location} onChange={(e) => setField('location', e.target.value)} placeholder="地点" />
            </label>

            <label className="field">
              <span>开始日期</span>
              <input type="date" value={form.startDate} onChange={(e) => setField('startDate', e.target.value)} />
            </label>

            <label className="field">
              <span>{preset.timeLabel}截止</span>
              <input type="date" value={form.dueDate} onChange={(e) => setField('dueDate', e.target.value)} />
            </label>

            <div className="field span-2">
              <span>标识颜色</span>
              <div className="color-row">
                {PROJECT_COLORS.map((c) => (
                  <button
                    key={c}
                    type="button"
                    className={`color-dot ${form.color === c ? 'active' : ''}`}
                    style={{ background: c }}
                    onClick={() => setField('color', c)}
                    aria-label={c}
                  />
                ))}
              </div>
            </div>

            <div className="field span-2">
              <span>关联文件夹（文件留在原位置，只读取目录结构）</span>
              <div className="folder-list">
                {form.folders.map((f) => (
                  <div className="folder-row" key={f}>
                    <Folder size={14} strokeWidth={1.9} className="folder-ico" />
                    <span className="folder-path" title={f}>
                      {f}
                    </span>
                    <button type="button" className="icon-btn small" onClick={() => setField('folders', form.folders.filter((x) => x !== f))} aria-label="移除">
                      <X size={12} strokeWidth={2.2} />
                    </button>
                  </div>
                ))}
                {form.folders.length === 0 ? (
                  <div className="folder-empty">
                    {project
                      ? '还没有关联文件夹'
                      : `留空也可以：创建时会自动在安装目录的 projects 下新建「${form.name.trim() || '项目名'}」文件夹，项目资料默认放在这里。`}
                  </div>
                ) : null}
                <button type="button" className="btn ghost small" onClick={pickFolders}>
                  <FolderPlus size={14} strokeWidth={2} /> 添加文件夹
                </button>
              </div>
            </div>

            <label className="field">
              <span>代码仓库 / 项目链接</span>
              <input value={form.repoUrl} onChange={(e) => setField('repoUrl', e.target.value)} placeholder="https://git.example.com/team/repo" />
            </label>

            <label className="field">
              <span>技术栈 / 标签</span>
              <input value={form.techStack} onChange={(e) => setField('techStack', e.target.value)} placeholder="Spring Boot · MySQL · Redis" />
            </label>

            <label className="field span-2">
              <span>说明</span>
              <textarea rows={2} value={form.description} onChange={(e) => setField('description', e.target.value)} placeholder="项目目标、范围、里程碑或其他备注" />
            </label>
          </div>
          {error ? <div className="form-error">{error}</div> : null}
        </div>

        <div className="modal-foot">
          <span className="modal-foot-note">{preset.desc}</span>
          <div className="modal-foot-actions">
            <button type="button" className="btn ghost" onClick={onClose}>
              取消
            </button>
            <button type="submit" className="btn primary" disabled={saving}>
              {saving ? '保存中…' : project ? '保存修改' : '创建项目并生成导图'}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
