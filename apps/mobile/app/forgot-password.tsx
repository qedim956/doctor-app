import { useState } from 'react';
import { router } from 'expo-router';
import { forgotPasswordSchema } from '@clinic/domain';
import { AppText, Button, Card, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { api } from '../src/lib/api';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';
import { useI18n } from '../src/i18n/I18nProvider';

export default function ForgotPasswordScreen() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [emailError, setEmailError] = useState<string | undefined>();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const parsed = forgotPasswordSchema.safeParse({ email });
    if (!parsed.success) {
      setEmailError(fieldErrors(parsed.error).email);
      return;
    }
    setEmailError(undefined);
    setBusy(true);
    try {
      await api.auth.forgotPassword(parsed.data.email);
      router.replace({ pathname: '/reset-password', params: { email: parsed.data.email } });
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Screen>
      <AppText variant="caption">
        {t('auth.forgotHint')}
      </AppText>
      <Card className="gap-4">
        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          error={emailError}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          returnKeyType="send"
          onSubmitEditing={() => void submit()}
        />
        {error && <ErrorBanner message={error} />}
        <Button title={t('auth.sendCode')} loading={busy} onPress={() => void submit()} />
      </Card>
    </Screen>
  );
}
