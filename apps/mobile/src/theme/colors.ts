// Single source of truth for app colors.
// Tailwind classes read them as CSS variables (see theme.ts + tailwind.config.js);
// navigation (tab bar, headers) reads the hex values directly.

export type ColorScheme = 'light' | 'dark';

export type ColorToken =
  | 'primary'
  | 'primary-soft'
  | 'on-primary'
  | 'background'
  | 'surface'
  | 'border'
  | 'foreground'
  | 'muted'
  | 'danger'
  | 'danger-soft';

export const colors: Record<ColorScheme, Record<ColorToken, string>> = {
  light: {
    primary: '#0F5C55',
    'primary-soft': '#E3F1EE',
    'on-primary': '#FFFFFF',
    background: '#F7F9F8',
    surface: '#FFFFFF',
    border: '#DDE5E2',
    foreground: '#10201C',
    muted: '#5B6B66',
    danger: '#B42318',
    'danger-soft': '#FDECEA',
  },
  dark: {
    primary: '#5FC4B5',
    'primary-soft': '#12332E',
    'on-primary': '#062621',
    background: '#0B1412',
    surface: '#13201D',
    border: '#23332F',
    foreground: '#E6EEEC',
    muted: '#94A6A1',
    danger: '#F97066',
    'danger-soft': '#3A1512',
  },
};
