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

export const MEAL_LABEL: Record<string, string> = { breakfast: 'Səhər yeməyi', lunch: 'Nahar', dinner: 'Şam yeməyi', snack: 'Ara qəlyanaltı' };
const NUTRIENT: Record<string, string> = {
  energy: 'Enerji',
  protein: 'Zülal',
  animal_protein: 'Heyvan zülalı',
  sodium: 'Natrium',
  potassium: 'Kalium',
  phosphorus: 'Fosfor',
  calcium: 'Kalsium',
};
const UNIT: Record<string, string> = { mg: 'mq', g: 'q', kcal: 'kkal' };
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
export const amountLabel = (a: number, unit: 'serving' | 'g') => (unit === 'g' ? `${r(a)} q` : `${a} porsiya`);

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
        <Pressable accessibilityRole="button" accessibilityLabel="Əvvəlki gün" onPress={() => setDate(shiftDate(date, -1))} className="px-3 py-2">
          <AppText className="text-lg">‹</AppText>
        </Pressable>
        <AppText className="font-semibold">{isToday ? 'Bu gün' : date}</AppText>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="Növbəti gün"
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
          <AppText variant="heading">Hədəflə müqayisə</AppText>
          {day.progress.map((p) =>
            p.state === 'tracking' || (p.state === 'unknown' && p.min === null && p.max === null) ? (
              // K/P without a clinician's limit: amount only, no red/green.
              <View key={p.nutrient} className="gap-0.5">
                <View className="flex-row justify-between gap-3">
                  <AppText>{NUTRIENT[p.nutrient] ?? p.nutrient} · İzləmə</AppText>
                  <AppText className="font-semibold">{p.eaten === null ? 'məlum deyil' : `${r(p.eaten)} ${UNIT[p.unit] ?? p.unit}`}</AppText>
                </View>
                {p.perProteinMgPerG !== null && <AppText variant="caption">Fosfor/zülal nisbəti: {p.perProteinMgPerG} mq/q</AppText>}
                {p.alert === 'lab_high' && <AppText variant="caption">Son analiziniz normadan yüksəkdir; həkiminizlə danışın.</AppText>}
              </View>
            ) : (
              <TargetBar key={p.nutrient} label={NUTRIENT[p.nutrient] ?? p.nutrient} icon={ICON[p.nutrient] ?? 'food'} value={p.eaten} min={p.min} max={p.max} unit={UNIT[p.unit] ?? p.unit} />
            ),
          )}
          {day.progress.some((p) => p.state === 'above') && <AppText variant="caption">Qırmızı: gündəlik hədd keçilib.</AppText>}
          <AppText variant="caption">Əlavə edilən duz natriuma daxil deyil.</AppText>
          <Disclaimer />
        </Card>
      )}
      {day && day.targetsStatus !== 'ready' && <NoticeBanner message="Hədəflər hazır olanda müqayisə burada görünəcək." />}

      {day?.entries.length === 0 && <AppText variant="caption">Bu gün üçün qeyd yoxdur.</AppText>}
      {(['breakfast', 'lunch', 'dinner', 'snack'] as const).map((meal) => {
        const items = day?.entries.filter((e) => e.mealType === meal) ?? [];
        if (items.length === 0) return null;
        return (
          <Card key={meal} className="gap-1">
            <AppText variant="label">{MEAL_LABEL[meal]}</AppText>
            {items.map((e) => (
              <View key={e.id} className="flex-row items-center justify-between gap-2">
                <AppText className="flex-1">{e.names.az}</AppText>
                <AppText>{amountLabel(e.amount, e.unit)}</AppText>
                {editable && (
                  <Pressable accessibilityRole="button" accessibilityLabel="Geri al" onPress={() => void undo(e.id)} className="px-2">
                    <AppText variant="caption">✕</AppText>
                  </Pressable>
                )}
              </View>
            ))}
          </Card>
        );
      })}

      {onAdd && <Button title="Yediyimi əlavə et" onPress={() => onAdd(date)} />}
    </View>
  );
}
