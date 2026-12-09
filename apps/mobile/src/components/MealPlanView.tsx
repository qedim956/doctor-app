import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { MealPlanDetail } from '@clinic/api-client';
import { AppText, Card, Chip } from './ui';
import { localName, tr } from '../i18n/translate';
import { amountLabel, mealLabel } from './FoodDiaryDay';

const n = (v: number | null, unit: 'kcal' | 'g' | 'mg') => (v === null ? tr('meals.unknownValue') : `${Math.round(v)} ${tr(`units.${unit}`)}`);

/** 7-day plan: day picker, meals with portions, the day's totals recalculated from the database. */
export function MealPlanView({ plan }: { plan: MealPlanDetail }) {
  const [day, setDay] = useState(1);
  const d = plan.days?.find((x) => x.day === day);
  const t = plan.totals?.find((x) => x.day === day)?.totals;
  if (!plan.days) return null;

  return (
    <View className="gap-3">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
        {plan.days.map((x) => (
          <Chip key={x.day} label={tr('diaryAdd.day', { n: x.day })} selected={x.day === day} onPress={() => setDay(x.day)} />
        ))}
      </ScrollView>
      {d?.meals.map((m, i) => (
        <Card key={`${m.mealType}-${i}`} className="gap-1">
          <AppText variant="label">{mealLabel(m.mealType)}</AppText>
          {m.items.map((it, j) => (
            <View key={`${it.ref}-${j}`} className="flex-row justify-between gap-3">
              <AppText className="flex-1">{localName(it.names)}</AppText>
              <AppText className="font-semibold">{amountLabel(it.amount, it.unit)}</AppText>
            </View>
          ))}
          {m.note ? <AppText variant="caption">{m.note}</AppText> : null}
        </Card>
      ))}
      {t && (
        <Card className="gap-1">
          <AppText variant="label">{tr('mealPlan.dayTotal')}</AppText>
          <AppText variant="caption">
            {tr('mealPlan.totals', {
              energy: n(t.energy_kcal, 'kcal'),
              protein: n(t.protein_g, 'g'),
              sodium: n(t.sodium_mg, 'mg'),
              potassium: n(t.potassium_mg, 'mg'),
              phosphorus: n(t.phosphorus_mg, 'mg'),
            })}
          </AppText>
          <AppText variant="caption">{tr('mealPlan.rawNote')}</AppText>
        </Card>
      )}
    </View>
  );
}

const PLAN_ERRORS = ['ai_not_configured', 'ai_unavailable', 'ai_refused', 'ai_truncated', 'ai_invalid_output', 'ai_timeout'] as const;
/** Localized generation error; null for an unknown code. */
export const planError = (code: string | null | undefined) =>
  code && (PLAN_ERRORS as readonly string[]).includes(code) ? tr(`mealPlan.${code as (typeof PLAN_ERRORS)[number]}`) : null;
