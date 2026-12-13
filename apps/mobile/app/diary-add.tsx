import { useEffect, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import type { FoodCatalogHit, FoodLogRecent, MealPlanDetail } from '@clinic/api-client';
import type { CreateFoodLogInput, MealType } from '@clinic/domain';
import { amountLabel, mealLabel, todayLocal } from '../src/components/FoodDiaryDay';
import { AppText, Button, Card, Chip, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { api } from '../src/lib/api';
import { usePatientId } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { parseNumber } from '../src/lib/questionnaire';
import { localName } from '../src/i18n/translate';
import { useI18n } from '../src/i18n/I18nProvider';

const MEALS: MealType[] = ['breakfast', 'lunch', 'dinner', 'snack'];
const mealByHour = (h: number): MealType => (h < 11 ? 'breakfast' : h < 16 ? 'lunch' : h < 21 ? 'dinner' : 'snack');
type Mode = 'search' | 'recent' | 'plan';

/** Add to the food diary: search verified foods, eat again, or log a meal of the approved menu. */
export default function DiaryAddScreen() {
  const { t } = useI18n();
  const patientId = usePatientId();
  const { date } = useLocalSearchParams<{ date?: string }>();
  const day = date ?? todayLocal();
  // A past day is logged at 12:00 Baku time (08:00 UTC); today at the current time.
  const eatenAt = day === todayLocal() ? undefined : `${day}T08:00:00.000Z`;

  const [meal, setMeal] = useState<MealType>(mealByHour(new Date().getHours()));
  const [mode, setMode] = useState<Mode>('search');
  const [text, setText] = useState('');
  const [hits, setHits] = useState<FoodCatalogHit[]>([]);
  const [picked, setPicked] = useState<FoodCatalogHit | null>(null);
  const [amount, setAmount] = useState('');
  const [recent, setRecent] = useState<FoodLogRecent[]>([]);
  const [plan, setPlan] = useState<MealPlanDetail | null>(null);
  const [planDay, setPlanDay] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    void Promise.all([api.foodLogs.recent(patientId), api.mealPlans.current(patientId)])
      .then(([r, c]) => {
        setRecent(r);
        setPlan(c.plan);
      })
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [patientId]);

  useEffect(() => {
    if (text.trim().length < 2) return setHits([]);
    const t = setTimeout(() => {
      api.foodLogs
        .search(patientId, text)
        .then(setHits)
        .catch((e: unknown) => setError(errorMessage(e)));
    }, 300);
    return () => clearTimeout(t);
  }, [text, patientId]);

  const save = async (items: CreateFoodLogInput[]) => {
    setBusy(true);
    setError(null);
    try {
      for (const i of items) await api.foodLogs.add(patientId, i);
      router.back();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const addPicked = () => {
    if (!picked) return;
    const n = parseNumber(amount);
    if (n === null || n <= 0) return setError(t('diaryAdd.amountMissing'));
    void save([{ ref: picked.ref, amount: n, unit: picked.kind === 'recipe' ? 'serving' : 'g', mealType: meal, eatenAt }]);
  };

  const pick = (h: FoodCatalogHit) => {
    setPicked(h);
    setAmount(h.kind === 'recipe' ? '1' : '100');
  };

  return (
    <Screen>
      <Stack.Screen options={{ title: t('screens.diaryAdd') }} />
      <AppText variant="label">{t('diaryAdd.whichFood')}</AppText>
      <View className="flex-row flex-wrap gap-2">
        {MEALS.map((m) => (
          <Chip key={m} label={mealLabel(m)} selected={meal === m} onPress={() => setMeal(m)} />
        ))}
      </View>
      <View className="flex-row flex-wrap gap-2">
        <Chip label={t('diaryAdd.search')} selected={mode === 'search'} onPress={() => setMode('search')} />
        <Chip label={t('diaryAdd.recent')} selected={mode === 'recent'} onPress={() => setMode('recent')} />
        {plan && <Chip label={t('diaryAdd.fromMenu')} selected={mode === 'plan'} onPress={() => setMode('plan')} />}
      </View>
      {error && <ErrorBanner message={error} />}

      {mode === 'search' && (
        <View className="gap-2">
          <TextField label={t('diaryAdd.foodName')} value={text} onChangeText={setText} autoFocus />
          {picked ? (
            <Card className="gap-2">
              <AppText className="font-semibold">{localName(picked.names)}</AppText>
              <TextField
                label={t(picked.kind === 'recipe' ? 'diaryAdd.howManyServings' : 'diaryAdd.howManyGrams')}
                value={amount}
                onChangeText={setAmount}
                keyboardType="decimal-pad"
              />
              <Button title={t('diaryAdd.add')} loading={busy} onPress={addPicked} />
              <Button title={t('diaryAdd.pickOther')} variant="secondary" onPress={() => setPicked(null)} />
            </Card>
          ) : (
            hits.map((h) => (
              <Pressable key={h.ref} accessibilityRole="button" onPress={() => pick(h)} className="active:opacity-80">
                <Card className="gap-0.5">
                  <AppText>{localName(h.names)}</AppText>
                  <AppText variant="caption">
                    {t(h.kind === 'recipe' ? 'diaryAdd.recipeServing' : 'diaryAdd.per100g')}: {h.values.energy_kcal === null ? '—' : Math.round(h.values.energy_kcal)} {t('units.kcal')}
                  </AppText>
                </Card>
              </Pressable>
            ))
          )}
          {!picked && text.trim().length >= 2 && hits.length === 0 && <AppText variant="caption">{t('diaryAdd.notFound')}</AppText>}
        </View>
      )}

      {mode === 'recent' &&
        (recent.length === 0 ? (
          <AppText variant="caption">{t('diaryAdd.noEntries')}</AppText>
        ) : (
          recent.map((r) => (
            <Pressable
              key={`${r.ref}-${r.amount}-${r.unit}`}
              accessibilityRole="button"
              disabled={busy}
              onPress={() => void save([{ ref: r.ref, amount: r.amount, unit: r.unit, mealType: meal, eatenAt }])}
              className="active:opacity-80"
            >
              <Card className="flex-row justify-between">
                <AppText className="flex-1">{localName(r.names)}</AppText>
                <AppText>{amountLabel(r.amount, r.unit)}</AppText>
              </Card>
            </Pressable>
          ))
        ))}

      {mode === 'plan' && plan?.days && (
        <View className="gap-2">
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerClassName="gap-2">
            {plan.days.map((d) => (
              <Chip key={d.day} label={t('diaryAdd.day', { n: d.day })} selected={planDay === d.day} onPress={() => setPlanDay(d.day)} />
            ))}
          </ScrollView>
          {plan.days
            .find((d) => d.day === planDay)
            ?.meals.map((m, i) => (
              <Card key={`${m.mealType}-${i}`} className="gap-1">
                <AppText variant="label">{mealLabel(m.mealType)}</AppText>
                {m.items.map((it, j) => (
                  <AppText key={`${it.ref}-${j}`} variant="caption">
                    {localName(it.names)} — {amountLabel(it.amount, it.unit)}
                  </AppText>
                ))}
                <Button
                  title={t('diaryAdd.iAteThis')}
                  variant="secondary"
                  loading={busy}
                  onPress={() =>
                    void save(m.items.map((it) => ({ ref: it.ref, amount: it.amount, unit: it.unit, mealType: m.mealType, eatenAt, source: 'plan' as const, planId: plan.id })))
                  }
                />
              </Card>
            ))}
        </View>
      )}
    </Screen>
  );
}
