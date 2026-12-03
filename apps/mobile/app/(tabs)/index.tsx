import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ApiError, type FluidsToday, type FluidTarget, type FoodLogDay, type LabsSummary, type Patient, type QuestionnaireState } from '@clinic/api-client';
import { BmiCard } from '../../src/components/BmiCard';
import { type IconName, IconBubble, RingGauge } from '../../src/components/charts';
import { AppText, Badge, Button, Card, ErrorBanner, Screen } from '../../src/components/ui';
import { api } from '../../src/lib/api';
import { usePatientId } from '../../src/lib/auth/AuthProvider';
import { errorMessage } from '../../src/lib/errors';
import { LAB_LABELS } from '../../src/lib/labs';
import { INTAKE_KEY } from '../../src/lib/questionnaire';
import { useTheme } from '../../src/theme/useTheme';

const greeting = (h: number) => (h < 12 ? 'Sabahınız xeyir' : h < 18 ? 'Günortanız xeyir' : 'Axşamınız xeyir');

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
  const { colors } = useTheme();
  const patientId = usePatientId();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [summary, setSummary] = useState<LabsSummary | null>(null);
  const [intake, setIntake] = useState<QuestionnaireState | null>(null);
  const [fluids, setFluids] = useState<FluidsToday | null>(null);
  const [fluidTarget, setFluidTarget] = useState<FluidTarget | null>(null);
  const [diary, setDiary] = useState<FoodLogDay | null>(null);
  const [error, setError] = useState<string | null>(null);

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
  const today = new Date().toLocaleDateString('az-AZ', { weekday: 'long', day: 'numeric', month: 'long' });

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
          <AppText variant="caption">Sağlam qidalanma, sağlam böyrəklər.</AppText>
        </View>
        <View className="h-20 w-20 items-center justify-center rounded-full bg-surface">
          <MaterialCommunityIcons name="stethoscope" size={44} color={colors.primary} />
        </View>
      </Card>

      {error && <ErrorBanner message={error} />}
      {!summary && !error && <ActivityIndicator color={colors.primary} />}

      {/* Today */}
      {fluids && (
        <Card className="gap-3">
          <AppText variant="heading">Bu gün</AppText>
          <View className="flex-row justify-around">
            <Pressable accessibilityRole="button" onPress={() => router.navigate('/fluids')} className="items-center gap-1">
              <RingGauge value={fluids.totalMl} max={waterTarget ?? fluids.totalMl} tone="info" size={104}>
                <MaterialCommunityIcons name="water" size={22} color={colors.info} />
                <AppText className="font-bold">{fluids.totalMl}</AppText>
                <AppText variant="caption">{waterTarget ? `/ ${waterTarget} ml` : 'ml'}</AppText>
              </RingGauge>
              <AppText variant="caption">Maye</AppText>
            </Pressable>
            {energy && energy.max !== null && (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/diary')} className="items-center gap-1">
                <RingGauge value={energy.eaten ?? 0} max={energy.max} tone="accent" size={104}>
                  <MaterialCommunityIcons name="fire" size={22} color={colors.accent} />
                  <AppText className="font-bold">{energy.eaten === null ? '—' : Math.round(energy.eaten)}</AppText>
                  <AppText variant="caption">/ {Math.round(energy.max)} kkal</AppText>
                </RingGauge>
                <AppText variant="caption">Enerji</AppText>
              </Pressable>
            )}
            {protein && protein.max !== null && (
              <Pressable accessibilityRole="button" onPress={() => router.navigate('/diary')} className="items-center gap-1">
                <RingGauge value={protein.eaten ?? 0} max={protein.max} tone="success" size={104}>
                  <MaterialCommunityIcons name="food-drumstick" size={22} color={colors.success} />
                  <AppText className="font-bold">{protein.eaten === null ? '—' : Math.round(protein.eaten)}</AppText>
                  <AppText variant="caption">/ {Math.round(protein.max)} q</AppText>
                </RingGauge>
                <AppText variant="caption">Zülal</AppText>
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
                {intake.progress.answered} / {intake.progress.total} sual cavablandırılıb
              </AppText>
            </View>
          </View>
          {intake.progress.stops.map((s) => (
            <AppText key={s.key}>{s.message}</AppText>
          ))}
          <Button title={intake.progress.answered === 0 ? 'Başla' : 'Davam et'} onPress={() => router.push('/questionnaire')} />
        </Card>
      )}

      {intake && <BmiCard answers={intake.answers} known={intake.known} />}

      {/* Quick actions */}
      <View className="flex-row flex-wrap gap-3">
        <QuickAction icon="silverware-fork-knife" label="Menyum" tone="primary" onPress={() => router.navigate('/meals')} />
        <QuickAction icon="notebook-outline" label="Qida gündəliyi" tone="accent" onPress={() => router.navigate('/diary')} />
        <QuickAction icon="flask-outline" label="Analizlər" tone="info" onPress={() => router.push('/labs')} />
        <QuickAction icon="stethoscope" label="Həkimlərim" tone="success" onPress={() => router.push('/doctors')} />
      </View>

      {intake?.progress.profiles.includes('hemodialysis') && (
        <Card className="flex-row items-center gap-3">
          <IconBubble name="water-pump" tone="info" />
          <View className="flex-1">
            <AppText variant="heading">Dializ</AppText>
            <AppText variant="caption">Quru çəki, seanslar, 24 saatlıq sidik</AppText>
          </View>
          <Button title="Aç" variant="secondary" onPress={() => router.push('/dialysis')} />
        </Card>
      )}

      {summary && summary.latest.length > 0 && (
        <Card className="gap-3">
          <View className="flex-row items-center gap-3">
            <IconBubble name="heart-pulse" tone="danger" />
            <AppText variant="heading" className="flex-1">
              Son analizlər
            </AppText>
          </View>
          {summary.latest.slice(0, 5).map((r) => (
            <View key={r.id} className="flex-row items-center justify-between">
              <View className="flex-row items-center gap-2">
                <AppText>{LAB_LABELS[r.type]}</AppText>
                {r.freshness === 'stale' && <Badge label="Köhnə" />}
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
