import { vars } from 'nativewind';
import { colors, type ColorScheme, type ColorToken } from './colors';

// '#0F5C55' -> '15 92 85' (format used by `rgb(var(--x) / <alpha-value>)`)
function hexToRgbChannels(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`;
}

function toVars(scheme: ColorScheme) {
  const entries = (Object.keys(colors[scheme]) as ColorToken[]).map(
    (token) => [`--color-${token}`, hexToRgbChannels(colors[scheme][token])] as const,
  );
  return vars(Object.fromEntries(entries));
}

export const themeVars: Record<ColorScheme, ReturnType<typeof vars>> = {
  light: toVars('light'),
  dark: toVars('dark'),
};
