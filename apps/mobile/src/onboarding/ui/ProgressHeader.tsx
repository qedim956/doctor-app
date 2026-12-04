import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { Pressable, StyleSheet, View } from 'react-native';
import { t } from '../../i18n';
import { ob } from '../theme';

/** Back arrow + thin progress bar (step / total). */
export function ProgressHeader({ current, total, onBack }: { current: number; total: number; onBack: () => void }) {
  const ratio = total > 0 ? Math.min(1, current / total) : 0;
  return (
    <View style={styles.row}>
      <Pressable onPress={onBack} accessibilityRole="button" accessibilityLabel={t('common.back')} hitSlop={8} style={styles.back}>
        <MaterialCommunityIcons name="chevron-left" size={28} color={ob.text} />
      </Pressable>
      <View
        style={styles.track}
        accessibilityRole="progressbar"
        accessibilityLabel={t('common.progress', { current, total })}
        accessibilityValue={{ min: 0, max: total, now: current }}
      >
        <View style={[styles.fill, { width: `${ratio * 100}%` }]} />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  back: { width: ob.touch, height: ob.touch, alignItems: 'center', justifyContent: 'center', marginLeft: -12 },
  track: { flex: 1, height: 4, borderRadius: 2, backgroundColor: ob.border, overflow: 'hidden', marginRight: ob.touch - 12 },
  fill: { height: 4, borderRadius: 2, backgroundColor: ob.accent },
});
