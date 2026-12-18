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
}

export const MATERIAL_ACCENTS: Record<MaterialAccentKey, MaterialAccentPalette> = {
  lavender: {
    key: 'lavender',
    label: 'Lavender',
    swatch: '#B8C4FF',
    primary: '#B8C4FF',
    onPrimary: '#1E295E',
    primaryContainer: '#4F5B92',
    onPrimaryContainer: '#DCE2FF',
    secondaryContainer: '#3E4559',
    onSecondaryContainer: '#DBE1F9',
    tertiary: '#E2BBE9',
  },
  sage: {
    key: 'sage',
    label: 'Sage Green',
    swatch: '#A6D5B0',
    primary: '#A6D5B0',
    onPrimary: '#0F381E',
    primaryContainer: '#2D5D3B',
    onPrimaryContainer: '#C2F1CB',
    secondaryContainer: '#394B3E',
    onSecondaryContainer: '#D4E8D7',
    tertiary: '#A8CCE0',
  },
  ocean: {
    key: 'ocean',
    label: 'Ocean Blue',
    swatch: '#9ECAFF',
    primary: '#9ECAFF',
    onPrimary: '#003258',
    primaryContainer: '#1F4E78',
    onPrimaryContainer: '#D1E4FF',
    secondaryContainer: '#384759',
    onSecondaryContainer: '#D3E4F8',
    tertiary: '#D5BEE5',
  },
  terracotta: {
    key: 'terracotta',
    label: 'Terracotta',
    swatch: '#FFB59D',
    primary: '#FFB59D',
    onPrimary: '#561F0E',
    primaryContainer: '#7B3520',
    onPrimaryContainer: '#FFDBD0',
    secondaryContainer: '#523E38',
    onSecondaryContainer: '#F4DCD4',
    tertiary: '#DEC58D',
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
}
