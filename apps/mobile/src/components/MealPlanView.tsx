import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import type { MealPlanDetail } from '@clinic/api-client';
import { AppText, Card, Chip } from './ui';

const MEAL: Record<string, string> = { breakfast: 'Səhər yeməyi', lunch: 'Nahar', dinner: 'Şam yeməyi', snack: 'Ara qəlyanaltı' };
const n = (v: number | null, unit: string) => (v === null ? 'bilinmir' : `${Math.round(v)} ${unit}`);
const amount = (a: number, unit: 'serving' | 'g') => (unit === 'g' ? `${Math.round(a)} q` : `${a} porsiya`);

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
          <Chip key={x.day} label={`${x.day}-ci gün`} selected={x.day === day} onPress={() => setDay(x.day)} />
        ))}
      </ScrollView>
      {d?.meals.map((m, i) => (
        <Card key={`${m.mealType}-${i}`} className="gap-1">
          <AppText variant="label">{MEAL[m.mealType] ?? m.mealType}</AppText>
          {m.items.map((it, j) => (
            <View key={`${it.ref}-${j}`} className="flex-row justify-between gap-3">
              <AppText className="flex-1">{it.names.az}</AppText>
              <AppText className="font-semibold">{amount(it.amount, it.unit)}</AppText>
            </View>
          ))}
          {m.note ? <AppText variant="caption">{m.note}</AppText> : null}
        </Card>
      ))}
      {t && (
        <Card className="gap-1">
          <AppText variant="label">Günün cəmi</AppText>
          <AppText variant="caption">
            Enerji {n(t.energy_kcal, 'kkal')} · zülal {n(t.protein_g, 'q')} · natrium {n(t.sodium_mg, 'mq')} · kalium {n(t.potassium_mg, 'mq')} · fosfor{' '}
            {n(t.phosphorus_mg, 'mq')}
          </AppText>
          <AppText variant="caption">Hesablama çiy tərkiblərə görədir; əlavə edilən duz daxil deyil.</AppText>
        </Card>
      )}
    </View>
  );
}

export const PLAN_ERROR: Record<string, string> = {
  ai_not_configured: 'AI xidməti hələ qoşulmayıb.',
  ai_unavailable: 'AI xidməti cavab vermədi. Bir az sonra yenidən cəhd edin.',
  ai_refused: 'AI menyu hazırlaya bilmədi.',
  ai_truncated: 'AI cavabı yarımçıq qaldı.',
  ai_invalid_output: 'AI düzgün menyu qaytarmadı.',
  ai_timeout: 'Menyu hazırlanması yarımçıq qaldı.',
};
