import { useEffect, useState } from 'react';
import { FileQuestion, Music } from 'lucide-react';
import { convertFileSrc } from '@tauri-apps/api/core';
import { openPath } from '@tauri-apps/plugin-opener';
import type { PreviewResult } from '../api';

interface Props {
  preview: PreviewResult | null;
  loading?: boolean;
  compact?: boolean;
  onError?: (msg: string) => void;
}

/** Renders the content of a preview_file() result. Shared by the project preview panel and the library. */
export default function PreviewContent({ preview, loading, compact, onError }: Props) {
  const [sheetIdx, setSheetIdx] = useState(0);

  useEffect(() => {
    setSheetIdx(0);
  }, [preview?.path]);

  if (loading && !preview) {
    return (
      <div className="pv-loading">
        <div className="spinner dark" /> 正在读取文件…
      </div>
    );
  }
  if (!preview) {
    return <div className="pv-placeholder">选择文件查看内容</div>;
  }

  const openExternal = () => {
    openPath(preview.path).catch((e) => onError?.(`无法打开文件：${String(e)}`));
  };

  const message = (msg: string) => (
    <div className="pv-placeholder">
      <div className="pv-ph-ico">
        <FileQuestion size={21} strokeWidth={1.7} />
      </div>
      <h4>暂不能直接预览</h4>
      <p>{msg}</p>
      <button className="btn ghost small" onClick={openExternal}>
        用系统程序打开
      </button>
    </div>
  );

  switch (preview.kind) {
    case 'image':
      return (
        <div className={`pv-image ${compact ? 'compact' : ''}`}>
          <img src={convertFileSrc(preview.path)} alt={preview.title} />
        </div>
      );
    case 'video':
      return (
        <div className="pv-video">
          <video src={convertFileSrc(preview.path)} controls />
        </div>
      );
    case 'audio':
      return (
        <div className="pv-audio">
          <div className="pv-audio-ico">
            <Music size={22} strokeWidth={1.9} />
          </div>
          <audio src={convertFileSrc(preview.path)} controls />
        </div>
      );
    case 'pdf':
      return <iframe className="pv-pdf" src={convertFileSrc(preview.path)} title={preview.title} />;
    case 'text':
      return <pre className="pv-text">{preview.text}</pre>;
    case 'docx':
      if (preview.message && !preview.blocks) return message(preview.message);
      return (
        <div className="pv-doc">
          {(preview.blocks ?? []).map((b, i) =>
            /^h[1-6]$/.test(b.kind) ? (
              <div key={i} className={`pv-h pv-${b.kind}`}>
                {b.text}
              </div>
            ) : b.kind === 'li' ? (
              <div key={i} className="pv-li">
                <i /> {b.text}
              </div>
            ) : (
              <p key={i} className="pv-p">
                {b.text}
              </p>
            ),
          )}
        </div>
      );
    case 'xlsx': {
      if (preview.message && !preview.sheets) return message(preview.message);
      const sheets = preview.sheets ?? [];
      const sheet = sheets[Math.min(sheetIdx, Math.max(0, sheets.length - 1))];
      return (
        <div className="pv-xlsx">
          {sheets.length > 1 ? (
            <div className="pv-sheet-tabs">
              {sheets.map((s, i) => (
                <button key={s.name + i} className={i === sheetIdx ? 'active' : ''} onClick={() => setSheetIdx(i)}>
                  {s.name}
                </button>
              ))}
            </div>
          ) : null}
          {sheet ? (
            <div className="pv-table-wrap">
              <table className="pv-table">
                <tbody>
                  {sheet.rows.map((row, ri) => (
                    <tr key={ri}>
                      <th className="pv-rowno">{ri + 1}</th>
                      {row.map((cell, ci) => (
                        <td key={ci}>{cell}</td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
              {sheet.truncated ? <div className="pv-note">表格较大，仅显示前 300 行</div> : null}
            </div>
          ) : null}
        </div>
      );
    }
    default:
      return message(preview.message ?? '暂不支持预览此类型的文件。');
  }
}
