import { UiStyleKey } from '../types/serverOs';

export interface UiStyleDefinition {
  key: UiStyleKey;
  label: string;
  description: string;
  preview: {
    canvas: string;
    card: string;
    bar: string;
    border: string;
    radius: string;
    glow: string;
  };
}

export const UI_STYLES: Record<UiStyleKey, UiStyleDefinition> = {
  'liquid-glass': {
    key: 'liquid-glass',
    label: 'Liquid Glass',
    description: 'Translucent frosted optics, specular edge rims, and floating lens bars.',
    preview: {
      canvas: 'linear-gradient(135deg, #0d1424 0%, #171f33 55%, #090d16 100%)',
      card: 'rgba(255, 255, 255, 0.14)',
      bar: 'rgba(255, 255, 255, 0.18)',
      border: 'rgba(255, 255, 255, 0.30)',
      radius: '12px',
      glow: 'radial-gradient(circle at 20% 20%, rgba(162, 182, 255, 0.45), transparent 65%)',
    },
  },
  'material-you': {
    key: 'material-you',
    label: 'Material You',
    description: 'Classic Material 3 dark tonal elevation with solid rounded containers.',
    preview: {
      canvas: '#121318',
      card: '#1E1F25',
      bar: '#282A30',
      border: 'rgba(227, 226, 230, 0.14)',
      radius: '10px',
      glow: 'none',
    },
  },
  obsidian: {
    key: 'obsidian',
    label: 'Obsidian',
    description: 'Matte carbon console with crisp hairlines and precision corners.',
    preview: {
      canvas: '#08090B',
      card: '#111318',
      bar: '#171A21',
      border: 'rgba(255, 255, 255, 0.12)',
      radius: '4px',
      glow: 'none',
    },
  },
  nordic: {
    key: 'nordic',
    label: 'Nordic Frost',
    description: 'Calm Scandinavian slate-blue matte surfaces with arctic highlights.',
    preview: {
      canvas: 'linear-gradient(160deg, #101824 0%, #152030 100%)',
      card: 'rgba(28, 40, 56, 0.88)',
      bar: 'rgba(34, 48, 66, 0.92)',
      border: 'rgba(186, 218, 255, 0.18)',
      radius: '8px',
      glow: 'radial-gradient(circle at 80% 15%, rgba(132, 194, 240, 0.25), transparent 65%)',
    },
  },
};

export const UI_STYLE_LIST: UiStyleDefinition[] = [
  UI_STYLES['liquid-glass'],
  UI_STYLES['material-you'],
  UI_STYLES.obsidian,
  UI_STYLES.nordic,
];

export const VALID_UI_STYLES: UiStyleKey[] = UI_STYLE_LIST.map((s) => s.key);

export function applyUiStyle(key: UiStyleKey): void {
  const safeKey: UiStyleKey = key in UI_STYLES ? key : 'liquid-glass';
  document.documentElement.setAttribute('data-ui-style', safeKey);
}
