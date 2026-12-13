import { useState } from 'react';
import { View } from 'react-native';
import { registerPatientSchema } from '@clinic/domain';
import { AppText, Button, Card, Chip, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';
import { useI18n } from '../src/i18n/I18nProvider';

export default function RegisterPatientScreen() {
  const { t } = useI18n();
  const { registerPatient } = useAuth();
  const [fullName, setFullName] = useState('');
  const [birthDate, setBirthDate] = useState('');
  const [sex, setSex] = useState<'male' | 'female' | null>(null);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const parsed = registerPatientSchema.safeParse({ fullName, birthDate: birthDate.trim(), sex, email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await registerPatient(parsed.data); // navigation follows from the auth state
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen>
      <Card className="gap-4">
        <TextField label={t('auth.fullName')} value={fullName} onChangeText={setFullName} error={errors.fullName} autoComplete="name" />
        <TextField
          label={t('auth.birthDate')}
          value={birthDate}
          onChangeText={setBirthDate}
          error={errors.birthDate && t('auth.birthDateFormat')}
          placeholder="1980-05-31"
          autoCapitalize="none"
        />
        <View className="gap-1.5">
          <AppText variant="label">{t('auth.sex')}</AppText>
          <View className="flex-row gap-2">
            <Chip label={t('auth.female')} selected={sex === 'female'} onPress={() => setSex('female')} />
            <Chip label={t('auth.male')} selected={sex === 'male'} onPress={() => setSex('male')} />
          </View>
          {errors.sex && <AppText className="text-sm text-danger">{t('auth.chooseSex')}</AppText>}
        </View>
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
      <AppText variant="caption">
        {t('auth.patientRegisterHint')}
      </AppText>
    </Screen>
  );
}
