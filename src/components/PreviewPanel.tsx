import { useEffect, useMemo, useState } from 'react';
import { Check, Folder, FolderKanban, Hash, X } from 'lucide-react';
import { openPath } from '@tauri-apps/plugin-opener';
import { api, type FsNode, type VersionGroup } from '../api';
import { useStore } from '../store';
import { formatBytes, formatDateShort, formatTime, previewKindLabel } from '../lib/format';
import PreviewContent from './PreviewContent';

function findNodeById(nodes: FsNode[], id: string): FsNode | null {
  for (const n of nodes) {
    if (n.id === id) return n;
    if (n.children.length) {
      const r = findNodeById(n.children, id);
      if (r) return r;
    }
  }
  return null;
}

export default function PreviewPanel() {
  const selected = useStore((s) => s.selected);
  const preview = useStore((s) => s.preview);
  const previewLoading = useStore((s) => s.previewLoading);
  const activeId = useStore((s) => s.activeId);
  const scan = useStore((s) => s.scan);
  const selectNode = useStore((s) => s.selectNode);
  const setFinal = useStore((s) => s.setFinal);
  const rescan = useStore((s) => s.rescan);
  const clearSelection = useStore((s) => s.clearSelection);
  const showToast = useStore((s) => s.showToast);

  const node = selected?.node ?? null;
  const group = selected?.group ?? null;

  const [note, setNote] = useState('');
  const [noteSaved, setNoteSaved] = useState('');

  useEffect(() => {
    setNote(node?.note ?? '');
    setNoteSaved(node?.note ?? '');
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [node?.id]);

  const memberGroup: VersionGroup | null = useMemo(() => {
    if (!node || !scan || node.kind === 'group') return null;
    return scan.groups.find((g) => g.members.some((m) => m.path === node.path)) ?? null;
  }, [node, scan]);

  if (!selected || !node) return null;

  const isPathNode = Boolean(node.path);
  const isVirtual = node.kind === 'project' || node.kind === 'theme';
  const kindLabel = previewKindLabel(node.previewKind, node.ext);

  const openExternal = () => {
    if (!node.path) return;
    openPath(node.path).catch((e) => showToast(`无法打开文件：${String(e)}`));
  };
  const reveal = () => {
    if (!node.path) return;
    api
      .revealInExplorer(node.path)
      .then((warn) => {
        if (warn) showToast(warn);
      })
      .catch((e) => showToast(String(e)));
  };

  const saveNote = async () => {
    if (!activeId || !isPathNode) return;
    if (note.trim() === noteSaved.trim()) return;
    try {
      await api.setNote(activeId, node.path, note.trim());
      setNoteSaved(note.trim());
      await rescan(true);
      showToast('备注已保存');
    } catch (e) {
      showToast(`保存备注失败：${String(e)}`);
    }
  };

  const viewGroup = (g: VersionGroup) => {
    if (!scan) return;
    const gn = findNodeById(scan.roots, `group:${g.key}`);
    if (gn) void selectNode(gn, g);
  };

  const renderVirtual = () => {
    if (node.kind === 'project') {
      return (
        <div className="pv-placeholder">
          <div className="pv-ph-ico">
            <FolderKanban size={21} strokeWidth={1.7} />
          </div>
          <h4>项目画布</h4>
          <p>左侧是项目的文件夹和主题。点击任意文件即可在这里预览，点击文件夹可写备注。</p>
        </div>
      );
    }
    if (node.kind === 'theme') {
      return (
        <div className="pv-placeholder">
          <div className="pv-ph-ico">
            <Hash size={21} strokeWidth={1.8} />
          </div>
          <h4>主题 · {node.name}</h4>
          <p>主题里放的是文件的引用，原文件仍留在原来的文件夹。右键画布上的文件或文件夹，选择「归入主题」即可添加。</p>
        </div>
      );
    }
    return (
      <div className="pv-placeholder">
        <div className="pv-ph-ico">
          <Folder size={21} strokeWidth={1.7} />
        </div>
        <h4>文件夹</h4>
        <p>双击画布上的文件夹可以折叠或展开。可在下方给这个文件夹写一张备注。</p>
      </div>
    );
  };

  return (
    <aside className="preview-panel" onClick={(e) => e.stopPropagation()}>
      <header className="pp-head">
        <div className="pp-head-main">
          <span className={`pp-badge pk-${node.previewKind}`}>
            {isVirtual
              ? node.kind === 'theme'
                ? '主题'
                : '项目'
              : node.kind === 'dir'
                ? '文件夹'
                : node.kind === 'group'
                  ? '版本组'
                  : node.ext
                    ? node.ext.toUpperCase()
                    : 'FILE'}
          </span>
          <div className="pp-titles">
            <div className="pp-title" title={node.name}>
              {node.name}
            </div>
            <div className="pp-sub">
              {node.kind === 'group'
                ? `版本组 · ${node.versionCount} 个版本`
                : node.kind === 'dir'
                  ? `文件夹 · ${node.fileCount} 项`
                  : isPathNode
                    ? `${kindLabel} · ${formatBytes(node.size)} · ${formatTime(node.mtime)}`
                    : kindLabel}
            </div>
          </div>
        </div>
        <button className="icon-btn" onClick={clearSelection} title="关闭" aria-label="关闭">
          <X size={15} strokeWidth={2.2} />
        </button>
      </header>

      {isPathNode ? (
        <div className="pp-actions">
          <button className="btn ghost small" onClick={openExternal}>
            用系统程序打开
          </button>
          <button className="btn ghost small" onClick={reveal}>
            在文件夹中显示
          </button>
        </div>
      ) : null}

      <div className="pp-body">
        {group && node.kind === 'group' ? (
          <div className="pp-versions">
            <div className="pp-sec-title">
              版本与定稿
              <span>导图上只显示定稿，其余版本收在这里</span>
            </div>
            {group.members
              .slice()
              .sort((a, b) => b.mtime - a.mtime)
              .map((m) => (
                <div key={m.path} className={`ver-row ${m.isFinal ? 'is-final' : ''}`}>
                  <button className="ver-main" onClick={() => void selectNode(m)} title="点击预览此版本">
                    <i className="ver-radio">{m.isFinal ? <Check size={10} strokeWidth={3.2} /> : null}</i>
                    <span className="ver-name">{m.name}</span>
                    <span className="ver-meta">
                      {formatDateShort(m.mtime)} · {formatBytes(m.size)}
                    </span>
                  </button>
                  {m.isFinal ? (
                    <span className="ver-badge">定稿</span>
                  ) : (
                    <button className="btn tiny" onClick={() => void setFinal(group, m.path)}>
                      设为定稿
                    </button>
                  )}
                </div>
              ))}
          </div>
        ) : null}

        {memberGroup && node.kind === 'file' ? (
          <div className="pp-group-hint">
            <span>
              属于版本组「{memberGroup.base}」· 共 {memberGroup.members.length} 版
            </span>
            <div className="pp-group-btns">
              {!node.isFinal ? (
                <button className="btn tiny" onClick={() => void setFinal(memberGroup, node.path)}>
                  设为定稿
                </button>
              ) : (
                <span className="ver-badge">定稿</span>
              )}
              <button className="btn tiny ghost" onClick={() => viewGroup(memberGroup)}>
                查看版本组
              </button>
            </div>
          </div>
        ) : null}

        <div className="pp-content">
          {node.kind === 'project' || node.kind === 'theme' || node.kind === 'dir' ? (
            renderVirtual()
          ) : (
            <PreviewContent preview={preview} loading={previewLoading} compact onError={showToast} />
          )}
        </div>
      </div>

      {isPathNode ? (
        <footer className="pp-note">
          <div className="pp-note-head">
            <span>备注</span>
            <span className="pp-note-hint">Ctrl + Enter 保存</span>
          </div>
          <textarea
            value={note}
            onChange={(e) => setNote(e.target.value)}
            onBlur={() => void saveNote()}
            onKeyDown={(e) => {
              if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
                e.preventDefault();
                void saveNote();
              }
            }}
            placeholder="写一张备注贴在这里：谁给的、为什么这么改、下一步做什么…"
            rows={2}
          />
        </footer>
      ) : null}
    </aside>
  );
}
