import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, Switch, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { createFluidIntakeSchema } from '@clinic/domain';
import { fluidAllMl, type FluidTarget, type FluidsToday } from '@clinic/api-client';
import { FluidTargetCard } from '../../src/components/FluidTargetCard';
import { WeightCard } from '../../src/components/WeightCard';
import { BloodPressureCard, GlucoseCard, UrinePhCard } from '../../src/components/VitalsCards';
import { INTAKE_KEY } from '../../src/lib/questionnaire';
import { WeekBars } from '../../src/components/charts';
import {
  type ReminderState,
  remindersEnabled,
  setRemindersEnabled,
  syncFluidReminders,
} from '../../src/lib/fluid-reminders';
import { api } from '../../src/lib/api';
import { usePatientId } from '../../src/lib/auth/AuthProvider';
import { errorMessage } from '../../src/lib/errors';
import {
  AppText,
  Button,
  Card,
  Chip,
  ErrorBanner,
  Screen,
  TextField,
} from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';
import { useI18n } from '../../src/i18n/I18nProvider';
import { txt } from '../../src/i18n/translate';

// Common cup/bottle sizes for one-tap entry. Convenience only, not a clinical value.
const QUICK_AMOUNTS_ML = [150, 200, 250, 330, 500];

function timeOf(iso: string) {
  const d = new Date(iso);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export default function FluidsScreen() {
  const { t } = useI18n();
  const patientId = usePatientId();
  // Urine pH log only for kidney stones (owner decision 2026-12-20).
  const [stones, setStones] = useState(false);
  useEffect(() => {
    void api.questionnaires
      .get(patientId, INTAKE_KEY)
      .then((q) => setStones(q.progress.profiles.includes('stones')))
      .catch(() => setStones(false));
  }, [patientId]);
  const { colors } = useTheme();
  const [today, setToday] = useState<FluidsToday | null>(null);
  const [target, setTarget] = useState<FluidTarget | null>(null);
  const [week, setWeek] = useState<Array<{ date: string; totalMl: number; allMl?: number }> | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState<number | 'custom' | null>(null);
  const [customAmount, setCustomAmount] = useState('');
  const [reminders, setReminders] = useState<ReminderState | null>(null);
  const [remindersOn, setRemindersOn] = useState(true);

  useEffect(() => {
    void remindersEnabled().then(setRemindersOn);
  }, []);

  /** Loads today and the target, then re-plans the reminders. Returns both for checks. */
  const load = useCallback(async () => {
    try {
      const [t, goal, w] = await Promise.all([api.fluids.today(patientId), api.nutrition.fluidTarget(patientId), api.fluids.week(patientId)]);
      setWeek(w);
      setToday(t);
      setTarget(goal);
      setLoadError(null);
      setReminders(await syncFluidReminders(goal, fluidAllMl(t)).catch(() => null));
      return { today: t, target: goal };
    } catch (e) {
      setLoadError(errorMessage(e));
      return null;
    }
  }, [patientId]);

  const toggleReminders = async (on: boolean) => {
    setRemindersOn(on);
    await setRemindersEnabled(on);
    await load();
  };

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  // "I just drank": no consumedAt, the server uses its own clock.
  async function add(amountMl: number, source: number | 'custom') {
    setSubmitError(null);
    const parsed = createFluidIntakeSchema.safeParse({ amountMl });
    if (!parsed.success) {
      setSubmitError(parsed.error.issues.map((i) => txt(i.message)).join('\n'));
      return;
    }

    setSubmitting(source);
    try {
      const before = today?.totalMl ?? 0;
      await api.fluids.add(patientId, parsed.data);
      if (source === 'custom') setCustomAmount('');
      const after = await load();
      const goal = after?.target.intakeTarget ?? null;
      if (goal && after) {
        const total = after.today.totalMl;
        if (goal.kind === 'maximum' && total > goal.ml) {
          Alert.alert(t('fluids.stopTitle'), t('fluids.stopBody', { ml: goal.ml }));
        } else if (goal.kind === 'minimum' && total >= goal.ml && before < goal.ml) {
          Alert.alert(t('fluids.wellDoneTitle'), t('fluids.wellDoneBody'));
        }
      }
    } catch (e) {
      setSubmitError(errorMessage(e));
    } finally {
      setSubmitting(null);
    }
  }

  /** Undo (CLAUDE.md §4: insert-only): asks first, then records a void; the entry stays in the history. */
  function confirmVoid(intakeId: string, amountMl: number) {
    Alert.alert(t('fluids.undoTitle'), t('fluids.undoBody', { ml: amountMl }), [
      { text: t('common.no'), style: 'cancel' },
      {
        text: t('fluids.undo'),
        style: 'destructive',
        onPress: () => {
          void (async () => {
            setSubmitError(null);
            try {
              await api.fluids.void(patientId, intakeId);
              await load();
            } catch (e) {
              setSubmitError(errorMessage(e));
            }
          })();
        },
      },
    ]);
  }

  // Form model (text) → API model (integer ml)
  function addCustom() {
    const text = customAmount.trim().replace(',', '.');
    const amountMl = text === '' ? Number.NaN : Number(text);
    if (Number.isNaN(amountMl)) {
      setSubmitError(t('fluids.amountError'));
      return;
    }
    void add(amountMl, 'custom');
  }

  const busy = submitting !== null;

  return (
    <Screen>
      {loadError && <ErrorBanner message={loadError} />}
      {today && target && <FluidTargetCard target={target} totalMl={fluidAllMl(today)} />}
      {week && (
        <Card className="gap-3">
          <AppText variant="heading">{t('fluids.last7')}</AppText>
          <WeekBars days={week.map((d) => ({ date: d.date, value: fluidAllMl(d) }))} target={target?.intakeTarget?.ml ?? null} unit="ml" />
        </Card>
      )}
      {reminders !== null && reminders !== 'not_applicable' && (
        <Card className="flex-row items-center justify-between gap-3">
          <View className="flex-1">
            <AppText className="font-semibold">{t('fluids.waterReminders')}</AppText>
            <AppText variant="caption">
              {reminders === 'permission_denied'
                ? t('diary.permissionDenied')
                : t('fluids.waterRemindersHint')}
            </AppText>
          </View>
          <Switch value={remindersOn} onValueChange={(on) => void toggleReminders(on)} />
        </Card>
      )}

      <Card tone="primary">
        <AppText variant="label">{t('fluids.drankToday')}</AppText>
        {today ? (
          <AppText variant="value">
            {today.totalMl} <AppText variant="caption">ml</AppText>
          </AppText>
        ) : (
          !loadError && <ActivityIndicator color={colors.primary} className="self-start py-2" />
        )}
        {today && (
          <AppText variant="caption">
            {today.entries.length === 0 ? t('fluids.noEntries') : t('fluids.entries', { n: today.entries.length })}
          </AppText>
        )}
        {today?.foodWater && (
          <View className="mt-2 gap-0.5">
            <AppText variant="caption">{t('fluids.foodWater', { ml: today.foodWater.ml })}</AppText>
            {today.foodWater.unknownEntries > 0 && <AppText variant="caption">{t('fluids.foodWaterUnknown', { n: today.foodWater.unknownEntries })}</AppText>}
            <AppText className="font-semibold">{t('fluids.allToday', { ml: fluidAllMl(today) })}</AppText>
          </View>
        )}
      </Card>

      <Card className="gap-4">
        <AppText variant="heading">{t('fluids.iDrank')}</AppText>

        <View className="gap-1.5">
          <AppText variant="label">{t('fluids.quickAdd')}</AppText>
          <View className="flex-row flex-wrap gap-2">
            {QUICK_AMOUNTS_ML.map((ml) => (
              <Chip
                key={ml}
                label={submitting === ml ? '...' : `${ml} ml`}
                selected={false}
                onPress={() => {
                  if (!busy) void add(ml, ml);
                }}
              />
            ))}
          </View>
        </View>

        <TextField
          label={t('fluids.otherAmount')}
          value={customAmount}
          onChangeText={setCustomAmount}
          keyboardType="number-pad"
          placeholder={t('fluids.amountPlaceholder')}
          returnKeyType="done"
          onSubmitEditing={addCustom}
        />

        {submitError && <ErrorBanner message={submitError} />}

        <Button
          title={t('fluids.add')}
          loading={submitting === 'custom'}
          disabled={busy}
          onPress={addCustom}
        />
      </Card>

      {today && today.entries.length > 0 && (
        <>
          <AppText variant="heading" className="mt-2">
            {t('fluids.todayEntries')}
          </AppText>
          <Card className="gap-3">
            {today.entries.map((e) => (
              <View key={e.id} className="flex-row items-center justify-between gap-3">
                <AppText variant="caption">{timeOf(e.consumedAt)}</AppText>
                <AppText className="flex-1 text-right font-semibold">{e.amountMl} ml</AppText>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`${e.amountMl} ml qeydi geri al`}
                  onPress={() => confirmVoid(e.id, e.amountMl)}
                  hitSlop={8}
                  className="rounded-full px-2 py-1 active:opacity-60"
                >
                  <AppText className="text-sm font-semibold text-primary">{t('fluids.undo')}</AppText>
                </Pressable>
              </View>
            ))}
          </Card>
        </>
      )}

      <WeightCard patientId={patientId} editable />
      <BloodPressureCard patientId={patientId} editable />
      <GlucoseCard patientId={patientId} editable />
      {stones && <UrinePhCard patientId={patientId} editable />}
    </Screen>
  );
}
