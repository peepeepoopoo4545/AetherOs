import { MaterialAccentKey } from '../types/serverOs';

export interface MaterialAccentPalette {
  key: MaterialAccentKey;
  label: string;
  swatch: string;
  primary: string;
  onPrimary: string;
  primaryContainer: string;
  onPrimaryContainer: string;
  secondaryContainer: string;
  onSecondaryContainer: string;
  tertiary: string;
  accentRgb: string;
  accentSecondaryRgb: string;
}

export const MATERIAL_ACCENTS: Record<MaterialAccentKey, MaterialAccentPalette> = {
  lavender: {
    key: 'lavender',
    label: 'Lavender',
    swatch: '#C4D0FF',
    primary: '#C4D0FF',
    onPrimary: '#141E4C',
    primaryContainer: 'rgba(130, 152, 255, 0.34)',
    onPrimaryContainer: '#EDF0FF',
    secondaryContainer: 'rgba(255, 255, 255, 0.12)',
    onSecondaryContainer: 'rgba(238, 242, 255, 0.94)',
    tertiary: '#A5E8F8',
    accentRgb: '162, 182, 255',
    accentSecondaryRgb: '138, 214, 245',
  },
  sage: {
    key: 'sage',
    label: 'Sage Green',
    swatch: '#A9E2B6',
    primary: '#A9E2B6',
    onPrimary: '#0E351C',
    primaryContainer: 'rgba(104, 204, 134, 0.30)',
    onPrimaryContainer: '#E9FBF0',
    secondaryContainer: 'rgba(255, 255, 255, 0.12)',
    onSecondaryContainer: 'rgba(230, 248, 236, 0.94)',
    tertiary: '#9ED8E8',
    accentRgb: '134, 218, 156',
    accentSecondaryRgb: '138, 214, 230',
  },
  ocean: {
    key: 'ocean',
    label: 'Ocean Blue',
    swatch: '#9AD4FF',
    primary: '#9AD4FF',
    onPrimary: '#062C4D',
    primaryContainer: 'rgba(84, 174, 255, 0.32)',
    onPrimaryContainer: '#E8F4FF',
    secondaryContainer: 'rgba(255, 255, 255, 0.12)',
    onSecondaryContainer: 'rgba(226, 240, 255, 0.94)',
    tertiary: '#C9C4FF',
    accentRgb: '112, 192, 255',
    accentSecondaryRgb: '164, 184, 255',
  },
  terracotta: {
    key: 'terracotta',
    label: 'Terracotta',
    swatch: '#FFBC9E',
    primary: '#FFBC9E',
    onPrimary: '#4B1D0C',
    primaryContainer: 'rgba(255, 146, 108, 0.30)',
    onPrimaryContainer: '#FFF0EA',
    secondaryContainer: 'rgba(255, 255, 255, 0.12)',
    onSecondaryContainer: 'rgba(255, 236, 228, 0.94)',
    tertiary: '#F2D59B',
    accentRgb: '255, 168, 134',
    accentSecondaryRgb: '242, 206, 142',
  },
};

export function applyMaterialAccent(key: MaterialAccentKey): void {
  const palette = MATERIAL_ACCENTS[key] || MATERIAL_ACCENTS.lavender;
  const root = document.documentElement;
  root.style.setProperty('--md-primary', palette.primary);
  root.style.setProperty('--md-on-primary', palette.onPrimary);
  root.style.setProperty('--md-primary-container', palette.primaryContainer);
  root.style.setProperty('--md-on-primary-container', palette.onPrimaryContainer);
  root.style.setProperty('--md-secondary-container', palette.secondaryContainer);
  root.style.setProperty('--md-on-secondary-container', palette.onSecondaryContainer);
  root.style.setProperty('--md-tertiary', palette.tertiary);
  root.style.setProperty('--lg-accent-rgb', palette.accentRgb);
  root.style.setProperty('--lg-accent-secondary-rgb', palette.accentSecondaryRgb);
}
