import { useEffect, useMemo, useRef, useState } from 'react';
import { Plus, Search, X } from 'lucide-react';
import { api, type KbPage, type KbVersion } from '../api';
import { useStore } from '../store';
import { renderMarkdown, plainSnippet } from '../lib/markdown';
import { formatUpdated } from '../lib/format';

interface Template {
  icon: string;
  title: string;
  desc: string;
  content: string;
}

const TEMPLATES: Template[] = [
  {
    icon: '📝',
    title: '会议纪要',
    desc: '需求评审、站会、复盘会的结论与待办',
    content:
      '# 会议纪要\n\n- 时间：\n- 参会人：\n- 主题：\n- 记录人：\n\n## 议题与结论\n1. \n\n## 待办\n- [ ] 事项 — 负责人 — 截止日期\n',
  },
  {
    icon: '🚀',
    title: '发布检查清单',
    desc: '发版前、发布中、发布后逐项确认',
    content:
      '# 发布检查清单\n\n- 版本号：v\n- 发布窗口：\n- 发布负责人：\n- 回滚负责人：\n\n## 发布前\n- [ ] 代码冻结，发布分支合并完成\n- [ ] 单元测试、集成测试、回归测试通过\n- [ ] 数据库变更脚本已评审并备份\n- [ ] 配置项、密钥、开关已核对\n- [ ] 回滚方案与回滚脚本确认\n- [ ] 发布说明已同步相关方\n\n## 发布中\n- [ ] 灰度发布，观察监控与日志\n- [ ] 核心链路冒烟测试通过\n\n## 发布后\n- [ ] 全量发布\n- [ ] 线上指标观察 30 分钟以上\n- [ ] 关闭相关需求单与工单\n- [ ] 更新版本记录\n',
  },
  {
    icon: '🛠️',
    title: '排障复盘',
    desc: '线上故障的时间线、根因与改进措施',
    content:
      '# 排障复盘\n\n## 故障概述\n- 发生时间：\n- 发现方式：监控告警 / 用户反馈\n- 影响范围：\n- 恢复时间：\n- 故障等级：P1 / P2 / P3\n\n## 时间线\n1. \n\n## 根因分析\n\n## 处理过程\n\n## 改进措施\n- [ ] 监控 / 告警补充\n- [ ] 代码 / 配置修复\n- [ ] 文档与预案更新\n',
  },
  {
    icon: '⚠️',
    title: '踩过的坑',
    desc: '现象、原因、解决办法和以后怎么避免',
    content: '# 踩过的坑\n\n## 现象\n\n## 原因\n\n## 解决办法\n\n## 以后怎么避免\n- \n',
  },
  {
    icon: '📄',
    title: '空白页面',
    desc: '从一张白纸开始写',
    content: '',
  },
];

const ICONS = ['📄', '📝', '📚', '💡', '🔧', '📐', '⚠️', '🧭', '📌', '⭐️', '🏗️', '🧾'];

export default function Knowledge() {
  const showToast = useStore((s) => s.showToast);

  const [pages, setPages] = useState<KbPage[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [q, setQ] = useState('');
  const [selectedId, setSelectedId] = useState<string | null>(null);

  const [title, setTitle] = useState('');
  const [icon, setIcon] = useState('📄');
  const [content, setContent] = useState('');
  const [mode, setMode] = useState<'edit' | 'preview'>('preview');
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const [showVersions, setShowVersions] = useState(false);
  const [versions, setVersions] = useState<KbVersion[]>([]);

  const selected = useMemo(() => pages.find((p) => p.id === selectedId) ?? null, [pages, selectedId]);

  const dirty = selected ? selected.title !== title.trim() || selected.icon !== icon || selected.content !== content : false;

  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onFocus = () => searchRef.current?.focus();
    window.addEventListener('orderly:focus-search', onFocus);
    return () => window.removeEventListener('orderly:focus-search', onFocus);
  }, []);

  const loadPage = (p: KbPage) => {
    setSelectedId(p.id);
    setTitle(p.title);
    setIcon(p.icon || '📄');
    setContent(p.content);
    setMode(p.content.trim() ? 'preview' : 'edit');
    setShowVersions(false);
    setVersions([]);
    setConfirmDelete(false);
  };

  useEffect(() => {
    api
      .getKb()
      .then((list) => {
        setPages(list);
        setLoaded(true);
        if (list.length > 0) loadPage(list[0]);
      })
      .catch((e) => {
        setLoaded(true);
        showToast(`加载知识库失败：${String(e)}`);
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const confirmLeave = () => !dirty || window.confirm('当前页面有未保存的修改，切换后会丢失，继续吗？');

  const selectPage = (p: KbPage) => {
    if (p.id === selectedId) return;
    if (!confirmLeave()) return;
    loadPage(p);
  };

  const createFromTemplate = async (tpl: Template) => {
    if (!confirmLeave()) return;
    try {
      const page = await api.createKbPage(tpl.title, tpl.icon, tpl.content);
      setPages((prev) => [page, ...prev]);
      setSelectedId(page.id);
      setTitle(page.title);
      setIcon(page.icon);
      setContent(page.content);
      setMode('edit');
      setShowVersions(false);
      setVersions([]);
      showToast(`已新建「${tpl.title}」，直接开始写吧`);
    } catch (e) {
      showToast(`新建页面失败：${String(e)}`);
    }
  };

  const save = async () => {
    if (!selected || saving) return;
    if (!dirty) {
      showToast('没有需要保存的修改');
      return;
    }
    setSaving(true);
    try {
      const updated = await api.updateKbPage(selected.id, title.trim() || '未命名页面', icon, content, true);
      setPages((prev) => [updated, ...prev.filter((p) => p.id !== updated.id)]);
      setTitle(updated.title);
      showToast('已保存，旧内容存入历史版本');
      if (showVersions) {
        const vs = await api.getKbVersions(updated.id);
        setVersions(vs);
      }
    } catch (e) {
      showToast(`保存失败：${String(e)}`);
    } finally {
      setSaving(false);
    }
  };

  const saveRef = useRef(save);
  saveRef.current = save;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') {
        if (selectedId) {
          e.preventDefault();
          void saveRef.current();
        }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [selectedId]);

  const toggleVersions = async () => {
    if (!selected) return;
    if (showVersions) {
      setShowVersions(false);
      return;
    }
    try {
      const vs = await api.getKbVersions(selected.id);
      setVersions(vs);
      setShowVersions(true);
    } catch (e) {
      showToast(`读取历史版本失败：${String(e)}`);
    }
  };

  const restoreVersion = (v: KbVersion) => {
    setContent(v.content);
    setMode('edit');
    setShowVersions(false);
    showToast('已载入历史版本内容，点「保存」后生效');
  };

  const removePage = async () => {
    if (!selected) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      setTimeout(() => setConfirmDelete(false), 3500);
      return;
    }
    try {
      await api.deleteKbPage(selected.id);
      const rest = pages.filter((p) => p.id !== selected.id);
      setPages(rest);
      if (rest.length > 0) loadPage(rest[0]);
      else {
        setSelectedId(null);
        setTitle('');
        setIcon('📄');
        setContent('');
      }
      showToast(`已删除页面「${selected.title}」`);
    } catch (e) {
      showToast(`删除失败：${String(e)}`);
    }
  };

  const filtered = useMemo(() => {
    const query = q.trim().toLowerCase();
    if (!query) return pages;
    return pages.filter((p) => p.title.toLowerCase().includes(query) || p.content.toLowerCase().includes(query));
  }, [pages, q]);

  return (
    <div className="module-page kb-page">
      <header className="module-head">
        <div>
          <h1>知识库</h1>
          <p className="module-sub">把需求评审、发布清单、排障复盘和技术方案写下来 · 支持 Markdown 与历史版本</p>
        </div>
        <div className="module-actions">
          <span className="module-count">{pages.length} 篇页面</span>
        </div>
      </header>

      <div className="module-body kb-body">
        <aside className="kb-side">
          <div className="search-input kb-search">
            <Search size={15} strokeWidth={2} />
            <input ref={searchRef} value={q} aria-label="搜索知识库" onChange={(e) => setQ(e.target.value)} placeholder="搜索页面标题或正文…" />
            {q ? (
              <button className="search-clear" onClick={() => setQ('')} aria-label="清空">
                <X size={11} strokeWidth={2.6} />
              </button>
            ) : null}
          </div>

          <div className="kb-list">
            {filtered.length === 0 ? (
              <div className="kb-list-empty">{pages.length === 0 ? '还没有页面，从右侧选一个模板开始。' : '没有匹配的页面'}</div>
            ) : (
              filtered.map((p) => (
                <button key={p.id} className={`kb-item ${p.id === selectedId ? 'active' : ''}`} onClick={() => selectPage(p)}>
                  <span className="kb-item-icon">{p.icon || '📄'}</span>
                  <span className="kb-item-main">
                    <span className="kb-item-title">
                      {p.title}
                      {p.id === selectedId && dirty ? <i className="kb-dirty-dot" title="有未保存的修改" /> : null}
                    </span>
                    <span className="kb-item-sub">{plainSnippet(p.content, 48) || '空白页面'}</span>
                  </span>
                  <span className="kb-item-time">{formatUpdated(p.updatedAt)}</span>
                </button>
              ))
            )}
          </div>

          <div className="kb-side-foot">
            <button className="btn ghost small full" onClick={() => void createFromTemplate(TEMPLATES[TEMPLATES.length - 1])}>
              <Plus size={14} strokeWidth={2.2} /> 新建空白页面
            </button>
          </div>
        </aside>

        <main className="kb-main">
          {!loaded ? (
            <div className="kb-loading">
              <div className="spinner dark" /> 正在读取知识库…
            </div>
          ) : !selected ? (
            <div className="kb-welcome">
              <h2>开始写第一篇页面</h2>
              <p>知识库像一本团队的研发手册：需求评审纪要、发布检查清单、排障复盘、踩过的坑和技术方案都可以写在这里。选一个模板开始：</p>
              <div className="kb-tpl-grid">
                {TEMPLATES.map((t) => (
                  <button key={t.title} className="kb-tpl-card" onClick={() => void createFromTemplate(t)}>
                    <span className="kb-tpl-icon">{t.icon}</span>
                    <b>{t.title}</b>
                    <small>{t.desc}</small>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <>
              <div className="kb-toolbar">
                <select className="kb-icon-select" value={icon} onChange={(e) => setIcon(e.target.value)} title="页面图标">
                  {Array.from(new Set([icon, ...ICONS])).map((ic) => (
                    <option key={ic} value={ic}>
                      {ic}
                    </option>
                  ))}
                </select>
                <input
                  className="kb-title-input"
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="页面标题"
                />
                <div className="kb-seg">
                  <button className={mode === 'edit' ? 'active' : ''} onClick={() => setMode('edit')}>
                    编辑
                  </button>
                  <button className={mode === 'preview' ? 'active' : ''} onClick={() => setMode('preview')}>
                    预览
                  </button>
                </div>
                <button className="btn ghost small" onClick={() => void toggleVersions()} title="历史版本">
                  历史{versions.length > 0 && showVersions ? `（${versions.length}）` : ''}
                </button>
                <button className="btn primary small" onClick={() => void save()} disabled={saving || !dirty}>
                  {saving ? '保存中…' : dirty ? '保存' : '已保存'}
                </button>
                <button className={`btn small ${confirmDelete ? 'danger-solid' : 'ghost danger'}`} onClick={() => void removePage()}>
                  {confirmDelete ? '确认删除？' : '删除'}
                </button>
              </div>

              {showVersions ? (
                <div className="kb-versions">
                  <div className="kb-versions-head">
                    <b>历史版本</b>
                    <span>每次保存都会把上一版存在这里，最多保留 30 个</span>
                    <button className="icon-btn small" onClick={() => setShowVersions(false)} aria-label="关闭历史版本">
                      <X size={12} strokeWidth={2.2} />
                    </button>
                  </div>
                  <div className="kb-versions-list">
                    {versions.length === 0 ? (
                      <div className="kb-versions-empty">还没有历史版本。修改内容并再次保存后，就会自动留存上一版。</div>
                    ) : (
                      versions.map((v) => (
                        <div key={v.id} className="kb-ver-row">
                          <div className="kb-ver-main">
                            <b>{v.createdAt}</b>
                            <small>{plainSnippet(v.content, 80) || '（空）'}</small>
                          </div>
                          <button className="btn tiny" onClick={() => restoreVersion(v)}>
                            恢复此版本
                          </button>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              ) : null}

              <div className="kb-editor">
                {mode === 'edit' ? (
                  <textarea
                    className="kb-textarea"
                    value={content}
                    onChange={(e) => setContent(e.target.value)}
                    placeholder={'开始写…\n\n支持 Markdown：\n# 一级标题   ## 二级标题\n**加粗**  *斜体*  `代码`  > 引用\n- 列表   - [ ] 待办   --- 分隔线\n``` 代码块 ```'}
                    spellCheck={false}
                  />
                ) : (
                  <div className="kb-view">
                    {content.trim() ? (
                      <div className="kb-md" dangerouslySetInnerHTML={{ __html: renderMarkdown(content) }} />
                    ) : (
                      <div className="kb-empty-content">
                        这一页还是空的，切到「编辑」开始写吧。
                        <button className="btn ghost small" onClick={() => setMode('edit')}>
                          去编辑
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>

              <div className="kb-status">
                <span>{dirty ? '● 有未保存的修改' : '已保存'}</span>
                <span>Ctrl + S 保存 · 最近更新 {selected.updatedAt}</span>
              </div>
            </>
          )}
        </main>
      </div>
    </div>
  );
}
