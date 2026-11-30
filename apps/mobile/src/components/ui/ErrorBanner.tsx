import { View } from 'react-native';
import { AppText } from './AppText';

export function ErrorBanner({ message }: { message: string }) {
  return (
    <View accessibilityRole="alert" className="rounded-xl bg-danger-soft p-3">
      <AppText className="text-danger">{message}</AppText>
    </View>
  );
}
