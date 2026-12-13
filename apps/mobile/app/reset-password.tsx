import { useState } from 'react';
import { useLocalSearchParams } from 'expo-router';
import { resetPasswordSchema } from '@clinic/domain';
import { AppText, Button, Card, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';
import { useI18n } from '../src/i18n/I18nProvider';

export default function ResetPasswordScreen() {
  const { t } = useI18n();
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
    if (newPassword !== repeat) next.repeat = t('auth.passwordsDiffer');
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
        {t('auth.resetHint')}
      </AppText>
      <Card className="gap-4">
        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          autoCapitalize="none"
          keyboardType="email-address"
        />
        <TextField
          label={t('auth.code')}
          value={code}
          onChangeText={setCode}
          error={errors.code}
          keyboardType="number-pad"
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          maxLength={6}
        />
        <TextField
          label={t('auth.newPassword')}
          value={newPassword}
          onChangeText={setNewPassword}
          error={errors.newPassword}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
        <TextField
          label={t('auth.repeatPassword')}
          value={repeat}
          onChangeText={setRepeat}
          error={errors.repeat}
          secureTextEntry
          autoComplete="new-password"
          textContentType="newPassword"
        />
        {error && <ErrorBanner message={error} />}
        <Button title={t('auth.updatePassword')} loading={busy} onPress={() => void submit()} />
      </Card>
    </Screen>
  );
}
