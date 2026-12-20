export type WallpaperType = 'shader' | 'video' | 'image';
export type ShaderWallpaperId = 'nebula' | 'cyber-grid' | 'deep-space';

export interface WallpaperConfig {
  type: WallpaperType;
  shaderId: ShaderWallpaperId;
  videoUrl: string;
  imageUrl: string;
}

export type DesktopWidgetType =
  | 'telemetry'
  | 'storage'
  | 'quick-actions'
  | 'app-shortcut';

export interface DesktopWidgetItem {
  id: string;
  type: DesktopWidgetType;
  appId?: string;
  appSlug?: string;
  col: number;
  row: number;
  colSpan: number;
  rowSpan: number;
}

export interface DesktopLayoutState {
  wallpaper: WallpaperConfig;
  widgets: DesktopWidgetItem[];
  pinnedAppSlugs: string[];
}

export interface WindowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type SnapEdge = 'left' | 'right' | null;

export interface SpotlightEntry {
  id: string;
  group: 'apps' | 'actions' | 'settings';
  title: string;
  subtitle: string;
  keywords?: string;
}

export const DESKTOP_STATE_STORAGE_KEY = 'aetheros-desktop-state-v1';

export const SHADER_WALLPAPERS: {
  id: ShaderWallpaperId;
  label: string;
  subtitle: string;
  preview: string;
}[] = [
  {
    id: 'nebula',
    label: 'Nebula Flow',
    subtitle: 'Drifting accent refraction gradients',
    preview:
      'radial-gradient(circle at 22% 28%, rgba(162, 182, 255, 0.78), transparent 58%), radial-gradient(circle at 80% 72%, rgba(56, 189, 248, 0.54), transparent 62%), #080d1a',
  },
  {
    id: 'cyber-grid',
    label: 'Cyber Grid',
    subtitle: 'Scrolling vector grid & horizon glow',
    preview:
      'repeating-linear-gradient(to right, rgba(96, 165, 250, 0.34) 0 1px, transparent 1px 10px), repeating-linear-gradient(to bottom, rgba(96, 165, 250, 0.34) 0 1px, transparent 1px 10px), radial-gradient(circle at 50% 25%, rgba(56, 189, 248, 0.38), transparent 72%), #060a12',
  },
  {
    id: 'deep-space',
    label: 'Deep Space Minimal',
    subtitle: 'Calm obsidian starfield for legibility',
    preview:
      'radial-gradient(circle at 25% 22%, rgba(162, 182, 255, 0.38), transparent 55%), radial-gradient(circle at 72% 68%, rgba(255, 255, 255, 0.32) 1px, transparent 2px), radial-gradient(circle at 38% 72%, rgba(255, 255, 255, 0.25) 1px, transparent 2px), linear-gradient(160deg, #05070d, #0a101f)',
  },
];

export const BUILTIN_VIDEO_WALLPAPERS: {
  label: string;
  url: string;
}[] = [
  {
    label: 'None (Custom URL)',
    url: '',
  },
  {
    label: 'Ambient Aurora Loop',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-abstract-dark-blue-and-purple-waves-33165-large.mp4',
  },
  {
    label: 'Starry Night Flow',
    url: 'https://assets.mixkit.co/videos/preview/mixkit-stars-in-space-background-1610-large.mp4',
  },
];

export const DEFAULT_DESKTOP_STATE: DesktopLayoutState = {
  wallpaper: {
    type: 'shader',
    shaderId: 'nebula',
    videoUrl: '',
    imageUrl: '',
  },
  widgets: [
    {
      id: 'w-telemetry',
      type: 'telemetry',
      col: 0,
      row: 0,
      colSpan: 2,
      rowSpan: 2,
    },
    {
      id: 'w-storage',
      type: 'storage',
      col: 2,
      row: 0,
      colSpan: 1,
      rowSpan: 1,
    },
    {
      id: 'w-actions',
      type: 'quick-actions',
      col: 2,
      row: 1,
      colSpan: 1,
      rowSpan: 1,
    },
    {
      id: 'w-app-jellyfin',
      type: 'app-shortcut',
      appSlug: 'jellyfin',
      col: 0,
      row: 2,
      colSpan: 1,
      rowSpan: 1,
    },
    {
      id: 'w-app-immich',
      type: 'app-shortcut',
      appSlug: 'immich',
      col: 1,
      row: 2,
      colSpan: 1,
      rowSpan: 1,
    },
  ],
  pinnedAppSlugs: ['jellyfin', 'immich', 'localai'],
};

const VALID_SHADERS: ShaderWallpaperId[] = ['nebula', 'cyber-grid', 'deep-space'];
const VALID_WP_TYPES: WallpaperType[] = ['shader', 'video', 'image'];
const VALID_WIDGET_TYPES: DesktopWidgetType[] = [
  'telemetry',
  'storage',
  'quick-actions',
  'app-shortcut',
];

export function sanitizeDesktopState(raw: unknown): DesktopLayoutState {
  if (!raw || typeof raw !== 'object') {
    return structuredClone(DEFAULT_DESKTOP_STATE);
  }
  const obj = raw as Partial<DesktopLayoutState>;
  const wp = obj.wallpaper || ({} as Partial<WallpaperConfig>);
  const wallpaper: WallpaperConfig = {
    type: wp.type && VALID_WP_TYPES.includes(wp.type) ? wp.type : 'shader',
    shaderId:
      wp.shaderId && VALID_SHADERS.includes(wp.shaderId) ? wp.shaderId : 'nebula',
    videoUrl: typeof wp.videoUrl === 'string' ? wp.videoUrl : '',
    imageUrl: typeof wp.imageUrl === 'string' ? wp.imageUrl : '',
  };

  const widgets: DesktopWidgetItem[] = Array.isArray(obj.widgets)
    ? obj.widgets
        .filter(
          (w): w is DesktopWidgetItem =>
            Boolean(w) &&
            typeof w.id === 'string' &&
            VALID_WIDGET_TYPES.includes(w.type),
        )
        .map((w) => ({
          id: w.id,
          type: w.type,
          ...(typeof w.appId === 'string' ? { appId: w.appId } : {}),
          ...(typeof w.appSlug === 'string' ? { appSlug: w.appSlug } : {}),
          col: Number.isFinite(w.col) ? Math.max(0, Math.min(3, Math.round(w.col))) : 0,
          row: Number.isFinite(w.row) ? Math.max(0, Math.min(6, Math.round(w.row))) : 0,
          colSpan: Number.isFinite(w.colSpan) ? Math.max(1, Math.min(2, Math.round(w.colSpan))) : 1,
          rowSpan: Number.isFinite(w.rowSpan) ? Math.max(1, Math.min(2, Math.round(w.rowSpan))) : 1,
        }))
    : structuredClone(DEFAULT_DESKTOP_STATE.widgets);

  const pinnedAppSlugs = Array.isArray(obj.pinnedAppSlugs)
    ? obj.pinnedAppSlugs.filter((s): s is string => typeof s === 'string' && s.length > 0)
    : [...DEFAULT_DESKTOP_STATE.pinnedAppSlugs];

  return { wallpaper, widgets, pinnedAppSlugs };
}

export function loadDesktopState(): DesktopLayoutState {
  try {
    const raw = window.localStorage.getItem(DESKTOP_STATE_STORAGE_KEY);
    if (!raw) return structuredClone(DEFAULT_DESKTOP_STATE);
    return sanitizeDesktopState(JSON.parse(raw));
  } catch {
    return structuredClone(DEFAULT_DESKTOP_STATE);
  }
}

export function saveDesktopState(state: DesktopLayoutState): void {
  try {
    window.localStorage.setItem(DESKTOP_STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Ignore storage quota errors (e.g., very large custom images)
  }
}

export function detectSnapEdge(
  pointerX: number,
  viewportW: number,
  threshold = 28,
): SnapEdge {
  if (pointerX <= threshold) return 'left';
  if (pointerX >= viewportW - threshold) return 'right';
  return null;
}

export function computeSnappedRect(
  edge: Exclude<SnapEdge, null>,
  viewportW: number,
  viewportH: number,
  topBarH = 52,
  dockH = 76,
  gap = 10,
): WindowRect {
  const usableH = Math.max(260, viewportH - topBarH - dockH - gap * 2);
  const halfW = Math.max(320, Math.floor((viewportW - gap * 3) / 2));
  return {
    x: edge === 'left' ? gap : gap * 2 + halfW,
    y: topBarH + gap,
    width: halfW,
    height: usableH,
  };
}

export function clampWindowRect(
  rect: WindowRect,
  viewportW: number,
  viewportH: number,
  topBarH = 52,
  dockH = 76,
  minWidth = 340,
  minHeight = 240,
): WindowRect {
  const safeMaxW = Math.max(minWidth, viewportW - 16);
  const safeMaxH = Math.max(minHeight, viewportH - topBarH - dockH);
  const width = Math.max(minWidth, Math.min(rect.width, safeMaxW));
  const height = Math.max(minHeight, Math.min(rect.height, safeMaxH));
  const maxX = Math.max(0, viewportW - Math.min(width, viewportW) + 0);
  const maxY = Math.max(topBarH, viewportH - dockH - 48);
  const x = Math.max(-Math.floor(width * 0.2), Math.min(rect.x, maxX));
  const y = Math.max(topBarH + 4, Math.min(rect.y, maxY));
  return { x, y, width, height };
}

export function cascadeWindowPosition(
  existingCount: number,
  viewportW: number,
  viewportH: number,
  width: number,
  height: number,
  topBarH = 52,
): WindowRect {
  const step = (existingCount % 6) * 28;
  const baseX = Math.max(24, Math.floor((viewportW - width) / 2) - 40 + step);
  const baseY = Math.max(topBarH + 18, Math.floor((viewportH - height) / 2) - 30 + step);
  return clampWindowRect({ x: baseX, y: baseY, width, height }, viewportW, viewportH, topBarH);
}

export function filterSpotlightItems<T extends SpotlightEntry>(
  items: T[],
  query: string,
): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => {
    const hay = `${item.title} ${item.subtitle} ${item.keywords || ''} ${item.group}`.toLowerCase();
    return q.split(/\s+/).every((part) => hay.includes(part));
  });
}
