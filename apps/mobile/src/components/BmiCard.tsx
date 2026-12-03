import { View } from 'react-native';
import { router } from 'expo-router';
import {
  type Answers,
  BMI_CATEGORIES,
  BMI_NORMAL_RANGE,
  BMI_SOURCE,
  type BmiCategoryKey,
  bmiCategory,
  DERIVED_BMI,
  derivedBmi,
  type KnownValues,
} from '@clinic/domain';
import { AppText, Button, Card } from './ui';

/** Fixed category colours (same in both themes, readable on light and dark surfaces). */
const COLOR: Record<BmiCategoryKey, string> = {
  underweight: '#3B82F6',
  normal: '#16A34A',
  overweight: '#F59E0B',
  obesity_1: '#F97316',
  obesity_2: '#EF4444',
  obesity_3: '#B91C1C',
};

/** Scale shown: 15–40 kg/m² (values outside are pinned to the ends). */
const SCALE_FROM = 15;
const SCALE_TO = 40;
const pos = (v: number) => (Math.min(Math.max(v, SCALE_FROM), SCALE_TO) - SCALE_FROM) / (SCALE_TO - SCALE_FROM);

/**
 * BMI as the patient's main indicator (owner 2026-12-03): large number, WHO category and a
 * coloured scale with the patient's position. Information only, no diagnosis.
 */
export function BmiCard({ answers, known }: { answers: Answers; known: KnownValues }) {
  const num = (key: string) => {
    const a = known[key] ?? answers[key];
    return a && 'value' in a && typeof a.value === 'number' ? a.value : undefined;
  };
  const heightCm = num(DERIVED_BMI.heightCm);
  const weightKg = num(DERIVED_BMI.weightKg);
  const bmi = derivedBmi(answers, known);

  if (bmi === undefined) {
    return (
      <Card className="gap-3">
        <AppText variant="label">Bədən kütlə indeksi (BMI)</AppText>
        <AppText>BMI-nizi görmək üçün anketdə boyunuzu və çəkinizi qeyd edin.</AppText>
        <Button title="Anketə keç" onPress={() => router.push('/questionnaire')} />
      </Card>
    );
  }

  const cat = bmiCategory(bmi);
  const bands = BMI_CATEGORIES.map((c, i) => {
    const next = BMI_CATEGORIES[i + 1];
    const from = Math.max(c.from, SCALE_FROM);
    const to = next ? Math.min(next.from, SCALE_TO) : SCALE_TO;
    return { key: c.key, width: Math.max(0, pos(to) - pos(from)) };
  });

  return (
    <Card className="gap-3">
      <AppText variant="label">Bədən kütlə indeksi (BMI)</AppText>
      <View className="flex-row items-end gap-3">
        <AppText style={{ fontSize: 56, lineHeight: 60, fontWeight: '800', color: COLOR[cat.key] }}>
          {bmi.toLocaleString('az-AZ', { maximumFractionDigits: 1 })}
        </AppText>
        <View className="flex-1 pb-2">
          <AppText style={{ color: COLOR[cat.key], fontWeight: '700', fontSize: 18 }}>{cat.label}</AppText>
          {heightCm && weightKg ? (
            <AppText variant="caption">
              {heightCm} sm · {weightKg} kq
            </AppText>
          ) : null}
        </View>
      </View>

      {/* Scale with the patient's position */}
      <View>
        <View style={{ position: 'relative', height: 22, justifyContent: 'center' }}>
          <View style={{ flexDirection: 'row', height: 12, borderRadius: 6, overflow: 'hidden' }}>
            {bands.map((b) => (
              <View key={b.key} style={{ width: `${b.width * 100}%`, backgroundColor: COLOR[b.key] }} />
            ))}
          </View>
          <View
            accessibilityLabel={`BMI ${bmi}`}
            style={{
              position: 'absolute',
              left: `${pos(bmi) * 100}%`,
              marginLeft: -11,
              width: 22,
              height: 22,
              borderRadius: 11,
              borderWidth: 4,
              borderColor: '#FFFFFF',
              backgroundColor: COLOR[cat.key],
            }}
          />
        </View>
        <View className="mt-1 flex-row justify-between">
          {[SCALE_FROM, 18.5, 25, 30, 35, SCALE_TO].map((n) => (
            <AppText key={n} variant="caption">
              {n}
            </AppText>
          ))}
        </View>
      </View>

      <AppText variant="caption">
        Normal aralıq: {BMI_NORMAL_RANGE.from}–{BMI_NORMAL_RANGE.to} · {BMI_SOURCE}. Həkiminiz BMI-nizi izləyir.
      </AppText>
      <Button title="Çəkini yenilə" variant="secondary" onPress={() => router.push('/questionnaire')} />
    </Card>
  );
}
