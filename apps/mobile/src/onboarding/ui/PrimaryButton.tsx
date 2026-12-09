import { Pressable, StyleSheet } from 'react-native';
import { ob } from '../theme';
import { OText } from './OText';

interface Props {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  /** accent = main action, dark = secondary, link = text only */
  variant?: 'accent' | 'dark' | 'link';
  accessibilityHint?: string;
}

export function PrimaryButton({ title, onPress, disabled = false, variant = 'accent', accessibilityHint }: Props) {
  const bg = disabled ? ob.disabledBg : variant === 'accent' ? ob.accent : variant === 'dark' ? ob.card : 'transparent';
  const fg = disabled ? ob.disabledText : variant === 'accent' ? ob.onAccent : variant === 'dark' ? ob.text : ob.accent;
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      accessibilityHint={accessibilityHint}
      style={({ pressed }) => [
        styles.base,
        { backgroundColor: bg, opacity: pressed ? 0.85 : 1 },
        variant === 'dark' && !disabled && styles.border,
      ]}
    >
      <OText style={{ color: fg, fontSize: 17, fontWeight: '700' }}>{title}</OText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  base: { minHeight: 52, borderRadius: ob.radius, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 20 },
  border: { borderWidth: 1, borderColor: ob.border },
});
