import { TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { AppText } from './AppText';

type Props = TextInputProps & { label: string; error?: string };

export function TextField({ label, error, ...rest }: Props) {
  const { colors } = useTheme();
  return (
    <View className="gap-1.5">
      <AppText variant="label">{label}</AppText>
      <TextInput
        placeholderTextColor={colors.muted}
        accessibilityLabel={label}
        className={`min-h-12 rounded-xl border bg-surface px-4 text-base text-foreground ${error ? 'border-danger' : 'border-border'}`}
        {...rest}
      />
      {error && <AppText className="text-sm text-danger">{error}</AppText>}
    </View>
  );
}
