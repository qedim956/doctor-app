import { StyleSheet, Text, View } from 'react-native';
import type { Egfr } from '@clinic/api-client';

export function EgfrCard({ egfr }: { egfr: Egfr | null }) {
  if (!egfr) {
    return (
      <View style={styles.card}>
        <Text style={styles.title}>Böyrək filtrasiyası (eGFR)</Text>
        <Text style={styles.muted}>
          Hesablanmayıb: kreatinin analizi lazımdır (xəstə 18 yaşdan kiçikdirsə, bu formula tətbiq olunmur).
        </Text>
      </View>
    );
  }

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Böyrək filtrasiyası (eGFR)</Text>
      <Text style={styles.value}>
        {egfr.value} <Text style={styles.unit}>mL/dəq/1.73 m²</Text>
      </Text>
      <Text style={styles.muted}>
        {egfr.formula} · {egfr.takenAt.slice(0, 10)} tarixli kreatinin əsasında
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { padding: 16, borderRadius: 12, backgroundColor: '#F1F4F2', gap: 4 },
  title: { fontSize: 14, color: '#4A5A54', fontWeight: '600' },
  value: { fontSize: 36, fontWeight: '700' },
  unit: { fontSize: 14, fontWeight: '400', color: '#4A5A54' },
  muted: { color: '#4A5A54' },
});