import Ionicons from '@expo/vector-icons/Ionicons';
import { type ComponentRef, type Ref, useState } from 'react';
import { Pressable, TextInput, View, type TextInputProps } from 'react-native';
import { useTheme } from '../../theme/useTheme';
import { AppText } from './AppText';
import { tr } from '../../i18n/translate';

export type TextFieldHandle = ComponentRef<typeof TextInput>;
type Props = Omit<TextInputProps, 'ref'> & { label: string; error?: string; ref?: Ref<TextFieldHandle> };

/** Text input with a label; a password field (secureTextEntry) gets a show / hide eye. */
export function TextField({ label, error, secureTextEntry, ref, ...rest }: Props) {
  const { colors } = useTheme();
  const [hidden, setHidden] = useState(true);
  return (
    <View className="gap-1.5">
      <AppText variant="label">{label}</AppText>
      <View className="justify-center">
        <TextInput
          ref={ref}
          placeholderTextColor={colors.muted}
          accessibilityLabel={label}
          secureTextEntry={secureTextEntry ? hidden : false}
          className={`min-h-14 rounded-2xl border bg-surface px-4 text-base text-foreground ${secureTextEntry ? 'pr-12' : ''} ${error ? 'border-danger' : 'border-border'}`}
          {...rest}
        />
        {secureTextEntry && (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={hidden ? tr('common.showPassword') : tr('common.hidePassword')}
            onPress={() => setHidden((h) => !h)}
            className="absolute right-3 p-1"
          >
            <Ionicons name={hidden ? 'eye-outline' : 'eye-off-outline'} size={22} color={colors.muted} />
          </Pressable>
        )}
      </View>
      {error && <AppText className="text-sm text-danger">{error}</AppText>}
    </View>
  );
}
