import { View } from 'react-native';
import { AppText } from './AppText';

/** A non-error heads-up (the action succeeded, but there is something to know). */
export function NoticeBanner({ message }: { message: string }) {
  return (
    <View accessibilityRole="alert" className="rounded-xl bg-primary-soft p-3">
      <AppText>{message}</AppText>
    </View>
  );
}
