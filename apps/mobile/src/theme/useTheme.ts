import { colors, type ColorScheme } from './colors';

// For places that need raw color values instead of classes
// (navigation options, placeholderTextColor, ActivityIndicator, icons).
/** Always light: a clinical white look (user, 2026-12-03). The dark palette is kept for later. */
function activeScheme(): ColorScheme {
  return 'light';
}

export function useTheme() {
  const scheme = activeScheme();
  return { scheme, colors: colors[scheme] };
}
