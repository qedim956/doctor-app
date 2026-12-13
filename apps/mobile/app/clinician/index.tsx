import { useCallback, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { DoctorProfile, IncomingLinkRequest, Patient } from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { AppText, Button, Card, ErrorBanner, NoticeBanner, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';
import { intlTag, tr } from '../../src/i18n/translate';
import { useI18n } from '../../src/i18n/I18nProvider';

const sexLabel = (sex: 'male' | 'female') => tr(sex === 'female' ? 'doctor.female' : 'doctor.male');

/** Doctor home: approval status, new requests ("notifications"), my patients. */
export default function DoctorHomeScreen() {
  const { t } = useI18n();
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
        ? t('doctor.acceptConfirm')
        : t('doctor.declineConfirm'),
      [
        { text: t('common.no'), style: 'cancel' },
        {
          text: t(decision === 'accept' ? 'doctor.accept' : 'doctor.reject'),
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
        <NoticeBanner message={t('doctor.pendingApproval')} />
      )}
      {profile?.approvalStatus === 'rejected' && (
        <ErrorBanner message={t('doctor.rejectedAccount')} />
      )}
      {profile === null && (
        <Card className="gap-3">
          <AppText>{t('doctor.profileEmpty')}</AppText>
          <Button title={t('doctor.fillProfile')} onPress={() => router.navigate('/clinician/profile')} />
        </Card>
      )}

      {requests && requests.length > 0 && (
        <>
          <AppText variant="heading">{t('doctor.newRequests', { n: requests.length })}</AppText>
          {requests.map((r) => (
            <Card key={r.id} className="gap-3">
              <View className="gap-0.5">
                <AppText className="font-semibold">{r.patient.fullName}</AppText>
                <AppText variant="caption">
                  {t('doctor.ageSex', { age: r.patient.age, sex: sexLabel(r.patient.sex) })} · {new Date(r.createdAt).toLocaleDateString(intlTag())}
                </AppText>
              </View>
              <View className="flex-row gap-3">
                <View className="flex-1">
                  <Button title={t('doctor.accept')} loading={busy === r.id} onPress={() => decide(r, 'accept')} />
                </View>
                <View className="flex-1">
                  <Button title={t('doctor.reject')} variant="secondary" disabled={busy === r.id} onPress={() => decide(r, 'decline')} />
                </View>
              </View>
            </Card>
          ))}
        </>
      )}

      <AppText variant="heading">{t('doctor.myPatients')}</AppText>
      {patients?.length === 0 && (
        <AppText variant="caption">{t('doctor.noPatients')}</AppText>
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
                {t('doctor.ageSex', { age: p.age, sex: sexLabel(p.sex) })}
              </AppText>
            </View>
            <AppText variant="caption">{t('doctor.view')}</AppText>
          </Card>
        </Pressable>
      ))}
    </Screen>
  );
}
