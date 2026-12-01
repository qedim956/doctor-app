import { useState } from 'react';
import { registerDoctorSchema } from '@clinic/domain';
import { AppText, Button, Card, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { type DoctorProfileForm, DoctorProfileFields, emptyDoctorProfile } from '../src/components/DoctorProfileFields';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';

export default function RegisterDoctorScreen() {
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
      setError('Məlumatları yoxlayın');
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
        Hesabınız administrator tərəfindən təsdiqlənəndən sonra pasiyentlər sizi həkimlər siyahısında görəcək.
      </AppText>
      <Card className="gap-4">
        <DoctorProfileFields value={profile} onChange={setProfile} errors={errors} />
      </Card>
      <Card className="gap-4">
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
        />
        <TextField
          label="Parol"
          value={password}
          onChangeText={setPassword}
          error={errors.password}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
        {error && <ErrorBanner message={error} />}
        <Button title="Qeydiyyatdan keç" loading={busy} onPress={() => void submit()} />
      </Card>
    </Screen>
  );
}
