import Ionicons from '@expo/vector-icons/Ionicons';
import { View } from 'react-native';
import { AppText, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';

// Placeholder until the fluid intake module (handoff §7) is built.
export default function FluidsScreen() {
  const { colors } = useTheme();
  return (
    <Screen>
      <View className="items-center gap-3 py-16">
        <View className="h-16 w-16 items-center justify-center rounded-full bg-primary-soft">
          <Ionicons name="water" size={32} color={colors.primary} />
        </View>
        <AppText variant="heading">Maye izləmə</AppText>
        <AppText variant="caption" className="text-center">
          Tezliklə: gün ərzində içdiyin mayeni buradan qeyd edəcəksən.
        </AppText>
      </View>
    </Screen>
  );
}
