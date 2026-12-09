import { ActivityIndicator, Pressable, Text, type PressableProps } from 'react-native';
import { useTheme } from '../../theme/useTheme';

type Props = Omit<PressableProps, 'children'> & {
  title: string;
  loading?: boolean;
  variant?: 'primary' | 'secondary';
};

export function Button({ title, loading = false, variant = 'primary', disabled, ...rest }: Props) {
  const { colors } = useTheme();
  const isDisabled = disabled || loading;
  const container =
    variant === 'primary' ? 'bg-primary' : 'bg-primary-soft';
  const label = variant === 'primary' ? 'text-primary-foreground' : 'text-primary';

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled: isDisabled, busy: loading }}
      disabled={isDisabled}
      className={`min-h-14 flex-row items-center justify-center gap-2 rounded-2xl px-5 active:opacity-80 ${container} ${isDisabled ? 'opacity-60' : ''}`}
      {...rest}
    >
      {loading && (
        <ActivityIndicator color={variant === 'primary' ? colors['on-primary'] : colors.primary} />
      )}
      <Text className={`text-base font-semibold ${label}`}>{title}</Text>
    </Pressable>
  );
}
