import { type ReactNode, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import type { MealPlanDay, MealPlanDetail, MealPlanDoctorDetail, MealSwapOptions } from '@clinic/api-client';
import { shoppingList } from '@clinic/domain';
import { AppText, Button, Card, Chip, ErrorBanner } from './ui';
import { api } from '../lib/api';
import { usePatientId } from '../lib/auth/AuthProvider';
import { errorMessage } from '../lib/errors';
import { Photo } from './RecipePhoto';
import { MEAL_PHOTO_IMAGES } from '../lib/meal-photos';
import { RECIPE_IMAGES } from '../lib/recipe-images';
import { addDayToCart } from '../lib/shopping-cart';
import { localName, tr } from '../i18n/translate';
import { amountLabel, mealLabel } from './FoodDiaryDay';

const n = (v: number | null, unit: 'kcal' | 'g' | 'mg') => (v === null ? tr('meals.unknownValue') : `${Math.round(v)} ${tr(`units.${unit}`)}`);

type Meal = MealPlanDay['meals'][number];

/** Doctor view: when the patient last swapped this meal (the plan shown already includes it). */
const swappedAt = (plan: MealPlanDetail | MealPlanDoctorDetail, day: number, mealIndex: number) =>
  ('swaps' in plan ? plan.swaps : undefined)?.filter((x) => x.day === day && x.mealIndex === mealIndex).at(-1)?.swappedAt ?? null;

/** Raw weight for the shopping list: grams below 1 kg, else kilograms with one decimal. */
export const weightLabel = (g: number) =>
  g >= 1000 ? tr('mealPlan.kilograms', { n: (Math.round(g / 100) / 10).toString() }) : tr('mealPlan.grams', { n: String(g) });

/**
 * Swap one meal for another doctor-reviewed dish (decision 2026-12-19): the server offers only
 * dishes that keep the plan valid and records the swap for the doctor.
 */
function SwapMeal({ plan, day, mealIndex, onChanged }: { plan: MealPlanDetail; day: number; mealIndex: number; onChanged: (p: MealPlanDetail) => void }) {
  const patientId = usePatientId();
  const [options, setOptions] = useState<MealSwapOptions['options'] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const run = async (key: string, action: () => Promise<void>) => {
    setBusy(key);
    setError(null);
    try {
      await action();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };
  if (options === null) {
    return (
      <View className="gap-2">
        <Button
          variant="secondary"
          title={tr('mealPlan.swap')}
          loading={busy === 'load'}
          onPress={() => void run('load', async () => setOptions((await api.mealPlans.swapOptions(patientId, plan.id, day, mealIndex)).options))}
        />
        {error && <ErrorBanner message={error} />}
      </View>
    );
  }
  return (
    <View className="gap-2">
      <AppText variant="label">{tr('mealPlan.swapTitle')}</AppText>
      {options.length === 0 && <AppText variant="caption">{tr('mealPlan.swapNone')}</AppText>}
      {options.map((o) => (
        <Button
          key={o.dishId}
          variant="secondary"
          title={o.name}
          loading={busy === o.dishId}
          onPress={() =>
            void run(o.dishId, async () => {
              onChanged(await api.mealPlans.swap(patientId, plan.id, { day, mealIndex, dishId: o.dishId }));
              setOptions(null);
            })
          }
        />
      ))}
      <Button variant="secondary" title={tr('mealPlan.swapCancel')} onPress={() => setOptions(null)} />
      {error && <ErrorBanner message={error} />}
    </View>
  );
}

/** Patient view of one meal: photo, dish name, ingredients and numbered cooking steps. */
function PatientMeal({ m, children }: { m: Meal; children?: ReactNode }) {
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
      {children}
    </Card>
  );
}

/** 7-day plan: day picker, meals with portions, the day's totals recalculated from the database.
 * `patient`: dishes as recipes with photos and a shopping cart; the doctor's compact view stays as it was. */
export function MealPlanView({ plan, patient = false, onChanged }: { plan: MealPlanDetail | MealPlanDoctorDetail; patient?: boolean; onChanged?: (p: MealPlanDetail) => void }) {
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
      {patient &&
        d?.meals.map((m, i) => (
          <PatientMeal key={`${m.mealType}-${i}-${m.dishId ?? ''}`} m={m}>
            {onChanged && m.dishId && <SwapMeal plan={plan} day={day} mealIndex={i} onChanged={onChanged} />}
          </PatientMeal>
        ))}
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
          {swappedAt(plan, day, i) && <AppText variant="caption">{tr('mealPlan.swapped', { date: swappedAt(plan, day, i)!.slice(0, 10) })}</AppText>}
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
