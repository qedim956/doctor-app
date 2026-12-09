import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';
import type { IconName } from '../../components/charts';
import { ob } from '../theme';
import { OText } from './OText';

interface Props {
  label: string;
  icon?: IconName;
  selected: boolean;
  onPress: () => void;
  /** checkbox (multi) or radio (single) semantics for screen readers */
  multi?: boolean;
}

export function ChoiceCard({ label, icon, selected, onPress, multi = false }: Props) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityRole={multi ? 'checkbox' : 'radio'}
      accessibilityState={{ checked: selected }}
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.card,
        selected && styles.selected,
        { opacity: pressed ? 0.85 : 1 },
      ]}
    >
      {icon ? (
        <View style={styles.icon}>
          <MaterialCommunityIcons name={icon} size={22} color={selected ? ob.accent : ob.muted} />
        </View>
      ) : null}
      <OText style={{ flex: 1 }}>{label}</OText>
      {selected ? <MaterialCommunityIcons name="check-circle" size={22} color={ob.accent} /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  card: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: ob.radius,
    borderWidth: 1,
    borderColor: ob.border,
    backgroundColor: ob.card,
  },
  selected: { borderColor: ob.accent, backgroundColor: ob.accentSoft },
  icon: { width: 36, height: 36, borderRadius: 10, backgroundColor: ob.bg, alignItems: 'center', justifyContent: 'center' },
});
