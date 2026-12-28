export type ThemeMode = 'light' | 'dark' | 'system';

export interface AppSettings {
  themeMode: ThemeMode;
  accent: string;
}

export interface AccentOption {
  name: string;
  /** 当前选中值（把浅色 accent 作为设置里保存的值） */
  id: string;
  light: { accent: string; fill: string; text: string };
  dark: { accent: string; fill: string; text: string };
}

/**
 * Apple 系统强调色（7 种）。fill 用于带白字的实心按钮与选中行（白字对比度 ≥ 4.5:1），
 * text 用于浅底/暗底上的着色文字与图标（对比度 ≥ 4.5:1），accent 用于焦点环、选中指示等。
 */
export const ACCENT_OPTIONS: AccentOption[] = [
  {
    name: '蓝色',
    id: '#007aff',
    light: { accent: '#007aff', fill: '#0071ec', text: '#005cc2' },
    dark: { accent: '#0a84ff', fill: '#0974df', text: '#4da2ff' },
  },
  {
    name: '靛蓝',
    id: '#5856d6',
    light: { accent: '#5856d6', fill: '#4643b8', text: '#443dbb' },
    dark: { accent: '#6d7cff', fill: '#4b57d6', text: '#a7aaff' },
  },
  {
    name: '紫色',
    id: '#af52de',
    light: { accent: '#af52de', fill: '#8a3ab5', text: '#8a3ab5' },
    dark: { accent: '#bf5af2', fill: '#8a3ab5', text: '#d896ff' },
  },
  {
    name: '粉色',
    id: '#ff2d55',
    light: { accent: '#ff2d55', fill: '#d62b4c', text: '#c4183c' },
    dark: { accent: '#ff375f', fill: '#d62b4c', text: '#ff8fa8' },
  },
  {
    name: '橙色',
    id: '#ff9500',
    light: { accent: '#ff9500', fill: '#a85c00', text: '#96590a' },
    dark: { accent: '#ff9f0a', fill: '#a85c00', text: '#ffb340' },
  },
  {
    name: '绿色',
    id: '#34c759',
    light: { accent: '#34c759', fill: '#1b7f37', text: '#0f6b34' },
    dark: { accent: '#30d158', fill: '#1c7a37', text: '#5ee08a' },
  },
  {
    name: '石墨',
    id: '#8e8e93',
    light: { accent: '#8e8e93', fill: '#636366', text: '#5e5e63' },
    dark: { accent: '#98989d', fill: '#5c5c60', text: '#c2c2c8' },
  },
];

export function accentOptionOf(accent: string): AccentOption {
  const lower = (accent || '').toLowerCase();
  return ACCENT_OPTIONS.find((a) => a.id.toLowerCase() === lower) ?? ACCENT_OPTIONS[0];
}

export const DEFAULT_SETTINGS: AppSettings = {
  themeMode: 'system',
  accent: ACCENT_OPTIONS[0].id,
};

/** v2：默认改为「跟随系统」，强调色改为 Apple 系统色 */
const STORAGE_KEY = 'orderly.settings.v2';

export function loadSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const mode: ThemeMode = parsed.themeMode === 'light' || parsed.themeMode === 'dark' || parsed.themeMode === 'system' ? parsed.themeMode : DEFAULT_SETTINGS.themeMode;
    const accent = typeof parsed.accent === 'string' ? accentOptionOf(parsed.accent).id : DEFAULT_SETTINGS.accent;
    return { themeMode: mode, accent };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(s: AppSettings) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
  } catch {
    /* ignore quota errors */
  }
}

export function resolveTheme(mode: ThemeMode): 'light' | 'dark' {
  if (mode === 'system') {
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  }
  return mode;
}

export function applySettings(s: AppSettings) {
  const root = document.documentElement;
  const resolved = resolveTheme(s.themeMode);
  root.dataset.theme = resolved;
  const opt = accentOptionOf(s.accent);
  const palette = resolved === 'dark' ? opt.dark : opt.light;
  root.style.setProperty('--accent', palette.accent);
  root.style.setProperty('--accent-fill', palette.fill);
  root.style.setProperty('--accent-text', palette.text);
}
