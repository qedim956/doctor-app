import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { resetPasswordSchema } from '@clinic/domain';
import { AppText, Button, Card, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';

export default function ResetPasswordScreen() {
  const params = useLocalSearchParams<{ email?: string }>();
  const { resetPassword } = useAuth();
  const [email, setEmail] = useState(params.email ?? '');
  const [code, setCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const parsed = resetPasswordSchema.safeParse({ email, code, newPassword });
    const next = parsed.success ? {} : fieldErrors(parsed.error);
    if (newPassword !== repeat) next.repeat = 'Parollar eyni deyil';
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      await resetPassword(parsed.data); // signs in on success
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <AppText variant="caption">
        Emailinə gələn 6 rəqəmli kodu və yeni parolu yaz. Kod 30 dəqiqə etibarlıdır.
      </AppText>
      <Card className="gap-4">
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextField
          label="Kod"
          value={code}
          onChangeText={setCode}
          error={errors.code}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
        />
        <TextField
          label="Yeni parol (ən azı 8 simvol)"
          value={newPassword}
          onChangeText={setNewPassword}
          error={errors.newPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
        <TextField
          label="Yeni parolu təkrarla"
          value={repeat}
          onChangeText={setRepeat}
          error={errors.repeat}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
        {error && <ErrorBanner message={error} />}
        <Button title="Parolu yenilə" loading={busy} onPress={() => void submit()} />
      </Card>
    </Screen>
  );
}
