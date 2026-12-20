import { UiStyleKey } from '../types/serverOs';

export type UiStyleCategory = 'minimal' | 'balanced' | 'advanced';

export type UiStyleLayout =
  | 'minimal-grid'
  | 'minimal-list'
  | 'standard'
  | 'bento'
  | 'command'
  | 'matrix'
  | 'desktop';

export interface UiStyleDefinition {
  key: UiStyleKey;
  label: string;
  category: UiStyleCategory;
  tierLabel: string;
  layout: UiStyleLayout;
  description: string;
  highlights: string;
  preview: {
    canvas: string;
    card: string;
    bar: string;
    border: string;
    radius: string;
    glow: string;
    accent?: string;
    kind: 'minimal-grid' | 'minimal-list' | 'standard' | 'bento' | 'command' | 'matrix' | 'desktop';
  };
}

export const UI_STYLES: Record<UiStyleKey, UiStyleDefinition> = {
  'zen-minimal': {
    key: 'zen-minimal',
    label: 'Zen Minimal',
    category: 'minimal',
    tierLabel: 'Minimal',
    layout: 'minimal-grid',
    description: 'Single-line metrics bar with quiet, distraction-free app cards.',
    highlights: 'Slim telemetry strip · No charts or clutter · Calm hairline cards',
    preview: {
      canvas: '#0e0f11',
      card: '#141518',
      bar: '#141518',
      border: 'rgba(255, 255, 255, 0.11)',
      radius: '8px',
      glow: 'none',
      kind: 'minimal-grid',
    },
  },
  'mono-list': {
    key: 'mono-list',
    label: 'Monolith Quiet',
    category: 'minimal',
    tierLabel: 'Minimal',
    layout: 'minimal-list',
    description: 'Ultra-simple single-row index list with zero boxes or visual noise.',
    highlights: 'Index row layout · Instant open & manage · Maximum whitespace',
    preview: {
      canvas: '#090a0c',
      card: 'transparent',
      bar: '#111216',
      border: 'rgba(255, 255, 255, 0.1)',
      radius: '2px',
      glow: 'none',
      kind: 'minimal-list',
    },
  },
  'liquid-glass': {
    key: 'liquid-glass',
    label: 'Liquid Glass',
    category: 'balanced',
    tierLabel: 'Balanced',
    layout: 'standard',
    description: 'Translucent frosted optics, specular edge rims, and floating lens bars.',
    highlights: 'Frosted depth · Dynamic accent bloom · Floating capsule dock',
    preview: {
      canvas: 'linear-gradient(135deg, #0d1424 0%, #171f33 55%, #090d16 100%)',
      card: 'rgba(255, 255, 255, 0.14)',
      bar: 'rgba(255, 255, 255, 0.18)',
      border: 'rgba(255, 255, 255, 0.30)',
      radius: '12px',
      glow: 'radial-gradient(circle at 20% 20%, rgba(162, 182, 255, 0.45), transparent 65%)',
      kind: 'standard',
    },
  },
  'material-you': {
    key: 'material-you',
    label: 'Material You',
    category: 'balanced',
    tierLabel: 'Balanced',
    layout: 'standard',
    description: 'Classic Material 3 dark tonal elevation with solid rounded containers.',
    highlights: 'Flat tonal layers · Soft rounded corners · Clean contrast',
    preview: {
      canvas: '#121318',
      card: '#1E1F25',
      bar: '#282A30',
      border: 'rgba(227, 226, 230, 0.14)',
      radius: '10px',
      glow: 'none',
      kind: 'standard',
    },
  },
  obsidian: {
    key: 'obsidian',
    label: 'Obsidian',
    category: 'balanced',
    tierLabel: 'Balanced',
    layout: 'standard',
    description: 'Matte carbon console with crisp hairlines and precision corners.',
    highlights: 'High-contrast dark · Tight radius geometry · Zero wallpaper',
    preview: {
      canvas: '#08090B',
      card: '#111318',
      bar: '#171A21',
      border: 'rgba(255, 255, 255, 0.12)',
      radius: '4px',
      glow: 'none',
      kind: 'standard',
    },
  },
  nordic: {
    key: 'nordic',
    label: 'Nordic Frost',
    category: 'balanced',
    tierLabel: 'Balanced',
    layout: 'standard',
    description: 'Calm Scandinavian slate-blue matte surfaces with arctic highlights.',
    highlights: 'Cool slate tint · Subtle frosted blur · Balanced density',
    preview: {
      canvas: 'linear-gradient(160deg, #101824 0%, #152030 100%)',
      card: 'rgba(28, 40, 56, 0.88)',
      bar: 'rgba(34, 48, 66, 0.92)',
      border: 'rgba(186, 218, 255, 0.18)',
      radius: '8px',
      glow: 'radial-gradient(circle at 80% 15%, rgba(132, 194, 240, 0.25), transparent 65%)',
      kind: 'standard',
    },
  },
  'bento-studio': {
    key: 'bento-studio',
    label: 'Bento Studio',
    category: 'advanced',
    tierLabel: 'Feature-Rich',
    layout: 'bento',
    description: 'Modular bento dashboard with radial gauges, quick launch, and live fleet controls.',
    highlights: 'SVG progress rings · Network & quick actions · Sort & Grid/List toggle',
    preview: {
      canvas: 'linear-gradient(145deg, #0b101b 0%, #131a2b 60%, #090d16 100%)',
      card: 'rgba(255, 255, 255, 0.085)',
      bar: 'rgba(255, 255, 255, 0.12)',
      border: 'rgba(255, 255, 255, 0.18)',
      radius: '10px',
      glow: 'radial-gradient(circle at 85% 20%, rgba(146, 178, 255, 0.32), transparent 62%)',
      kind: 'bento',
    },
  },
  'command-center': {
    key: 'command-center',
    label: 'Command Center',
    category: 'advanced',
    tierLabel: 'Feature-Rich',
    layout: 'command',
    description: 'Operations console with persistent sidebar, host specs, live load chart, and inline controls.',
    highlights: 'Desktop sidebar · Live CPU & network panel · Start/Stop/Shell inline',
    preview: {
      canvas: '#080b11',
      card: '#101520',
      bar: '#0c1018',
      border: 'rgba(180, 204, 240, 0.16)',
      radius: '6px',
      glow: 'radial-gradient(circle at 15% 15%, rgba(120, 165, 255, 0.18), transparent 60%)',
      kind: 'command',
    },
  },
  'terminal-ops': {
    key: 'terminal-ops',
    label: 'Terminal Ops',
    category: 'advanced',
    tierLabel: 'Feature-Rich',
    layout: 'matrix',
    description: 'High-density sysadmin workspace with sortable container matrix and resource rail.',
    highlights: 'Full metrics table · Column sorting · Dense inline actions',
    preview: {
      canvas: '#060809',
      card: '#0c1012',
      bar: '#0a0e10',
      border: 'rgba(210, 224, 232, 0.15)',
      radius: '3px',
      glow: 'none',
      kind: 'matrix',
    },
  },
  'aether-desktop': {
    key: 'aether-desktop',
    label: 'Aether Desktop (OS Mode)',
    category: 'advanced',
    tierLabel: 'OS Mode',
    layout: 'desktop',
    description: 'Full-screen browser desktop with live wallpapers, draggable widgets, floating windows, dock, and Ctrl+K Spotlight.',
    highlights: 'Live wallpapers · Snap-to-grid widgets · Floating windows · Ctrl+K Spotlight',
    preview: {
      canvas: 'linear-gradient(135deg, #0b1224 0%, #161d36 52%, #0a0f1c 100%)',
      card: 'rgba(255, 255, 255, 0.13)',
      bar: 'rgba(15, 20, 34, 0.78)',
      border: 'rgba(196, 210, 255, 0.28)',
      radius: '10px',
      glow: 'radial-gradient(circle at 25% 25%, rgba(124, 156, 255, 0.45), transparent 55%), radial-gradient(circle at 80% 75%, rgba(98, 224, 198, 0.28), transparent 58%)',
      kind: 'desktop',
    },
  },
};

export const UI_STYLE_LIST: UiStyleDefinition[] = [
  UI_STYLES['zen-minimal'],
  UI_STYLES['mono-list'],
  UI_STYLES['liquid-glass'],
  UI_STYLES['material-you'],
  UI_STYLES.obsidian,
  UI_STYLES.nordic,
  UI_STYLES['bento-studio'],
  UI_STYLES['command-center'],
  UI_STYLES['terminal-ops'],
  UI_STYLES['aether-desktop'],
];

export const UI_STYLE_GROUPS: {
  category: UiStyleCategory;
  title: string;
  subtitle: string;
  styles: UiStyleDefinition[];
}[] = [
  {
    category: 'minimal',
    title: 'Minimal & Quiet',
    subtitle: 'Simpler layouts with fewer boxes, tighter focus, and calm whitespace.',
    styles: UI_STYLE_LIST.filter((s) => s.category === 'minimal'),
  },
  {
    category: 'balanced',
    title: 'Balanced Classics',
    subtitle: 'Everyday dashboard layout with distinct materials, depth, and color tone.',
    styles: UI_STYLE_LIST.filter((s) => s.category === 'balanced'),
  },
  {
    category: 'advanced',
    title: 'Feature-Rich Workspaces',
    subtitle: 'Denser monitoring panels, extra controls, sidebars, sorting, and inline actions.',
    styles: UI_STYLE_LIST.filter((s) => s.category === 'advanced'),
  },
];

export const VALID_UI_STYLES: UiStyleKey[] = UI_STYLE_LIST.map((s) => s.key);

export function applyUiStyle(key: UiStyleKey): void {
  const safeKey: UiStyleKey = key in UI_STYLES ? key : 'liquid-glass';
  document.documentElement.setAttribute('data-ui-style', safeKey);
}
