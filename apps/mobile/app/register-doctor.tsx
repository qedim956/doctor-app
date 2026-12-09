import { useState } from 'react';
import { registerDoctorSchema } from '@clinic/domain';
import { AppText, Button, Card, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { type DoctorProfileForm, DoctorProfileFields, emptyDoctorProfile } from '../src/components/DoctorProfileFields';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';
import { useI18n } from '../src/i18n/I18nProvider';

export default function RegisterDoctorScreen() {
  const { t } = useI18n();
  const { registerDoctor } = useAuth();
  const [profile, setProfile] = useState<DoctorProfileForm>(emptyDoctorProfile);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const parsed = registerDoctorSchema.safeParse({ ...profile, email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      setError(t('auth.checkFields'));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await registerDoctor(parsed.data); // navigation follows from the auth state
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <AppText variant="caption">
        {t('auth.doctorRegisterHint')}
      </AppText>
      <Card className="gap-4">
        <DoctorProfileFields value={profile} onChange={setProfile} errors={errors} />
      </Card>
      <Card className="gap-4">
        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
        />
        <TextField
          label={t('auth.password')}
          value={password}
          onChangeText={setPassword}
          error={errors.password}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
        {error && <ErrorBanner message={error} />}
        <Button title={t('auth.register')} loading={busy} onPress={() => void submit()} />
      </Card>
    </Screen>
  );
}
