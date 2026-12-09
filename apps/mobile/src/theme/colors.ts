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
  | 'danger-soft'
  | 'accent'
  | 'accent-soft'
  | 'success'
  | 'success-soft'
  | 'info'
  | 'info-soft';

// Medical palette (user, 2026-12-03): white surfaces, sky-tinted background, clinical blue
// primary, sky blue for water/info, green for "within target", a small amber accent.
// Text on primary keeps WCAG AA contrast (#1565C0 on white ≈ 5.7:1).
export const colors: Record<ColorScheme, Record<ColorToken, string>> = {
  light: {
    primary: '#1565C0',
    'primary-soft': '#E3EFFD',
    'on-primary': '#FFFFFF',
    background: '#F4F8FD',
    surface: '#FFFFFF',
    border: '#DCE7F3',
    foreground: '#10243E',
    muted: '#5B6F88',
    danger: '#C62828',
    'danger-soft': '#FDECEC',
    accent: '#E08A00',
    'accent-soft': '#FFF4E0',
    success: '#1E8E5A',
    'success-soft': '#E2F5EC',
    info: '#0284C7',
    'info-soft': '#E0F2FE',
  },
  dark: {
    primary: '#64A8F2',
    'primary-soft': '#13304F',
    'on-primary': '#06182E',
    background: '#0B1726',
    surface: '#12233A',
    border: '#1F3552',
    foreground: '#E6F0FB',
    muted: '#93A8C2',
    danger: '#F87171',
    'danger-soft': '#3A1515',
    accent: '#FBBF24',
    'accent-soft': '#3A2E0F',
    success: '#4ADE9B',
    'success-soft': '#123526',
    info: '#38BDF8',
    'info-soft': '#0E2F45',
  },
};
