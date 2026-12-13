import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { availableLanguages, t, type MessageKey } from '../../i18n';
import { useI18n } from '../../i18n/I18nProvider';
import { ob } from '../theme';
import { FadeItem, MascotSlot, OnboardingScaffold, OText, PrimaryButton } from '../ui';
import type { StepProps } from './types';

export function WelcomeStep({ next, finish }: StepProps) {
  const { locale, setLocale } = useI18n();
  const nextLocale = availableLanguages[(availableLanguages.indexOf(locale) + 1) % availableLanguages.length] ?? 'az';
  const languagePill = (
    <View style={{ alignItems: 'flex-end' }}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={t('common.languageAz')}
        accessibilityHint={t('common.languageHint')}
        onPress={() => void setLocale(nextLocale)}
        style={styles.pill}
      >
        <MaterialCommunityIcons name="translate" size={16} color={ob.muted} />
        <OText style={{ fontWeight: '600' }}>{t('common.languageAz')}</OText>
      </Pressable>
    </View>
  );
  return (
    <OnboardingScaffold
      header={languagePill}
      footer={
        <>
          <PrimaryButton title={t('welcome.start')} onPress={next} />
          <PrimaryButton title={t('welcome.login')} variant="dark" onPress={() => finish('/login')} />
        </>
      }
    >
      <FadeItem index={0}>
        <MascotSlot pose="wave" size={96} />
      </FadeItem>
      <FadeItem index={1}>
        {/* Placeholder for the app screenshot in a phone frame. */}
        <View accessible accessibilityRole="image" accessibilityLabel={t('welcome.mockup')} style={styles.phone}>
          <View style={styles.notch} />
          <View style={[styles.mockBar, { width: '60%' }]} />
          <View style={[styles.mockBar, { width: '85%' }]} />
          <View style={[styles.mockBar, { width: '40%' }]} />
        </View>
      </FadeItem>
      <FadeItem index={2}>
        <OText variant="title" style={{ textAlign: 'center' }} accessibilityRole="header">
          {t('welcome.title')}
        </OText>
      </FadeItem>
      <FadeItem index={3}>
        <OText variant="muted" style={{ textAlign: 'center' }}>
          {t('welcome.subtitle')}
        </OText>
      </FadeItem>
    </OnboardingScaffold>
  );
}

const PROBLEMS: MessageKey[] = ['problem.p1', 'problem.p2', 'problem.p3', 'problem.p4', 'problem.p5'];

export function ProblemStep({ progress, next, finish }: StepProps) {
  const [shown, setShown] = useState(0);
  useEffect(() => {
    if (shown >= PROBLEMS.length) return;
    const timer = setTimeout(() => setShown((n) => n + 1), 600);
    return () => clearTimeout(timer);
  }, [shown]);
  const allShown = shown >= PROBLEMS.length;

  return (
    <OnboardingScaffold
      progress={progress}
      footer={
        <>
          <PrimaryButton title={t('common.continue')} onPress={next} disabled={!allShown} />
          <PrimaryButton title={t('common.haveAccount')} variant="link" onPress={() => finish('/login')} />
        </>
      }
    >
      <FadeItem index={0}>
        <OText variant="title" accessibilityRole="header">
          {t('problem.title')}
        </OText>
      </FadeItem>
      {PROBLEMS.slice(0, shown).map((key) => (
        <Animated.View key={key} entering={FadeInDown.duration(300)} style={styles.listCard} accessible accessibilityLabel={t(key)}>
          <MaterialCommunityIcons name="close-circle" size={24} color={ob.danger} />
          <OText style={{ flex: 1 }}>{t(key)}</OText>
        </Animated.View>
      ))}
    </OnboardingScaffold>
  );
}

export function EmpathyStep({ progress, next }: StepProps) {
  return (
    <OnboardingScaffold progress={progress} footer={<PrimaryButton title={t('empathy.cta')} onPress={next} />}>
      <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
        <FadeItem index={0}>
          <MascotSlot pose="comfort" size={140} />
        </FadeItem>
        <FadeItem index={1}>
          <OText variant="title" style={{ textAlign: 'center' }} accessibilityRole="header">
            {t('empathy.title')}
          </OText>
        </FadeItem>
        <FadeItem index={2}>
          <OText variant="muted" style={{ textAlign: 'center' }}>
            {t('empathy.subtitle')}
          </OText>
        </FadeItem>
      </View>
    </OnboardingScaffold>
  );
}

const BENEFITS: MessageKey[] = ['intro.i1', 'intro.i2', 'intro.i3'];

export function MeetStep({ progress, next }: StepProps) {
  return (
    <OnboardingScaffold progress={progress} footer={<PrimaryButton title={t('intro.cta')} onPress={next} />}>
      <FadeItem index={0}>
        <MascotSlot pose="think" size={96} />
      </FadeItem>
      <FadeItem index={1}>
        <OText variant="title" accessibilityRole="header">
          {t('intro.title')}
        </OText>
      </FadeItem>
      {BENEFITS.map((key, i) => (
        <FadeItem key={key} index={i + 2}>
          <View style={styles.listCard} accessible accessibilityLabel={t(key)}>
            <MaterialCommunityIcons name="check-circle" size={24} color={ob.success} />
            <OText style={{ flex: 1 }}>{t(key)}</OText>
          </View>
        </FadeItem>
      ))}
    </OnboardingScaffold>
  );
}

export const styles = StyleSheet.create({
  pill: {
    minHeight: ob.touch,
    minWidth: ob.touch,
    paddingHorizontal: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: ob.border,
    backgroundColor: ob.card,
  },
  phone: {
    alignSelf: 'center',
    width: 170,
    height: 240,
    borderRadius: 28,
    borderWidth: 6,
    borderColor: ob.border,
    backgroundColor: ob.card,
    padding: 16,
    gap: 10,
  },
  notch: { alignSelf: 'center', width: 50, height: 6, borderRadius: 3, backgroundColor: ob.border, marginBottom: 12 },
  mockBar: { height: 14, borderRadius: 7, backgroundColor: ob.accentSoft },
  listCard: {
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: ob.radius,
    borderWidth: 1,
    borderColor: ob.border,
    backgroundColor: ob.card,
  },
});
