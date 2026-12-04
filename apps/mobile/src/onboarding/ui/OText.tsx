import { StyleSheet, Text, type TextProps } from 'react-native';
import { ob } from '../theme';

type Variant = 'title' | 'body' | 'muted' | 'caption' | 'big';

/** Text that follows the system font size (capped so layouts survive). */
export function OText({ variant = 'body', style, ...rest }: TextProps & { variant?: Variant }) {
  return <Text maxFontSizeMultiplier={1.8} style={[styles[variant], style]} {...rest} />;
}

const styles = StyleSheet.create({
  title: { color: ob.text, fontSize: 26, lineHeight: 32, fontWeight: '700' },
  body: { color: ob.text, fontSize: 16, lineHeight: 22 },
  muted: { color: ob.muted, fontSize: 14, lineHeight: 20 },
  caption: { color: ob.muted, fontSize: 12, lineHeight: 16 },
  big: { color: ob.text, fontSize: 56, lineHeight: 64, fontWeight: '700' },
});
