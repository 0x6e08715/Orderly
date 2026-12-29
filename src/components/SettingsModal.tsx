import { useEffect, useState } from 'react';
import { Waypoints, X } from 'lucide-react';
import { api, type AppInfo } from '../api';
import { ACCENT_OPTIONS, accentOptionOf, type ThemeMode } from '../lib/theme';
import { formatBytes } from '../lib/format';
import { useStore } from '../store';

const THEME_OPTIONS: { key: ThemeMode; label: string; preview: 'light' | 'dark' | 'auto' }[] = [
  { key: 'system', label: '跟随系统', preview: 'auto' },
  { key: 'light', label: '浅色', preview: 'light' },
  { key: 'dark', label: '深色', preview: 'dark' },
];

export default function SettingsModal() {
  const settings = useStore((s) => s.settings);
  const updateSettings = useStore((s) => s.updateSettings);
  const setSettingsOpen = useStore((s) => s.setSettingsOpen);
  const showToast = useStore((s) => s.showToast);

  const [info, setInfo] = useState<AppInfo | null>(null);

  useEffect(() => {
    api.getAppInfo().then(setInfo).catch(() => setInfo(null));
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setSettingsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [setSettingsOpen]);

  return (
    <div className="modal-mask" onMouseDown={(e) => e.target === e.currentTarget && setSettingsOpen(false)}>
      <div className="modal settings-modal" role="dialog" aria-modal="true" aria-label="设置">
        <div className="modal-head">
          <h2>设置</h2>
          <button type="button" className="icon-btn" onClick={() => setSettingsOpen(false)} aria-label="关闭">
            <X size={15} strokeWidth={2.2} />
          </button>
        </div>

        <div className="modal-body settings-body">
          <section className="set-section">
            <div className="set-title">外观</div>
            <div className="theme-mode-grid" role="radiogroup" aria-label="外观模式">
              {THEME_OPTIONS.map((opt) => (
                <button
                  key={opt.key}
                  type="button"
                  role="radio"
                  aria-checked={settings.themeMode === opt.key}
                  className={`theme-mode-card ${settings.themeMode === opt.key ? 'active' : ''}`}
                  onClick={() => updateSettings({ themeMode: opt.key })}
                >
                  <span className={`tm-preview tm-${opt.preview}`}>
                    <i className="tm-side" />
                    <i className="tm-main">
                      <b />
                      <em />
                      <em className="short" />
                    </i>
                  </span>
                  <span className="tm-label">{opt.label}</span>
                </button>
              ))}
            </div>

            <div className="set-row">
              <div>
                <div className="set-row-title">强调色</div>
              </div>
              <div className="accent-row" role="radiogroup" aria-label="强调色">
                {ACCENT_OPTIONS.map((o) => (
                  <button
                    key={o.id}
                    type="button"
                    role="radio"
                    aria-checked={accentOptionOf(settings.accent).id === o.id}
                    className={`color-dot ${accentOptionOf(settings.accent).id === o.id ? 'active' : ''}`}
                    style={{ background: o.light.accent }}
                    title={o.name}
                    onClick={() => updateSettings({ accent: o.id })}
                    aria-label={`强调色：${o.name}`}
                  />
                ))}
              </div>
            </div>
          </section>

          <section className="set-section">
            <div className="set-title">数据与存储</div>
            <div className="info-list">
              <div className="info-row">
                <span>项目资料</span>
                <b title={info?.projectsRoot}>{info ? info.projectsRoot : '—'}</b>
                <button
                  type="button"
                  className="btn ghost tiny"
                  disabled={!info}
                  onClick={() => info && api.openInExplorer(info.projectsRoot).then((warn) => warn && showToast(warn)).catch((e) => showToast(String(e)))}
                >
                  打开
                </button>
              </div>
              <div className="info-row">
                <span>安装目录</span>
                <b title={info?.installDir}>{info?.installDir || '—'}</b>
              </div>
              <div className="info-row">
                <span>应用数据</span>
                <b title={info?.dataDir}>{info?.dataDir || '—'}</b>
                <button
                  type="button"
                  className="btn ghost tiny"
                  disabled={!info}
                  onClick={() => info && api.openInExplorer(info.dataDir).then((warn) => warn && showToast(warn)).catch((e) => showToast(String(e)))}
                >
                  打开
                </button>
              </div>
              <div className="info-row">
                <span>数据库</span>
                <b>{info ? formatBytes(info.dbSize) : '—'}</b>
              </div>
              <div className="info-row">
                <span>本地内容</span>
                <b>
                  {info
                    ? `项目 ${info.projects} · 汇报 ${info.reports} 篇 · 资料 ${info.libraryItems} · 知识库 ${info.kbPages} 篇 · 待办 ${info.todos} · 画布 ${info.brainstormBoards} 张`
                    : '—'}
                </b>
              </div>
            </div>
          </section>

          <section className="set-section about">
            <div className="set-title">关于</div>
            <div className="about-line">
              <span className="about-logo" aria-hidden="true">
                <Waypoints size={17} strokeWidth={2.3} />
              </span>
              <div>
                <div className="about-name">Orderly {info ? `v${info.version}` : ''}</div>
                <div className="about-desc">本地优先的软件项目管理工具</div>
              </div>
            </div>
          </section>
        </div>

        <div className="modal-foot">
          <div className="modal-foot-actions">
            <button type="button" className="btn primary" onClick={() => setSettingsOpen(false)}>
              完成
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
