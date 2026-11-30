import { Text, View } from 'react-native';

/** Small inline label, e.g. "Köhnə" next to an old lab result. */
export function Badge({ label }: { label: string }) {
  return (
    <View className="self-start rounded-full bg-danger-soft px-2 py-0.5">
      <Text className="text-xs font-semibold text-danger">{label}</Text>
    </View>
  );
}
