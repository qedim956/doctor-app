import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { Link, router } from 'expo-router';
import Animated, { FadeIn, FadeInDown, FadeOut, useAnimatedStyle, useSharedValue, withRepeat, withSequence, withTiming, ZoomIn } from 'react-native-reanimated';
import type { IconName } from '../src/components/charts';
import { AppText, ErrorBanner, Screen } from '../src/components/ui';
import { useAuth } from '../src/lib/auth/AuthProvider';
import { t } from '../src/i18n';
import { resetOnboarding } from '../src/onboarding/state';
import { useTheme } from '../src/theme/useTheme';

const SLIDES = [
  { title: 'Böyrəkləriniz üçün qidalanma', text: 'Həkiminizin təsdiqlədiyi həftəlik menyu, Azərbaycan mətbəxindən.' },
  { title: 'Maye və analizlər bir yerdə', text: 'Gündəlik su hədəfi, xatırlatmalar və analiz tarixçəsi.' },
  { title: 'Həkiminiz yanınızda', text: 'Həkiminiz qeydlərinizi görür və planınızı təsdiqləyir.' },
];

const ORBIT: Array<{ icon: IconName; x: number; y: number; tone: 'info' | 'accent' | 'success' | 'danger' }> = [
  { icon: 'water', x: -92, y: -40, tone: 'info' },
  { icon: 'food-apple', x: 92, y: -40, tone: 'success' },
  { icon: 'heart-pulse', x: -80, y: 62, tone: 'danger' },
  { icon: 'flask-outline', x: 80, y: 62, tone: 'accent' },
];

/** Pulsing stethoscope with icons appearing around it. */
function Hero() {
  const { colors } = useTheme();
  const pulse = useSharedValue(1);
  useEffect(() => {
    pulse.value = withRepeat(withSequence(withTiming(1.08, { duration: 900 }), withTiming(1, { duration: 900 })), -1);
  }, [pulse]);
  const ring = useAnimatedStyle(() => ({ transform: [{ scale: pulse.value }] }));

  return (
    <View style={{ height: 220, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View style={[{ width: 150, height: 150, borderRadius: 75, backgroundColor: colors['primary-soft'], alignItems: 'center', justifyContent: 'center' }, ring]}>
        <Animated.View entering={ZoomIn.duration(600)} style={{ width: 104, height: 104, borderRadius: 52, backgroundColor: colors.primary, alignItems: 'center', justifyContent: 'center' }}>
          <MaterialCommunityIcons name="stethoscope" size={56} color={colors['on-primary']} />
        </Animated.View>
      </Animated.View>
      {ORBIT.map((o, i) => (
        <Animated.View
          key={o.icon}
          entering={ZoomIn.delay(500 + i * 180).springify()}
          style={{ position: 'absolute', transform: [{ translateX: o.x }, { translateY: o.y }], width: 46, height: 46, borderRadius: 23, backgroundColor: colors.surface, alignItems: 'center', justifyContent: 'center', shadowColor: '#1E3A5F', shadowOpacity: 0.12, shadowRadius: 8, elevation: 3 }}
        >
          <MaterialCommunityIcons name={o.icon} size={24} color={colors[o.tone]} />
        </Animated.View>
      ))}
    </View>
  );
}

/** First screen when signed out: animated intro, then patient or doctor. */
export default function WelcomeScreen() {
  const { notice } = useAuth();
  const { colors } = useTheme();
  const [slide, setSlide] = useState(0);

  useEffect(() => {
    const t = setInterval(() => setSlide((s) => (s + 1) % SLIDES.length), 3500);
    return () => clearInterval(t);
  }, []);
  const s = SLIDES[slide] ?? SLIDES[0];

  return (
    <Screen contentContainerClassName="flex-grow justify-center gap-6 p-6">
      <Hero />

      <View style={{ minHeight: 96 }} className="items-center gap-2">
        <Animated.View key={slide} entering={FadeIn.duration(500)} exiting={FadeOut.duration(300)} className="items-center gap-2">
          <AppText variant="title" className="text-center">
            {s?.title}
          </AppText>
          <AppText variant="caption" className="text-center">
            {s?.text}
          </AppText>
        </Animated.View>
      </View>
      <View className="flex-row justify-center gap-2">
        {SLIDES.map((_, i) => (
          <View key={i} style={{ width: i === slide ? 22 : 8, height: 8, borderRadius: 4, backgroundColor: i === slide ? colors.primary : colors.border }} />
        ))}
      </View>

      {notice && <ErrorBanner message={notice} />}

      <Animated.View entering={FadeInDown.delay(900).duration(500)} className="gap-3">
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/register-patient')}
          className="min-h-14 flex-row items-center justify-center gap-2 rounded-2xl bg-primary px-5 active:opacity-80"
        >
          <MaterialCommunityIcons name="account-heart-outline" size={22} color={colors['on-primary']} />
          <AppText className="text-base font-semibold text-primary-foreground">Pasiyent kimi başla</AppText>
        </Pressable>
        <Pressable
          accessibilityRole="button"
          onPress={() => router.push('/register-doctor')}
          className="min-h-14 flex-row items-center justify-center gap-2 rounded-2xl bg-primary-soft px-5 active:opacity-80"
        >
          <MaterialCommunityIcons name="stethoscope" size={22} color={colors.primary} />
          <AppText className="text-base font-semibold text-primary">Həkiməm</AppText>
        </Pressable>
      </Animated.View>

      <Animated.View entering={FadeIn.delay(1300)}>
        <Link href="/login" className="text-center text-base font-semibold text-primary">
          Artıq hesabım var, daxil ol
        </Link>
      </Animated.View>

      {__DEV__ ? (
        <Pressable
          accessibilityRole="button"
          onPress={() => void resetOnboarding().then(() => router.replace('/onboarding'))}
          style={{ minHeight: 48, alignItems: 'center', justifyContent: 'center' }}
        >
          <AppText variant="caption">{t('debug.resetOnboarding')}</AppText>
        </Pressable>
      ) : null}
    </Screen>
  );
}
