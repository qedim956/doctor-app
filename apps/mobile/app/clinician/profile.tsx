import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { doctorProfileSchema } from '@clinic/domain';
import { api } from '../../src/lib/api';
import { useAuth } from '../../src/lib/auth/AuthProvider';
import { errorMessage } from '../../src/lib/errors';
import { fieldErrors } from '../../src/lib/forms';
import { type DoctorProfileForm, DoctorProfileFields, emptyDoctorProfile } from '../../src/components/DoctorProfileFields';
import { AppText, Button, Card, ErrorBanner, NoticeBanner, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';
import { useI18n } from '../../src/i18n/I18nProvider';

const APPROVAL_LABEL = {
  pending: 'doctor.approvalPending',
  approved: 'doctor.approvalApproved',
  rejected: 'doctor.approvalRejected',
} as const;

export default function DoctorProfileScreen() {
  const { t } = useI18n();
  const { user, signOut } = useAuth();
  const { colors } = useTheme();
  const [form, setForm] = useState<DoctorProfileForm | null>(null);
  const [approval, setApproval] = useState<keyof typeof APPROVAL_LABEL | null>(null);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const { profile } = await api.doctors.myProfile();
      setApproval(profile?.approvalStatus ?? null);
      setForm(
        profile
          ? {
              fullName: profile.fullName,
              degree: profile.degree === '-' ? '' : profile.degree,
              specialty: profile.specialty,
              workplaces: profile.workplaces.length
                ? profile.workplaces.map((w) => ({ clinicName: w.clinicName, receptionHours: w.receptionHours ?? '' }))
                : emptyDoctorProfile().workplaces,
            }
          : emptyDoctorProfile(),
      );
    } catch (e) {
      setError(errorMessage(e));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function save() {
    if (!form) return;
    setError(null);
    setSaved(false);
    const parsed = doctorProfileSchema.safeParse(form);
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      const profile = await api.doctors.setMyProfile(parsed.data);
      setApproval(profile.approvalStatus);
      setSaved(true);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card>
        <AppText variant="caption">{user?.email}</AppText>
        {approval && <AppText className="font-semibold">{t('doctor.account', { status: t(APPROVAL_LABEL[approval]) })}</AppText>}
      </Card>

      {!form ? (
        error ? <ErrorBanner message={error} /> : <ActivityIndicator color={colors.primary} />
      ) : (
        <Card className="gap-4">
          <AppText variant="heading">{t('doctor.myProfile')}</AppText>
          <AppText variant="caption">{t('doctor.profileHint')}</AppText>
          <DoctorProfileFields value={form} onChange={setForm} errors={errors} />
          {error && <ErrorBanner message={error} />}
          {saved && <NoticeBanner message={t('doctor.saved')} />}
          <Button title={t('doctor.save')} loading={busy} onPress={() => void save()} />
        </Card>
      )}

      <Button title={t('profile.signOut')} variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}
