import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import type { FoodLogDay } from '@clinic/api-client';
import { DEFAULT_TIME_ZONE, localDateOf } from '@clinic/domain';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { type IconName, TargetBar } from './charts';
import { Disclaimer } from './RuleInfo';
import { AppText, Button, Card, ErrorBanner, NoticeBanner } from './ui';
import { type MessageKey, localName, tr } from '../i18n/translate';

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const;
/** Localized meal name; unknown meal types are shown as they are. */
export const mealLabel = (m: string) => ((MEALS as readonly string[]).includes(m) ? tr(`foodDiary.${m as (typeof MEALS)[number]}`) : m);
const NUTRIENT: Record<string, MessageKey> = {
  energy: 'nutrient.energy',
  protein: 'nutrient.protein',
  animal_protein: 'foodDiary.animalProtein',
  sodium: 'nutrient.sodium',
  potassium: 'nutrient.potassium',
  phosphorus: 'nutrient.phosphorus',
  calcium: 'nutrient.calcium',
};
const nutrientLabel = (n: string) => (NUTRIENT[n] ? tr(NUTRIENT[n]) : n);
const unitLabel = (u: string) => (u === 'mg' || u === 'g' || u === 'kcal' ? tr(`units.${u}`) : u);
const r = (v: number) => Math.round(v);
const ICON: Record<string, IconName> = {
  energy: 'fire',
  protein: 'food-drumstick',
  animal_protein: 'food-steak',
  sodium: 'shaker-outline',
  potassium: 'fruit-cherries',
  phosphorus: 'cheese',
  calcium: 'cup-water',
};

export const todayLocal = () => localDateOf(new Date(), DEFAULT_TIME_ZONE);
export const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
export const amountLabel = (a: number, unit: 'serving' | 'g') => (unit === 'g' ? tr('foodDiary.grams', { n: r(a) }) : tr('foodDiary.servings', { n: a }));

/**
 * One day of the food diary: progress against the targets and entries by meal.
 * `onAdd` shows the add button (patient); without `editable` the view is read-only (doctor).
 */
export function FoodDiaryDay({ patientId, editable, onAdd }: { patientId: string; editable: boolean; onAdd?: (date: string) => void }) {
  const [date, setDate] = useState(todayLocal());
  const [day, setDay] = useState<FoodLogDay | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setDay(await api.foodLogs.day(patientId, date));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [patientId, date]);

  useEffect(() => {
    void load();
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const undo = async (id: string) => {
    try {
      await api.foodLogs.void(patientId, id);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    }
  };

  const isToday = date === todayLocal();

  return (
    <View className="gap-3">
      <View className="flex-row items-center justify-between">
        <Pressable accessibilityRole="button" accessibilityLabel={tr('foodDiary.prevDay')} onPress={() => setDate(shiftDate(date, -1))} className="px-3 py-2">
          <AppText className="text-lg">‹</AppText>
        </Pressable>
        <AppText className="font-semibold">{isToday ? tr('foodDiary.today') : date}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={tr('foodDiary.nextDay')}
          disabled={isToday}
          onPress={() => setDate(shiftDate(date, 1))}
          className={`px-3 py-2 ${isToday ? 'opacity-30' : ''}`}
        >
          <AppText className="text-lg">›</AppText>
        </Pressable>
      </View>
      {error && <ErrorBanner message={error} />}

      {day && day.progress.length > 0 && (
        <Card className="gap-3">
          <AppText variant="heading">{tr('foodDiary.vsTarget')}</AppText>
          {day.progress.map((p) =>
            p.state === 'tracking' || (p.state === 'unknown' && p.min === null && p.max === null) ? (
              // K/P without a clinician's limit: amount only, no red/green.
              <View key={p.nutrient} className="gap-0.5">
                <View className="flex-row justify-between gap-3">
                  <AppText>{tr('foodDiary.tracking', { nutrient: nutrientLabel(p.nutrient) })}</AppText>
                  <AppText className="font-semibold">{p.eaten === null ? tr('foodDiary.unknown') : `${r(p.eaten)} ${unitLabel(p.unit)}`}</AppText>
                </View>
                {p.perProteinMgPerG !== null && <AppText variant="caption">{tr('foodDiary.pPerProtein', { value: p.perProteinMgPerG })}</AppText>}
                {p.alert === 'lab_high' && <AppText variant="caption">{tr('foodDiary.labHigh')}</AppText>}
              </View>
            ) : (
              <TargetBar key={p.nutrient} label={nutrientLabel(p.nutrient)} icon={ICON[p.nutrient] ?? 'food'} value={p.eaten} min={p.min} max={p.max} unit={unitLabel(p.unit)} />
            ),
          )}
          {day.progress.some((p) => p.state === 'above') && <AppText variant="caption">{tr('foodDiary.redOver')}</AppText>}
          <AppText variant="caption">{tr('foodDiary.saltNote')}</AppText>
          <Disclaimer />
        </Card>
      )}
      {day && day.targetsStatus !== 'ready' && <NoticeBanner message={tr('foodDiary.targetsPending')} />}

      {day?.entries.length === 0 && <AppText variant="caption">{tr('foodDiary.noEntries')}</AppText>}
      {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((meal) => {
        const items = day?.entries.filter((e) => e.mealType === meal) ?? [];
        if (items.length === 0) return null;
        return (
          <Card key={meal} className="gap-1">
            <AppText variant="label">{mealLabel(meal)}</AppText>
            {items.map((e) => (
              <View key={e.id} className="flex-row items-center justify-between gap-2">
                <AppText className="flex-1">{localName(e.names)}</AppText>
                <AppText>{amountLabel(e.amount, e.unit)}</AppText>
                {editable && (
                  <Pressable accessibilityRole="button" accessibilityLabel={tr('foodDiary.undo')} onPress={() => void undo(e.id)} className="px-2">
                    <AppText variant="caption">✕</AppText>
                  </Pressable>
                )}
              </View>
            ))}
          </Card>
        );
      })}

      {onAdd && <Button title={tr('foodDiary.add')} onPress={() => onAdd(date)} />}
    </View>
  );
}
