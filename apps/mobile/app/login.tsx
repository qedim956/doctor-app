import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useRef, useState } from 'react';
import { View } from 'react-native';
import Animated, { FadeInDown, ZoomIn } from 'react-native-reanimated';
import { Link } from 'expo-router';
import { loginSchema } from '@clinic/domain';
import { AppText, Button, Card, ErrorBanner, Screen, TextField } from '../src/components/ui';
import type { TextFieldHandle } from '../src/components/ui/TextField';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { fieldErrors } from '../src/lib/forms';
import { readLastEmail, saveLastEmail } from '../src/lib/last-email';
import { useTheme } from '../src/theme/useTheme';
import { useI18n } from '../src/i18n/I18nProvider';

export default function LoginScreen() {
  const { t } = useI18n();
  const { signIn, notice } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { colors } = useTheme();
  const passwordRef = useRef<TextFieldHandle>(null);

  // Returning user: email already filled, cursor in the password.
  useEffect(() => {
    void readLastEmail().then((e) => {
      if (e) {
        setEmail(e);
        passwordRef.current?.focus();
      }
    });
  }, []);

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
      await saveLastEmail(parsed.data.email);
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  }

  return (
    <Screen contentContainerClassName="flex-grow justify-center gap-6 p-6">
      <View className="items-center gap-3">
        <Animated.View
          entering={ZoomIn.duration(500)}
          style={{ width: 84, height: 84, borderRadius: 42, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}
        >
          <MaterialCommunityIcons name="stethoscope" size={44} color={colors['on-primary']} />
        </Animated.View>
        <AppText variant="title">{t('auth.welcome')}</AppText>
        <AppText variant="caption">{t('auth.loginHint')}</AppText>
      </View>

      {notice && <ErrorBanner message={notice} />}

      <Animated.View entering={FadeInDown.delay(200).duration(500)}>
      <Card className="gap-4">
        <TextField
          label={t('auth.email')}
          value={email}
          onChangeText={setEmail}
          error={errors.email}
          autoCapitalize="none"
          autoComplete="email"
          keyboardType="email-address"
          textContentType="username"
          returnKeyType="next"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />
        <TextField
          ref={passwordRef}
          label={t('auth.password')}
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
        <Button title={t('auth.signIn')} loading={busy} onPress={() => void submit()} />
      </Card>
      </Animated.View>

      <Link href="/forgot-password" className="text-center font-semibold text-primary">
        Parolu unutmusan?
      </Link>
      <Link href="/welcome" className="text-center text-muted">
        {t('auth.noAccount')}
      </Link>
    </Screen>
  );
}
