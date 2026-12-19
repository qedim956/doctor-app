import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { useI18n } from '../i18n/I18nProvider';
import { useTheme } from '../theme/useTheme';
import { AppText, Card } from './ui';

/** Opens the AI nutrition assistant (CLAUDE.md §12: reachable from Home and Meal Plan). */
export function AssistantEntry() {
  const { t } = useI18n();
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={() => router.push('/assistant')}>
      <Card className="flex-row items-center gap-3">
        <MaterialCommunityIcons name="chat-processing-outline" size={28} color={colors.primary} />
        <View className="flex-1">
          <AppText className="font-semibold">{t('assistant.open')}</AppText>
          <AppText variant="caption">{t('assistant.openHint')}</AppText>
        </View>
        <MaterialCommunityIcons name="chevron-right" size={24} color={colors.muted} />
      </Card>
    </Pressable>
  );
}
