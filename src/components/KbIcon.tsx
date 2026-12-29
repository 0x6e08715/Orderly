import type { LucideIcon } from 'lucide-react';
import {
  BookOpen,
  Bookmark,
  CalendarDays,
  ClipboardList,
  CodeXml,
  Compass,
  Database,
  FileText,
  Flag,
  FolderKanban,
  Layers,
  LifeBuoy,
  Lightbulb,
  ListChecks,
  Map as MapIcon,
  MessageSquareText,
  NotebookPen,
  Pin,
  Presentation,
  ReceiptText,
  Rocket,
  ShieldCheck,
  SquarePen,
  Star,
  Target,
  TriangleAlert,
  Users,
  Workflow,
  Wrench,
  Bug,
} from 'lucide-react';

export interface KbIconDef {
  key: string;
  label: string;
  tone: string;
  Icon: LucideIcon;
}

/** 知识库页面图标（Lucide 矢量线性图标，按页面用途配语义色） */
export const KB_ICONS: KbIconDef[] = [
  { key: 'file-text', label: '页面', tone: '#0a84ff', Icon: FileText },
  { key: 'notebook-pen', label: '笔记', tone: '#8e6be8', Icon: NotebookPen },
  { key: 'square-pen', label: '草稿', tone: '#30b0c7', Icon: SquarePen },
  { key: 'book-open', label: '手册', tone: '#34c759', Icon: BookOpen },
  { key: 'list-checks', label: '清单', tone: '#ff9500', Icon: ListChecks },
  { key: 'clipboard-list', label: '记录', tone: '#ff5f8f', Icon: ClipboardList },
  { key: 'rocket', label: '发布', tone: '#6b5cf0', Icon: Rocket },
  { key: 'life-buoy', label: '排障', tone: '#30b0c7', Icon: LifeBuoy },
  { key: 'wrench', label: '修复', tone: '#ff9500', Icon: Wrench },
  { key: 'triangle-alert', label: '风险', tone: '#ff453a', Icon: TriangleAlert },
  { key: 'lightbulb', label: '灵感', tone: '#ffb020', Icon: Lightbulb },
  { key: 'target', label: '目标', tone: '#ff5f8f', Icon: Target },
  { key: 'flag', label: '里程碑', tone: '#ff9500', Icon: Flag },
  { key: 'map', label: '路线', tone: '#34c759', Icon: MapIcon },
  { key: 'compass', label: '指南', tone: '#0a84ff', Icon: Compass },
  { key: 'layers', label: '架构', tone: '#8e6be8', Icon: Layers },
  { key: 'code-xml', label: '技术', tone: '#30b0c7', Icon: CodeXml },
  { key: 'bug', label: '缺陷', tone: '#ff453a', Icon: Bug },
  { key: 'shield-check', label: '规范', tone: '#34c759', Icon: ShieldCheck },
  { key: 'database', label: '数据', tone: '#6b5cf0', Icon: Database },
  { key: 'workflow', label: '流程', tone: '#8e6be8', Icon: Workflow },
  { key: 'users', label: '团队', tone: '#0a84ff', Icon: Users },
  { key: 'calendar-days', label: '计划', tone: '#ff9500', Icon: CalendarDays },
  { key: 'star', label: '重点', tone: '#ffb020', Icon: Star },
  { key: 'pin', label: '置顶', tone: '#ff5f8f', Icon: Pin },
  { key: 'bookmark', label: '收藏', tone: '#0a84ff', Icon: Bookmark },
  { key: 'receipt-text', label: '票据', tone: '#34c759', Icon: ReceiptText },
  { key: 'message-square-text', label: '会议', tone: '#8e6be8', Icon: MessageSquareText },
  { key: 'presentation', label: '汇报', tone: '#ff9500', Icon: Presentation },
  { key: 'folder-kanban', label: '项目', tone: '#30b0c7', Icon: FolderKanban },
];

export const DEFAULT_KB_ICON = 'file-text';

const BY_KEY = new Map<string, KbIconDef>(KB_ICONS.map((it) => [it.key, it] as const));

/** 兼容旧版本保存的 emoji 图标，读取 / 渲染时自动映射为对应的矢量图标 */
const LEGACY_EMOJI: Record<string, string> = {
  '📄': 'file-text',
  '📝': 'notebook-pen',
  '📚': 'book-open',
  '💡': 'lightbulb',
  '🔧': 'wrench',
  '📐': 'layers',
  '⚠': 'triangle-alert',
  '🧭': 'compass',
  '📌': 'pin',
  '⭐': 'star',
  '🏗': 'layers',
  '🧾': 'receipt-text',
  '🚀': 'rocket',
  '🛠': 'wrench',
  '📋': 'clipboard-list',
  '✅': 'list-checks',
  '🎯': 'target',
};

export function normalizeKbIcon(raw: string | null | undefined): string {
  const s = (raw ?? '').trim();
  if (!s) return DEFAULT_KB_ICON;
  if (BY_KEY.has(s)) return s;
  const plain = s.replace(/\uFE0F/g, '');
  const mapped = LEGACY_EMOJI[plain] ?? LEGACY_EMOJI[s];
  return mapped && BY_KEY.has(mapped) ? mapped : DEFAULT_KB_ICON;
}

export function kbIconDef(raw: string | null | undefined): KbIconDef {
  return BY_KEY.get(normalizeKbIcon(raw)) ?? KB_ICONS[0];
}

export default function KbIcon({
  icon,
  size = 16,
  strokeWidth = 2,
  className,
}: {
  icon: string | null | undefined;
  size?: number;
  strokeWidth?: number;
  className?: string;
}) {
  const Glyph = kbIconDef(icon).Icon;
  return <Glyph size={size} strokeWidth={strokeWidth} className={className} aria-hidden="true" />;
}
