import '../global.css';
import { DarkTheme, DefaultTheme, router, Stack, ThemeProvider, useSegments } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { ConsentsStatus } from '@clinic/api-client';
import { ConsentsView } from '../src/components/ConsentsView';
import { AppText, Button } from '../src/components/ui';
import { I18nProvider, useI18n } from '../src/i18n/I18nProvider';
import { AuthProvider, useAuth } from '../src/lib/auth/AuthProvider';
import { loadOnboarding, useOnboarding } from '../src/onboarding/state';
import { themeVars } from '../src/theme/theme';
import { useTheme } from '../src/theme/useTheme';
import { listenForPushTaps, registerForPush } from '../src/lib/push';

/**
 * Mutually exclusive states, enforced by Stack.Protected: signed out → welcome (patient or
 * doctor?), login, registration; temporary password → change-password only; patient → tabs;
 * doctor → doctor area.
 */
function RootNavigator() {
  const { t, locale } = useI18n();
  const { status, user, retry } = useAuth();
  const { colors } = useTheme();
  const onboarding = useOnboarding();
  useEffect(() => {
    void loadOnboarding();
  }, []);
  const segments = useSegments();
  const launchChecked = useRef(false);
  // Server push (CLAUDE.md §18): register this device for the signed-in account, in the UI language.
  const pushUser = status === 'signedIn' && user && !user.mustChangePassword ? user : null;
  useEffect(() => {
    if (!pushUser) return;
    void registerForPush(locale);
    let stop: (() => void) | undefined;
    void listenForPushTaps(pushUser.role === 'doctor' ? 'doctor' : 'patient').then((s) => (stop = s));
    return () => stop?.();
  }, [pushUser?.id, pushUser?.role, locale]);
  // A patient without the required consent sees only the consent texts (CLAUDE.md §19).
  // null = not known yet: the gate stays up until the server says the consent is there.
  const gatePatientId = status === 'signedIn' && user?.role === 'patient' && !user.mustChangePassword ? user.patientId : null;
  const [consentOk, setConsentOk] = useState<{ patientId: string; ok: boolean } | null>(null);
  const onConsents = useCallback(
    (s: ConsentsStatus) => {
      if (gatePatientId) setConsentOk({ patientId: gatePatientId, ok: !s.missingRequired });
    },
    [gatePatientId],
  );

  // Once per launch: a signed-out user who has not finished onboarding resumes it,
  // whatever screen the router opened first.
  useEffect(() => {
    if (launchChecked.current || status === 'loading' || !onboarding.loaded) return;
    launchChecked.current = true;
    if (status === 'signedOut' && !onboarding.state.completed && segments[0] !== 'onboarding') {
      router.replace('/onboarding');
    }
  }, [status, onboarding.loaded, onboarding.state.completed, segments]);

  if (status === 'loading' || !onboarding.loaded) {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (status === 'offline') {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-background p-6">
        <AppText variant="heading">{t('auth.serverDown')}</AppText>
        <AppText variant="caption" className="text-center">
          {t('auth.serverDownHint')}
        </AppText>
        <Button title={t('common.retry')} onPress={retry} />
      </View>
    );
  }

  const signedIn = status === 'signedIn' && user !== null;
  const mustChange = signedIn && user.mustChangePassword;
  const isPatient = signedIn && !mustChange && user.role === 'patient';
  const isDoctor = signedIn && !mustChange && user.role === 'doctor';

  if (isPatient && user.patientId && !(consentOk?.patientId === user.patientId && consentOk.ok)) {
    return (
      <View className="flex-1 bg-background pt-12">
        <ConsentsView patientId={user.patientId} gate onChanged={onConsents} />
      </View>
    );
  }

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={isPatient}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="questionnaire" options={{ headerShown: true, title: t('screens.questionnaire') }} />
        <Stack.Screen name="doctors" options={{ headerShown: true, title: t('screens.doctors') }} />
        <Stack.Screen name="dialysis" options={{ headerShown: true, title: t('screens.dialysis') }} />
        <Stack.Screen name="recipe/[id]" options={{ headerShown: true, title: t('screens.recipe') }} />
        <Stack.Screen name="labs" options={{ headerShown: true, title: t('screens.labs') }} />
        <Stack.Screen name="diary-add" options={{ headerShown: true, title: t('screens.diaryAdd') }} />
        <Stack.Screen name="shopping" options={{ headerShown: true, title: t('screens.shopping') }} />
        <Stack.Screen name="assistant" options={{ headerShown: true, title: t('screens.assistant') }} />
        <Stack.Screen name="consents" options={{ headerShown: true, title: t('screens.consents') }} />
      </Stack.Protected>
      <Stack.Protected guard={isDoctor}>
        <Stack.Screen name="clinician" />
        <Stack.Screen name="patient/[id]" options={{ headerShown: true, title: t('screens.patient') }} />
      </Stack.Protected>
      <Stack.Protected guard={mustChange}>
        <Stack.Screen name="change-password" />
      </Stack.Protected>
      {/* Before welcome so it is the first screen until the onboarding flag is written. */}
      <Stack.Protected guard={!signedIn && !onboarding.state.completed}>
        <Stack.Screen name="onboarding" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="welcome" />
        <Stack.Screen name="login" options={{ headerShown: true, title: t('auth.signIn') }} />
        <Stack.Screen name="register-patient" options={{ headerShown: true, title: t('screens.patientRegister') }} />
        <Stack.Screen name="register-doctor" options={{ headerShown: true, title: t('screens.doctorRegister') }} />
        <Stack.Screen name="forgot-password" options={{ headerShown: true, title: t('auth.forgotPassword') }} />
        <Stack.Screen name="reset-password" options={{ headerShown: true, title: t('screens.newPassword') }} />
      </Stack.Protected>
    </Stack>
  );
}

export default function RootLayout() {
  const { scheme, colors } = useTheme();
  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;

  // Navigation theme uses the same tokens as the Tailwind classes.
  const navTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primary,
      background: colors.background,
      card: colors.surface,
      text: colors.foreground,
      border: colors.border,
      notification: colors.danger,
    },
  };

  return (
    <ThemeProvider value={navTheme}>
      <View style={themeVars[scheme]} className="flex-1 bg-background">
        <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
        <AuthProvider>
          <I18nProvider>
            <RootNavigator />
          </I18nProvider>
        </AuthProvider>
      </View>
    </ThemeProvider>
  );
}
