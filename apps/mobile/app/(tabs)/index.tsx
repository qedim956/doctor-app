import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { LabsSummary, Patient } from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { useAuth, usePatientId } from '../../src/lib/auth/AuthProvider';
import { errorMessage } from '../../src/lib/errors';
import { LAB_LABELS } from '../../src/lib/labs';
import { AppText, Badge, Button, Card, ErrorBanner, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';

export default function HomeScreen() {
  const { colors } = useTheme();
  const { signOut } = useAuth();
  const patientId = usePatientId();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [summary, setSummary] = useState<LabsSummary | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [me, sum] = await Promise.all([api.patients.get(patientId), api.labs.summary(patientId)]);
      setPatient(me);
      setSummary(sum);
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
