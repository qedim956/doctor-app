import { useState } from 'react';
import { View } from 'react-native';
import { Link } from 'expo-router';
import { loginSchema } from '@clinic/domain';
import { AppText, Button, Card, ErrorBanner, Screen, TextField } from '../src/components/ui';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';

export default function LoginScreen() {
  const { signIn, notice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    setError(null);
    const parsed = loginSchema.safeParse({ email, password });
    if (!parsed.success) {
      setErrors(fieldErrors(parsed.error));
      return;
    }
    setErrors({});
    setBusy(true);
    try {
      await signIn(parsed.data); // navigation follows from the auth state
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen contentContainerClassName="flex-grow justify-center gap-6 p-6">
      <View className="gap-1">
        <AppText variant="title">Xoş gəldin</AppText>
        <AppText variant="caption">Email və parolunla daxil ol.</AppText>
      </View>

      {notice && <ErrorBanner message={notice} />}

      <Card className="gap-4">
        <TextField
          label="Email"
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
        />
        <TextField
          label="Parol"
          value={password}
          onChangeText={setPassword}
          error={errors.password}
          secureTextEntry
          autoComplete="current-password"
          textContentType="password"
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
        />
        {error && <ErrorBanner message={error} />}
        <Button title="Daxil ol" loading={busy} onPress={() => void submit()} />
      </Card>

      <Link href="/forgot-password" className="text-center font-semibold text-primary">
        Parolu unutmusan?
      </Link>
      <Link href="/welcome" className="text-center text-muted">
        Hesabın yoxdur? Qeydiyyatdan keç
      </Link>
    </Screen>
  );
}
