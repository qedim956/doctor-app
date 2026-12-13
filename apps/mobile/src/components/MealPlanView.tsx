import { useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import type { MealPlanDay, MealPlanDetail } from '@clinic/api-client';
import { shoppingList } from '@clinic/domain';
import { AppText, Button, Card, Chip } from './ui';
import { Photo } from './RecipePhoto';
import { MEAL_PHOTO_IMAGES } from '../lib/meal-photos';
import { RECIPE_IMAGES } from '../lib/recipe-images';
import { addDayToCart } from '../lib/shopping-cart';
import { localName, tr } from '../i18n/translate';
import { amountLabel, mealLabel } from './FoodDiaryDay';

const n = (v: number | null, unit: 'kcal' | 'g' | 'mg') => (v === null ? tr('meals.unknownValue') : `${Math.round(v)} ${tr(`units.${unit}`)}`);

type Meal = MealPlanDay['meals'][number];

/** Raw weight for the shopping list: grams below 1 kg, else kilograms with one decimal. */
export const weightLabel = (g: number) =>
  g >= 1000 ? tr('mealPlan.kilograms', { n: (Math.round(g / 100) / 10).toString() }) : tr('mealPlan.grams', { n: String(g) });

/** Patient view of one meal: photo, dish name, ingredients and numbered cooking steps. */
function PatientMeal({ m }: { m: Meal }) {
  const recipe = m.items.length === 1 && m.items[0]?.ref.startsWith('recipe:') ? RECIPE_IMAGES[m.items[0].ref.slice(7)] : undefined;
  const img = recipe ?? (m.photo ? MEAL_PHOTO_IMAGES[m.photo] : undefined);
  const steps = m.steps ?? [];
  return (
    <Card className="gap-2">
      {img && <Photo img={img} height={170} />}
      <AppText variant="caption">{mealLabel(m.mealType)}</AppText>
      <AppText variant="heading">{m.dish ?? m.items.map((it) => localName(it.names)).join(', ')}</AppText>
      <AppText variant="label">{tr('mealPlan.ingredients')}</AppText>
      {m.items.map((it, j) => (
        <View key={`${it.ref}-${j}`} className="flex-row justify-between gap-3">
          <AppText className="flex-1">• {localName(it.names)}</AppText>
          <AppText className="font-semibold">{amountLabel(it.amount, it.unit)}</AppText>
        </View>
      ))}
      {(steps.length > 0 || m.note) && <AppText variant="label">{tr('mealPlan.howToCook')}</AppText>}
      {steps.map((st, k) => (
        <View key={k} className="flex-row gap-2">
          <AppText className="font-semibold">{k + 1}.</AppText>
          <AppText className="flex-1">{st}</AppText>
        </View>
      ))}
      {m.note ? <AppText>{m.note}</AppText> : null}
    </Card>
  );
}

/** 7-day plan: day picker, meals with portions, the day's totals recalculated from the database.
 * `patient`: dishes as recipes with photos and a shopping cart; the doctor's compact view stays as it was. */
export function MealPlanView({ plan, patient = false }: { plan: MealPlanDetail; patient?: boolean }) {
  const [day, setDay] = useState(1);
  const [added, setAdded] = useState<number[]>([]);
  const d = plan.days?.find((x) => x.day === day);
  const t = plan.totals?.find((x) => x.day === day)?.totals;
  const fluid = d?.meals.reduce((s, m) => s + (m.fluidMl ?? 0), 0) ?? 0;
  if (!plan.days) return null;

  return (
    <View className="gap-3">
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
        {plan.days.map((x) => (
          <Chip key={x.day} label={tr('diaryAdd.day', { n: x.day })} selected={x.day === day} onPress={() => setDay(x.day)} />
        ))}
      </ScrollView>
      {patient && d && d.meals.some((m) => m.items.some((it) => it.buy)) && (
        <View className="gap-2">
          <Button
            title={added.includes(day) ? tr('mealPlan.addedToCart') : tr('mealPlan.addToCart')}
            disabled={added.includes(day)}
            onPress={() =>
              void addDayToCart(`${plan.id}:${day}`, shoppingList(d.meals.flatMap((m) => m.items))).then(() => setAdded((a) => [...a, day]))
            }
          />
          <Button title={tr('mealPlan.openCart')} variant="secondary" onPress={() => router.push('/shopping')} />
        </View>
      )}
      {patient && d?.meals.map((m, i) => <PatientMeal key={`${m.mealType}-${i}`} m={m} />)}
      {!patient && d?.meals.map((m, i) => (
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
          {fluid > 0 && <AppText variant="caption">{tr('mealPlan.dayFluid', { ml: String(fluid) })}</AppText>}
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
