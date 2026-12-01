import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Alert, View } from 'react-native';
import type { CareTeamEntry } from '@clinic/api-client';
import { api } from '../src/lib/api';
import { usePatientId } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { AppText, Badge, Button, Card, ErrorBanner, NoticeBanner, Screen } from '../src/components/ui';
import { useTheme } from '../src/theme/useTheme';

const STATUS_LABEL: Record<CareTeamEntry['status'], string | null> = {
  linked: 'Həkimim',
  pending: 'Cavab gözlənilir',
  available: null,
};

/**
 * CLAUDE.md §5: the patient chooses a doctor. Sending the request is consent; the doctor
 * sees the patient's data only after accepting. The patient can withdraw at any time.
 */
export default function DoctorsScreen() {
  const patientId = usePatientId();
  const { colors } = useTheme();
  const [entries, setEntries] = useState<CareTeamEntry[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      setEntries(await api.careTeam.list(patientId));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (doctorId: string, action: () => Promise<unknown>, message: string) => {
    setBusy(doctorId);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(message);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const choose = (e: CareTeamEntry) =>
    Alert.alert(
      e.doctor.fullName,
      'Həkim müraciətinizi qəbul etsə, anketinizi, analizlərinizi və digər sağlamlıq məlumatlarınızı görəcək. Razısınız?',
      [
        { text: 'Xeyr', style: 'cancel' },
        {
          text: 'Bəli, göndər',
          onPress: () =>
            void run(
              e.doctor.id,
              () => api.careTeam.request(patientId, { doctorUserId: e.doctor.id }),
              'Müraciət göndərildi. Həkim qəbul edəndə burada "Həkimim" yazılacaq.',
            ),
        },
      ],
    );

  const remove = (e: CareTeamEntry) =>
    Alert.alert(e.doctor.fullName, 'Bu həkim artıq məlumatlarınızı görməyəcək. Davam edək?', [
      { text: 'Xeyr', style: 'cancel' },
      {
        text: 'Bəli, sil',
        style: 'destructive',
        onPress: () =>
          void run(e.doctor.id, () => api.careTeam.removeDoctor(patientId, e.doctor.id), 'Həkim siyahınızdan çıxarıldı.'),
      },
    ]);

  return (
    <Screen>
      <AppText variant="caption">
        Həkim seçin. Həkim müraciətinizi qəbul etdikdən sonra məlumatlarınızı görə biləcək.
      </AppText>
      {error && <ErrorBanner message={error} />}
      {notice && <NoticeBanner message={notice} />}
      {!entries && !error && <ActivityIndicator color={colors.primary} />}
      {entries?.length === 0 && <AppText variant="caption">Hələ qeydiyyatdan keçmiş həkim yoxdur.</AppText>}

      {entries?.map((e) => {
        const label = STATUS_LABEL[e.status];
        return (
          <Card key={e.doctor.id} className="gap-3">
            <View className="flex-row items-start justify-between gap-2">
              <View className="flex-1 gap-0.5">
                <AppText className="font-semibold">{e.doctor.fullName}</AppText>
                <AppText variant="caption">
                  {e.doctor.specialty} · {e.doctor.degree}
                </AppText>
                {e.doctor.workplaces.map((w, i) => (
                  <AppText key={i} variant="caption">
                    🏥 {w.clinicName}
                    {w.receptionHours ? ` · ${w.receptionHours}` : ''}
                  </AppText>
                ))}
              </View>
              {label && <Badge label={label} />}
            </View>
            {e.status === 'available' && (
              <Button title="Bu həkimi seç" loading={busy === e.doctor.id} onPress={() => choose(e)} />
            )}
            {e.status === 'pending' && e.requestId && (
              <Button
                title="Müraciəti ləğv et"
                variant="secondary"
                loading={busy === e.doctor.id}
                onPress={() => {
                  const requestId = e.requestId;
                  if (requestId) void run(e.doctor.id, () => api.careTeam.cancel(patientId, requestId), 'Müraciət ləğv edildi.');
                }}
              />
            )}
            {e.status === 'linked' && (
              <Button title="Həkimi sil" variant="secondary" loading={busy === e.doctor.id} onPress={() => remove(e)} />
            )}
          </Card>
        );
      })}
    </Screen>
  );
}
