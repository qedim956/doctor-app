import { Pressable, View } from 'react-native';
import { Link, router } from 'expo-router';
import Ionicons from '@expo/vector-icons/Ionicons';
import { AppText, Card, ErrorBanner, Screen } from '../src/components/ui';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { useTheme } from '../src/theme/useTheme';

type Choice = {
  title: string;
  text: string;
  icon: 'person-outline' | 'medkit-outline';
  href: '/register-patient' | '/register-doctor';
};

const CHOICES: Choice[] = [
  {
    title: 'Pasiyentəm',
    text: 'Qidalanma planı, analizlər, maye izləmə və həkiminizlə əlaqə.',
    icon: 'person-outline',
    href: '/register-patient',
  },
  {
    title: 'Həkiməm',
    text: 'Pasiyentlərin müraciətlərini qəbul edin və onların məlumatlarını izləyin.',
    icon: 'medkit-outline',
    href: '/register-doctor',
  },
];

/** First screen when signed out: patient or doctor? */
export default function WelcomeScreen() {
  const { notice } = useAuth();
  const { colors } = useTheme();

  return (
    <Screen contentContainerClassName="flex-grow justify-center gap-6 p-6">
      <View className="gap-1">
        <AppText variant="title">Xoş gəldin</AppText>
        <AppText variant="caption">Qeydiyyat üçün seç: sən kimsən?</AppText>
      </View>

      {notice && <ErrorBanner message={notice} />}

      {CHOICES.map((c) => (
        <Pressable key={c.href} accessibilityRole="button" onPress={() => router.push(c.href)} className="active:opacity-80">
          <Card className="flex-row items-center gap-4">
            <Ionicons name={c.icon} size={32} color={colors.primary} />
            <View className="flex-1 gap-1">
              <AppText variant="heading">{c.title}</AppText>
              <AppText variant="caption">{c.text}</AppText>
            </View>
            <Ionicons name="chevron-forward" size={20} color={colors.muted} />
          </Card>
        </Pressable>
      ))}

      <Link href="/login" className="text-center font-semibold text-primary">
        Artıq hesabım var, daxil ol
      </Link>
    </Screen>
  );
}
