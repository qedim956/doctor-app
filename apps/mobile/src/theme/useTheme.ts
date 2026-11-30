import { useColorScheme } from 'react-native';
import { colors, type ColorScheme } from './colors';

// For places that need raw color values instead of classes
// (navigation options, placeholderTextColor, ActivityIndicator, icons).
export function useTheme() {
  const scheme: ColorScheme = useColorScheme() === 'dark' ? 'dark' : 'light';
  return { scheme, colors: colors[scheme] };
}
