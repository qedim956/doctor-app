import { Pressable, Text } from 'react-native';

type Props = { label: string; selected: boolean; onPress: () => void };

export function Chip({ label, selected, onPress }: Props) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ selected }}
      onPress={onPress}
      className={`rounded-full px-4 py-2 active:opacity-80 ${selected ? 'bg-primary' : 'bg-primary-soft'}`}
    >
      <Text
        className={selected ? 'font-semibold text-primary-foreground' : 'text-foreground'}
      >
        {label}
      </Text>
    </Pressable>
  );
}
