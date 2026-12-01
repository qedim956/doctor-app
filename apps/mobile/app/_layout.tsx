import '../global.css';
import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ActivityIndicator, View } from 'react-native';
import { AppText, Button } from '../src/components/ui';
import { AuthProvider, useAuth } from '../src/lib/auth/AuthProvider';
import { themeVars } from '../src/theme/theme';
import { useTheme } from '../src/theme/useTheme';

/**
 * Three mutually exclusive states, enforced by Stack.Protected:
 * signed out → login screens; temporary password → change-password only; signed in → tabs.
 */
function RootNavigator() {
  const { status, user, retry } = useAuth();
  const { colors } = useTheme();

  if (status === 'loading') {
    return (
      <View className="flex-1 items-center justify-center bg-background">
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (status === 'offline') {
    return (
      <View className="flex-1 items-center justify-center gap-4 bg-background p-6">
        <AppText variant="heading">Serverə qoşulmaq olmadı</AppText>
        <AppText variant="caption" className="text-center">
          İnterneti yoxlayıb yenidən cəhd et.
        </AppText>
        <Button title="Yenidən cəhd et" onPress={retry} />
      </View>
    );
  }

  const signedIn = status === 'signedIn' && user !== null;
  const mustChange = signedIn && user.mustChangePassword;

  return (
    <Stack screenOptions={{ headerShown: false }}>
      <Stack.Protected guard={signedIn && !mustChange}>
        <Stack.Screen name="(tabs)" />
        <Stack.Screen name="questionnaire" options={{ headerShown: true, title: 'Anket' }} />
      </Stack.Protected>
      <Stack.Protected guard={mustChange}>
        <Stack.Screen name="change-password" />
      </Stack.Protected>
      <Stack.Protected guard={!signedIn}>
        <Stack.Screen name="login" />
        <Stack.Screen name="forgot-password" options={{ headerShown: true, title: 'Parolu unutdum' }} />
        <Stack.Screen name="reset-password" options={{ headerShown: true, title: 'Yeni parol' }} />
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
          <RootNavigator />
        </AuthProvider>
      </View>
    </ThemeProvider>
  );
}
