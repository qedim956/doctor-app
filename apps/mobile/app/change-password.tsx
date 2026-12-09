import { useState } from 'react';
import { View } from 'react-native';
import { changePasswordSchema } from '@clinic/domain';
import { AppText, Button, Card, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';
import { useI18n } from '../src/i18n/I18nProvider';

/** Shown right after the first login with the doctor-issued temporary password. */
export default function ChangePasswordScreen() {
  const { t } = useI18n();
  const { changePassword, signOut } = useAuth();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [repeat, setRepeat] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const parsed = changePasswordSchema.safeParse({ currentPassword, newPassword });
    const next = parsed.success ? {} : fieldErrors(parsed.error);
    if (newPassword !== repeat) next.repeat = t('auth.passwordsDiffer');
    setErrors(next);
    if (!parsed.success || Object.keys(next).length > 0) return;

    setBusy(true);
    try {
      await changePassword(parsed.data); // the flag clears and the tabs open
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen contentContainerClassName="flex-grow justify-center gap-6 p-6">
      <View className="gap-1">
        <AppText variant="title">{t('auth.setOwnPassword')}</AppText>
        <AppText variant="caption">
          {t('auth.setOwnPasswordHint')}
        </AppText>
      </View>

      <Card className="gap-4">
        <TextField
          label={t('auth.temporaryPassword')}
          value={currentPassword}
          onChangeText={setCurrentPassword}
          error={errors.currentPassword}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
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
        <Button title={t('auth.savePassword')} loading={busy} onPress={() => void submit()} />
      </Card>

      <Button title={t('profile.signOut')} variant="secondary" onPress={() => void signOut()} />
    </Screen>
  );
}
