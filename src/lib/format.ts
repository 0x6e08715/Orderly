export function formatBytes(n: number): string {
  if (!n || n < 0) return '0 B';
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(n < 10 * 1024 ? 1 : 0)} KB`;
  if (n < 1024 * 1024 * 1024) return `${(n / 1024 / 1024).toFixed(1)} MB`;
  return `${(n / 1024 / 1024 / 1024).toFixed(2)} GB`;
}

export function formatTime(unix: number): string {
  if (!unix) return '—';
  const d = new Date(unix * 1000);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function formatDateShort(unix: number): string {
  if (!unix) return '';
  const d = new Date(unix * 1000);
  const p = (x: number) => String(x).padStart(2, '0');
  return `${d.getMonth() + 1}/${d.getDate()}`;
}

export function formatUpdated(ts: string): string {
  if (!ts) return '';
  // stored as "YYYY-MM-DD HH:MM:SS" local time
  const today = new Date();
  const p = (x: number) => String(x).padStart(2, '0');
  const todayStr = `${today.getFullYear()}-${p(today.getMonth() + 1)}-${p(today.getDate())}`;
  if (ts.startsWith(todayStr)) return `今天 ${ts.slice(11, 16)}`;
  return ts.slice(0, 10);
}

export function baseName(p: string): string {
  const parts = p.split(/[\\/]/);
  return parts[parts.length - 1] || p;
}

export function dirName(p: string): string {
  const idx = Math.max(p.lastIndexOf('\\'), p.lastIndexOf('/'));
  return idx > 0 ? p.slice(0, idx) : p;
}

/** Short badge text shown on file nodes, e.g. PDF, DWG, DOCX */
export function extBadge(ext: string): string {
  const e = (ext || '').toLowerCase();
  if (!e) return '';
  return e.length > 4 ? e.slice(0, 4).toUpperCase() : e.toUpperCase();
}

export interface KindStyle {
  label: string;
  color: string;
}

export function previewKindLabel(kind: string, ext: string): string {
  const e = ext.toLowerCase();
  if (e === 'dwg' || e === 'dxf') return e.toUpperCase();
  switch (kind) {
    case 'image':
      return '图片';
    case 'video':
      return '视频';
    case 'audio':
      return '音频';
    case 'pdf':
      return 'PDF';
    case 'docx':
      return e === 'docx' ? 'Word' : '文档';
    case 'xlsx':
      return '表格';
    case 'text':
      return e === 'md' ? 'Markdown' : '文本';
    default:
      return e ? e.toUpperCase() : '文件';
  }
}

export function cssEscapeId(s: string): string {
  return s.replace(/[^a-zA-Z0-9_-]/g, '_');
}
