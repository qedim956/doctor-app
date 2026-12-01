import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { DoctorProfile, IncomingLinkRequest, Patient } from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { AppText, Button, Card, ErrorBanner, NoticeBanner, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';

const sexLabel = (sex: 'male' | 'female') => (sex === 'female' ? 'qadın' : 'kişi');

/** Doctor home: approval status, new requests ("notifications"), my patients. */
export default function DoctorHomeScreen() {
  const { colors } = useTheme();
  const [profile, setProfile] = useState<DoctorProfile | null | undefined>(undefined);
  const [requests, setRequests] = useState<IncomingLinkRequest[] | null>(null);
  const [patients, setPatients] = useState<Patient[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [me, incoming, mine] = await Promise.all([
        api.doctors.myProfile(),
        api.doctorRequests.list(),
        api.patients.list(),
      ]);
      setProfile(me.profile);
      setRequests(incoming);
      setPatients(mine);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const decide = (r: IncomingLinkRequest, decision: 'accept' | 'decline') =>
    Alert.alert(
      r.patient.fullName,
      decision === 'accept'
        ? 'Qəbul etdikdən sonra bu pasiyentin məlumatlarını görəcəksiniz.'
        : 'Müraciət rədd edilsin?',
      [
        { text: 'Xeyr', style: 'cancel' },
        {
          text: decision === 'accept' ? 'Qəbul et' : 'Rədd et',
          style: decision === 'accept' ? 'default' : 'destructive',
          onPress: () =>
            void (async () => {
              setBusy(r.id);
              try {
                if (decision === 'accept') await api.doctorRequests.accept(r.id);
                else await api.doctorRequests.decline(r.id);
                await load();
              } catch (e) {
                setError(errorMessage(e));
              } finally {
                setBusy(null);
              }
            })(),
        },
      ],
    );

  if (profile === undefined && !error) {
    return (
      <Screen>
        <ActivityIndicator color={colors.primary} />
      </Screen>
    );
  }

  return (
    <Screen>
      {error && <ErrorBanner message={error} />}

      {profile?.approvalStatus === 'pending' && (
        <NoticeBanner message="Hesabınız administrator təsdiqini gözləyir. Təsdiqdən sonra pasiyentlər sizi həkimlər siyahısında görəcək." />
      )}
      {profile?.approvalStatus === 'rejected' && (
        <ErrorBanner message="Hesabınız təsdiqlənmədi. Ətraflı məlumat üçün administratorla əlaqə saxlayın." />
      )}
      {profile === null && (
        <Card className="gap-3">
          <AppText>Profiliniz doldurulmayıb, ona görə pasiyentlər sizi görmür.</AppText>
          <Button title="Profili doldur" onPress={() => router.navigate('/clinician/profile')} />
        </Card>
      )}

      {requests && requests.length > 0 && (
        <>
          <AppText variant="heading">Yeni müraciətlər ({requests.length})</AppText>
          {requests.map((r) => (
            <Card key={r.id} className="gap-3">
              <View className="gap-0.5">
                <AppText className="font-semibold">{r.patient.fullName}</AppText>
                <AppText variant="caption">
                  {r.patient.age} yaş, {sexLabel(r.patient.sex)} · {new Date(r.createdAt).toLocaleDateString('az-AZ')}
                </AppText>
              </View>
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Button title="Qəbul et" loading={busy === r.id} onPress={() => decide(r, 'accept')} />
                </View>
                <View className="flex-1">
                  <Button title="Rədd et" variant="secondary" disabled={busy === r.id} onPress={() => decide(r, 'decline')} />
                </View>
              </View>
            </Card>
          ))}
        </>
      )}

      <AppText variant="heading">Pasiyentlərim</AppText>
      {patients?.length === 0 && (
        <AppText variant="caption">Hələ pasiyentiniz yoxdur. Pasiyent sizi seçəndə müraciət burada görünəcək.</AppText>
      )}
      {patients?.map((p) => (
        <Pressable
          key={p.id}
          accessibilityRole="button"
          onPress={() => router.push({ pathname: '/patient/[id]', params: { id: p.id } })}
          className="active:opacity-80"
        >
          <Card className="flex-row items-center justify-between">
            <View>
              <AppText className="font-semibold">{p.fullName}</AppText>
              <AppText variant="caption">
                {p.age} yaş, {sexLabel(p.sex)}
              </AppText>
            </View>
            <AppText variant="caption">Bax ›</AppText>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
