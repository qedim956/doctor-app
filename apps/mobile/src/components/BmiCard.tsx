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
import { type GaugeZone, IconBubble, SemiGauge } from './charts';
import { AppText, Button, Card } from './ui';
import { useTheme } from '../theme/useTheme';
import { intlTag, tr, txt } from '../i18n/translate';

/** Category → palette tone (warm redesign). */
const TONE: Record<BmiCategoryKey, GaugeZone['tone']> = {
  underweight: 'info',
  normal: 'success',
  overweight: 'accent',
  obesity_1: 'primary',
  obesity_2: 'danger',
  obesity_3: 'danger',
};

/** Scale shown: 15–40 kg/m² (values outside are pinned to the ends). */
const SCALE_FROM = 15;
const SCALE_TO = 40;
const ZONES: GaugeZone[] = BMI_CATEGORIES.map((c, i) => ({
  from: Math.max(c.from, SCALE_FROM),
  to: Math.min(BMI_CATEGORIES[i + 1]?.from ?? SCALE_TO, SCALE_TO),
  tone: TONE[c.key],
  label: c.key,
})).filter((z) => z.to > z.from);

/**
 * BMI as the patient's main indicator (owner 2026-12-03): large number, WHO category and a
 * coloured scale with the patient's position. Information only, no diagnosis.
 */
export function BmiCard({ answers, known }: { answers: Answers; known: KnownValues }) {
  const { colors } = useTheme();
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
        <AppText variant="label">{tr('bmi.titleFull')}</AppText>
        <AppText>{tr('bmi.needData')}</AppText>
        <Button title={tr('bmi.toQuestionnaire')} onPress={() => router.push('/questionnaire')} />
      </Card>
    );
  }

  const cat = bmiCategory(bmi);
  const color = colors[TONE[cat.key]];

  return (
    <Card className="gap-3">
      <View className="flex-row items-center gap-3">
        <IconBubble name="human-male-height" tone="primary" />
        <AppText variant="heading" className="flex-1">
          {tr('bmi.title')}
        </AppText>
      </View>
      <View className="items-center">
        <SemiGauge value={bmi} min={SCALE_FROM} max={SCALE_TO} zones={ZONES} />
        <AppText accessibilityLabel={`BMI ${bmi}`} style={{ fontSize: 48, lineHeight: 52, fontWeight: '800', color, marginTop: -8 }}>
          {bmi.toLocaleString(intlTag(), { maximumFractionDigits: 1 })}
        </AppText>
        <AppText style={{ color, fontWeight: '700', fontSize: 18 }}>{tr(`bmi.cat_${cat.key}`)}</AppText>
        {heightCm && weightKg ? (
          <AppText variant="caption">
            {tr('bmi.heightWeight', { cm: heightCm, kg: weightKg })}
          </AppText>
        ) : null}
      </View>

      <AppText variant="caption">
        {tr('bmi.normal', { from: BMI_NORMAL_RANGE.from, to: BMI_NORMAL_RANGE.to, source: txt(BMI_SOURCE) })}
      </AppText>
      <Button title={tr('bmi.updateWeight')} variant="secondary" onPress={() => router.push('/questionnaire')} />
    </Card>
  );
}
