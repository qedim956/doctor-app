import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ApiError, fluidAllMl, type FluidsToday, type FluidTarget, type FoodLogDay, type LabsSummary, type Patient, type QuestionnaireState } from '@clinic/api-client';
import { AssistantEntry } from '../../src/components/AssistantEntry';
import { BmiCard } from '../../src/components/BmiCard';
import { TransplantLabsCard, useMonitoring } from '../../src/components/MonitoringCards';
import { type IconName, IconBubble, RingGauge } from '../../src/components/charts';
import { AppText, Badge, Button, Card, ErrorBanner, Screen } from '../../src/components/ui';
import { api } from '../../src/lib/api';
import { usePatientId } from '../../src/lib/auth/AuthProvider';
import { errorMessage } from '../../src/lib/errors';
import { labLabel } from '../../src/lib/labs';
import { INTAKE_KEY } from '../../src/lib/questionnaire';
import { useTheme } from '../../src/theme/useTheme';
import { intlTag, tr } from '../../src/i18n/translate';
import { useI18n } from '../../src/i18n/I18nProvider';

const greeting = (h: number) => tr(h < 12 ? 'home.morning' : h < 18 ? 'home.afternoon' : 'home.evening');

function QuickAction({ icon, label, tone, onPress }: { icon: IconName; label: string; tone: 'primary' | 'accent' | 'success' | 'info'; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-1 active:opacity-80" style={{ minWidth: '45%' }}>
      <Card className="items-center gap-2 py-4">
        <IconBubble name={icon} tone={tone} size={52} />
        <AppText className="text-center font-semibold">{label}</AppText>
      </Card>
    </Pressable>
  );
}

export default function HomeScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const patientId = usePatientId();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [summary, setSummary] = useState<LabsSummary | null>(null);
  const [intake, setIntake] = useState<QuestionnaireState | null>(null);
  const [fluids, setFluids] = useState<FluidsToday | null>(null);
  const [fluidTarget, setFluidTarget] = useState<FluidTarget | null>(null);
  const [diary, setDiary] = useState<FoodLogDay | null>(null);
  const [error, setError] = useState<string | null>(null);
  const monitoring = useMonitoring(patientId);

  const load = useCallback(async () => {
    try {
      const [me, sum, f, ft, d] = await Promise.all([
        api.patients.get(patientId),
        api.labs.summary(patientId),
        api.fluids.today(patientId),
        api.nutrition.fluidTarget(patientId).catch(() => null),
        api.foodLogs.day(patientId).catch(() => null),
      ]);
      setPatient(me);
      setSummary(sum);
      setFluids(f);
      setFluidTarget(ft);
      setDiary(d);
      // No servable questionnaire (404) → no card; other errors are shown.
      setIntake(
        await api.questionnaires.get(patientId, INTAKE_KEY).catch((e: unknown) => {
          if (e instanceof ApiError && e.status === 404) return null;
          throw e;
        }),
      );
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [patientId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const firstName = patient?.fullName.split(' ')[0];
  const waterTarget = fluidTarget?.intakeTarget?.ml ?? null;
  const energy = diary?.progress.find((p) => p.nutrient === 'energy');
  const protein = diary?.progress.find((p) => p.nutrient === 'protein');
  const today = new Date().toLocaleDateString(intlTag(), { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <Screen>
      {/* Hero */}
      <Card tone="primary" className="flex-row items-center gap-4 py-6">
        <View className="flex-1 gap-1">
          <AppText variant="caption">{today}</AppText>
          <AppText variant="title">
            {greeting(new Date().getHours())}
            {firstName ? `, ${firstName}` : ''}
          </AppText>
          <AppText variant="caption">{t('home.tagline')}</AppText>
        </View>
        <View className="h-20 w-20 items-center justify-center rounded-full bg-surface">
          <MaterialCommunityIcons name="stethoscope" size={44} color={colors.primary} />
        </View>
      </Card>

      {error && <ErrorBanner message={error} />}
      {!summary && !error && <ActivityIndicator color={colors.primary} />}

      <AssistantEntry />

      {/* Kidney transplant: labs due */}
      {monitoring.data && <TransplantLabsCard data={monitoring.data} viewer="patient" />}

      {/* Today */}
      {fluids && (
        <Card className="gap-3">
          <AppText variant="heading">{t('home.today')}</AppText>
          <View className="flex-row justify-around">
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/fluids')} className="items-center gap-1">
              <RingGauge value={fluidAllMl(fluids)} max={waterTarget ?? fluidAllMl(fluids)} tone="info" size={104}>
                <MaterialCommunityIcons name="water" size={22} color={colors.info} />
                <AppText className="font-bold">{fluidAllMl(fluids)}</AppText>
                <AppText variant="caption">{waterTarget ? `/ ${waterTarget} ml` : 'ml'}</AppText>
              </RingGauge>
              <AppText variant="caption">{t('home.fluid')}</AppText>
            </Pressable>
            {energy && energy.max !== null && (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/diary')} className="items-center gap-1">
                <RingGauge value={energy.eaten ?? 0} max={energy.max} tone="accent" size={104}>
                  <MaterialCommunityIcons name="fire" size={22} color={colors.accent} />
                  <AppText className="font-bold">{energy.eaten === null ? '—' : Math.round(energy.eaten)}</AppText>
                  <AppText variant="caption">/ {Math.round(energy.max)} kkal</AppText>
                </RingGauge>
                <AppText variant="caption">{t('home.energy')}</AppText>
              </Pressable>
            )}
            {protein && protein.max !== null && (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/diary')} className="items-center gap-1">
                <RingGauge value={protein.eaten ?? 0} max={protein.max} tone="success" size={104}>
                  <MaterialCommunityIcons name="food-drumstick" size={22} color={colors.success} />
                  <AppText className="font-bold">{protein.eaten === null ? '—' : Math.round(protein.eaten)}</AppText>
                  <AppText variant="caption">/ {Math.round(protein.max)} q</AppText>
                </RingGauge>
                <AppText variant="caption">{t('home.protein')}</AppText>
              </Pressable>
            )}
          </View>
        </Card>
      )}

      {intake && !intake.progress.complete && (
        <Card tone="accent" className="gap-3">
          <View className="flex-row items-center gap-3">
            <IconBubble name="clipboard-text-outline" tone="accent" />
            <View className="flex-1">
              <AppText variant="heading">{intake.version.title}</AppText>
              <AppText variant="caption">
                {t('home.answered', { answered: intake.progress.answered, total: intake.progress.total })}
              </AppText>
            </View>
          </View>
          {intake.progress.stops.map((s) => (
            <AppText key={s.key}>{s.message}</AppText>
          ))}
          <Button title={t(intake.progress.answered === 0 ? 'home.start' : 'home.continue')} onPress={() => router.push('/questionnaire')} />
        </Card>
      )}

      {intake && <BmiCard answers={intake.answers} known={intake.known} />}

      {/* Quick actions */}
      <View className="flex-row flex-wrap gap-3">
        <QuickAction icon="silverware-fork-knife" label={t('home.myMenu')} tone="primary" onPress={() => router.navigate('/meals')} />
        <QuickAction icon="notebook-outline" label={t('home.foodDiary')} tone="accent" onPress={() => router.navigate('/diary')} />
        <QuickAction icon="flask-outline" label={t('home.labs')} tone="info" onPress={() => router.push('/labs')} />
        <QuickAction icon="stethoscope" label={t('home.myDoctors')} tone="success" onPress={() => router.push('/doctors')} />
      </View>

      {intake?.progress.profiles.includes('hemodialysis') && (
        <Card className="flex-row items-center gap-3">
          <IconBubble name="water-pump" tone="info" />
          <View className="flex-1">
            <AppText variant="heading">{t('home.dialysis')}</AppText>
            <AppText variant="caption">{t('home.dialysisSub')}</AppText>
          </View>
          <Button title={t('home.open')} variant="secondary" onPress={() => router.push('/dialysis')} />
        </Card>
      )}

      {summary?.egfr && (
        <Card className="gap-2">
          <View className="flex-row items-center gap-3">
            <IconBubble name="water" tone="primary" />
            <AppText variant="heading" className="flex-1">
              {t('home.egfr')}
            </AppText>
            {summary.egfr.inputFreshness !== 'fresh' && <Badge label={t('common.stale')} />}
          </View>
          <AppText className="font-semibold">{t('home.egfrValue', { value: summary.egfr.value })}</AppText>
          {summary.egfr.stage && <AppText>{t('home.egfrStage', { stage: summary.egfr.stage.toUpperCase().replace('A', 'a').replace('B', 'b') })}</AppText>}
          {summary.egfr.inputFreshness !== 'fresh' && <AppText variant="caption">{t('home.egfrStale')}</AppText>}
          <AppText variant="caption">{t('home.egfrNote')}</AppText>
        </Card>
      )}

      {summary && summary.latest.length > 0 && (
        <Card className="gap-3">
          <View className="flex-row items-center gap-3">
            <IconBubble name="heart-pulse" tone="danger" />
            <AppText variant="heading" className="flex-1">
              {t('home.recentLabs')}
            </AppText>
          </View>
          {summary.latest.slice(0, 5).map((r) => (
            <View key={r.id} className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <AppText>{labLabel(r.type)}</AppText>
                {r.freshness === 'stale' && <Badge label={t('common.stale')} />}
              </View>
              <AppText className="font-semibold">
                {r.value} <AppText variant="caption">{r.unit}</AppText>
              </AppText>
            </View>
          ))}
        </Card>
      )}
    </Screen>
  );
}
