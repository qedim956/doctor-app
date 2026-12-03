import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ApiError, type CareTeamEntry, type LabsSummary, type Patient, type QuestionnaireState } from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { useAuth, usePatientId } from '../../src/lib/auth/AuthProvider';
import { errorMessage } from '../../src/lib/errors';
import { LAB_LABELS } from '../../src/lib/labs';
import { INTAKE_KEY } from '../../src/lib/questionnaire';
import { BmiCard } from '../../src/components/BmiCard';
import { AppText, Badge, Button, Card, ErrorBanner, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';

export default function HomeScreen() {
  const { colors } = useTheme();
  const { signOut } = useAuth();
  const patientId = usePatientId();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [summary, setSummary] = useState<LabsSummary | null>(null);
  const [intake, setIntake] = useState<QuestionnaireState | null>(null);
  const [careTeam, setCareTeam] = useState<CareTeamEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [me, sum] = await Promise.all([api.patients.get(patientId), api.labs.summary(patientId)]);
      setPatient(me);
      setSummary(sum);
      setCareTeam(await api.careTeam.list(patientId));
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

  // Refresh every time the tab gets focus (e.g. after adding a lab).
  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const firstName = patient?.fullName.split(' ')[0];

  return (
    <Screen>
      <View className="gap-1">
        <AppText variant="title">{firstName ? `Salam, ${firstName}` : 'Salam'}</AppText>
        <AppText variant="caption">Bugünkü vəziyyətin</AppText>
      </View>

      {error && <ErrorBanner message={error} />}
      {!summary && !error && <ActivityIndicator color={colors.primary} />}

      {intake && (
        <BmiCard answers={intake.answers} known={intake.known} />
      )}

      {intake && (
        <Card tone="primary" className="gap-3">
          <AppText variant="heading">{intake.version.title}</AppText>
          <AppText variant="caption">
            {intake.progress.complete
              ? 'Tamamlanıb. Cavabları dəyişə bilərsiniz.'
              : `${intake.progress.answered} / ${intake.progress.total} sual cavablandırılıb`}
          </AppText>
          {intake.progress.stops.map((s) => (
            <AppText key={s.key}>{s.message}</AppText>
          ))}
          <Button
            title={intake.progress.answered === 0 ? 'Başla' : intake.progress.complete ? 'Bax' : 'Davam et'}
            onPress={() => router.push('/questionnaire')}
          />
        </Card>
      )}

      {intake?.progress.profiles.includes('hemodialysis') && (
        <Card className="gap-3">
          <AppText variant="heading">Dializ</AppText>
          <AppText variant="caption">Quru çəki, seans çəkiləri və 24 saatlıq sidik miqdarı.</AppText>
          <Button title="Dializ qeydləri" variant="secondary" onPress={() => router.push('/dialysis')} />
        </Card>
      )}

      {careTeam && (
        <Card className="gap-3">
          <AppText variant="heading">Həkimlərim</AppText>
          {careTeam.filter((e) => e.status === 'linked').length === 0 ? (
            <AppText variant="caption">Hələ həkiminiz yoxdur. Həkim seçin ki, məlumatlarınıza baxa bilsin.</AppText>
          ) : (
            careTeam
              .filter((e) => e.status === 'linked')
              .map((e) => (
                <AppText key={e.doctor.id}>
                  {e.doctor.fullName} <AppText variant="caption">· {e.doctor.specialty}</AppText>
                </AppText>
              ))
          )}
          {careTeam.some((e) => e.status === 'pending') && (
            <AppText variant="caption">
              {careTeam.filter((e) => e.status === 'pending').length} müraciət cavab gözləyir
            </AppText>
          )}
          <Button title="Həkim seç" variant="secondary" onPress={() => router.push('/doctors')} />
        </Card>
      )}

      {summary && (
        <>
          <AppText variant="heading" className="mt-2">
            Son analizlər
          </AppText>
          {summary.latest.length === 0 ? (
            <AppText variant="caption">Hələ analiz yoxdur</AppText>
          ) : (
            <Card className="gap-3">
              {summary.latest.map((r) => (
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

          <Button
            title="Analiz əlavə et"
            variant="secondary"
            onPress={() => router.navigate('/labs')}
          />
        </>
      )}

      <Button title="Çıxış" variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}
