import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useCallback, useState } from 'react';
import { Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import { ApiError, type CareTeamEntry, type Patient, type QuestionnaireState } from '@clinic/api-client';
import { type IconName, IconBubble } from '../../src/components/charts';
import { AppText, Button, Card, ErrorBanner, Screen } from '../../src/components/ui';
import { api } from '../../src/lib/api';
import { useAuth, usePatientId } from '../../src/lib/auth/AuthProvider';
import { errorMessage } from '../../src/lib/errors';
import { INTAKE_KEY } from '../../src/lib/questionnaire';
import { useTheme } from '../../src/theme/useTheme';

const PROFILE: Record<string, string> = {
  ckd: 'Xroniki böyrək xəstəliyi',
  dkd: 'Diabetik böyrək xəstəliyi',
  diabetes: 'Diabet',
  hemodialysis: 'Hemodializ',
  stones: 'Böyrək daşı',
  transplant: 'Böyrək transplantasiyası',
  glomerular: 'Qlomerulonefrit',
};

function Row({ icon, title, subtitle, onPress }: { icon: IconName; title: string; subtitle?: string; onPress: () => void }) {
  const { colors } = useTheme();
  return (
    <Pressable accessibilityRole="button" onPress={onPress} className="flex-row items-center gap-3 py-2 active:opacity-70">
      <IconBubble name={icon} tone="primary" size={40} />
      <View className="flex-1">
        <AppText className="font-semibold">{title}</AppText>
        {subtitle ? <AppText variant="caption">{subtitle}</AppText> : null}
      </View>
      <MaterialCommunityIcons name="chevron-right" size={22} color={colors.muted} />
    </Pressable>
  );
}

/** Profile (CLAUDE.md §12): personal data, diagnoses, records, doctors, account. */
export default function ProfileScreen() {
  const { signOut } = useAuth();
  const patientId = usePatientId();
  const [patient, setPatient] = useState<Patient | null>(null);
  const [intake, setIntake] = useState<QuestionnaireState | null>(null);
  const [careTeam, setCareTeam] = useState<CareTeamEntry[]>([]);
  const [error, setError] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      void (async () => {
        try {
          const [p, team, q] = await Promise.all([
            api.patients.get(patientId),
            api.careTeam.list(patientId),
            api.questionnaires.get(patientId, INTAKE_KEY).catch((e: unknown) => {
              if (e instanceof ApiError && e.status === 404) return null;
              throw e;
            }),
          ]);
          setPatient(p);
          setCareTeam(team);
          setIntake(q);
          setError(null);
        } catch (e) {
          setError(errorMessage(e));
        }
      })();
    }, [patientId]),
  );

  const profiles = intake?.progress.profiles ?? [];
  const doctors = careTeam.filter((e) => e.status === 'linked');
  const initials = patient?.fullName
    .split(' ')
    .map((w) => w[0])
    .slice(0, 2)
    .join('');

  return (
    <Screen>
      {error && <ErrorBanner message={error} />}
      <Card tone="primary" className="items-center gap-2 py-6">
        <View className="h-20 w-20 items-center justify-center rounded-full bg-primary">
          <AppText className="text-3xl font-bold text-primary-foreground">{initials ?? ''}</AppText>
        </View>
        <AppText variant="title">{patient?.fullName ?? ''}</AppText>
        {patient && <AppText variant="caption">{patient.age} yaş</AppText>}
      </Card>

      <Card className="gap-2">
        <AppText variant="heading">Diaqnozlarım</AppText>
        {profiles.length === 0 ? (
          <AppText variant="caption">Anketdə qeyd edilməyib.</AppText>
        ) : (
          <View className="flex-row flex-wrap gap-2">
            {profiles.map((p) => (
              <View key={p} className="rounded-full bg-info-soft px-3 py-1.5">
                <AppText className="text-info">{PROFILE[p] ?? p}</AppText>
              </View>
            ))}
          </View>
        )}
      </Card>

      <Card className="gap-1">
        <Row icon="clipboard-text-outline" title="Sağlamlıq anketi" subtitle={intake?.progress.complete ? 'Tamamlanıb' : 'Davam etdirin'} onPress={() => router.push('/questionnaire')} />
        <Row icon="flask-outline" title="Analizlərim" subtitle="Nəticələr və tarixçə" onPress={() => router.push('/labs')} />
        <Row
          icon="stethoscope"
          title="Həkimlərim"
          subtitle={doctors.length ? doctors.map((d) => d.doctor.fullName).join(', ') : 'Həkim seçin'}
          onPress={() => router.push('/doctors')}
        />
        {profiles.includes('hemodialysis') && <Row icon="water-pump" title="Dializ qeydləri" subtitle="Quru çəki, seanslar, sidik" onPress={() => router.push('/dialysis')} />}
      </Card>

      <Button title="Çıxış" variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}
