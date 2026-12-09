import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useEffect, useState, type ReactNode } from 'react';
import { Linking, Pressable, StyleSheet, View } from 'react-native';
import Animated, { ZoomIn } from 'react-native-reanimated';
import type { IconName } from '../../components/charts';
import { loadNotifications } from '../../lib/notifications';
import { t, type MessageKey } from '../../i18n';
import { track } from '../analytics';
import { paywall, socialProof } from '../config';
import { CONDITION_OPTIONS } from '../options';
import { recommendedSpecialties, specialtyLabel } from '../specialties';
import { flushOnboarding, updateOnboarding } from '../state';
import { ob } from '../theme';
import { FadeItem, MascotSlot, OnboardingScaffold, OText, PrimaryButton } from '../ui';
import { styles as introStyles } from './IntroSteps';
import type { StepProps } from './types';

function Card({ children, label }: { children: ReactNode; label?: string }) {
  return (
    <View style={styles.card} accessible={label !== undefined} accessibilityLabel={label}>
      {children}
    </View>
  );
}

/** Rendered only when config has real content (the step is skipped otherwise). */
export function SocialProofStep({ progress, next }: StepProps) {
  return (
    <OnboardingScaffold progress={progress} footer={<PrimaryButton title={t('common.continue')} onPress={next} />}>
      <FadeItem index={0}>
        <OText variant="title" accessibilityRole="header">
          {t('social.title')}
        </OText>
      </FadeItem>
      {socialProof.testimonials.map((r, i) => (
        <FadeItem key={`r${i}`} index={i + 1}>
          <Card>
            <OText>“{r.quote}”</OText>
            <OText variant="muted">— {r.author}</OText>
          </Card>
        </FadeItem>
      ))}
      {socialProof.stats.map((s, i) => (
        <FadeItem key={`s${i}`} index={socialProof.testimonials.length + i + 1}>
          <Card label={`${s.value} ${s.label}`}>
            <OText style={{ color: ob.accent, fontSize: 32, fontWeight: '700' }}>{s.value}</OText>
            <OText variant="muted">{s.label}</OText>
          </Card>
        </FadeItem>
      ))}
    </OnboardingScaffold>
  );
}

export function NotificationsStep({ progress, next }: StepProps) {
  const [busy, setBusy] = useState(false);
  const enable = async () => {
    setBusy(true);
    let result: 'granted' | 'denied' = 'denied';
    try {
      const Notifications = await loadNotifications();
      if (Notifications) result = (await Notifications.requestPermissionsAsync()).granted ? 'granted' : 'denied';
    } catch {
      // permission API unavailable: treat as not granted
    }
    void updateOnboarding({ notifications: result });
    track('onboarding_answer', { step: 'notifications', value: result });
    setBusy(false);
    next();
  };
  const later = () => {
    void updateOnboarding({ notifications: 'skipped' });
    track('onboarding_answer', { step: 'notifications', value: 'skipped' });
    next();
  };
  return (
    <OnboardingScaffold
      progress={progress}
      footer={
        <>
          <PrimaryButton title={t('notifications.enable')} onPress={() => void enable()} disabled={busy} />
          <PrimaryButton title={t('notifications.later')} variant="link" onPress={later} />
        </>
      }
    >
      <View style={{ flex: 1, justifyContent: 'center', gap: 16 }}>
        <FadeItem index={0}>
          <MascotSlot pose="bell" size={140} />
        </FadeItem>
        <FadeItem index={1}>
          <OText variant="title" style={{ textAlign: 'center' }} accessibilityRole="header">
            {t('notifications.title')}
          </OText>
        </FadeItem>
        <FadeItem index={2}>
          <OText variant="muted" style={{ textAlign: 'center' }}>
            {t('notifications.subtitle')}
          </OText>
        </FadeItem>
      </View>
    </OnboardingScaffold>
  );
}

// Non-linear progress over ~8 s: [time fraction, percent] keyframes, linear in between.
const DURATION_MS = 8000;
const KEYFRAMES: readonly (readonly [number, number])[] = [
  [0, 0],
  [0.12, 18],
  [0.3, 31],
  [0.45, 56],
  [0.62, 64],
  [0.8, 86],
  [0.92, 94],
  [1, 100],
];
function percentAt(fraction: number): number {
  for (let i = 1; i < KEYFRAMES.length; i++) {
    const [t1, p1] = KEYFRAMES[i]!;
    const [t0, p0] = KEYFRAMES[i - 1]!;
    if (fraction <= t1) return Math.round(p0 + ((p1 - p0) * (fraction - t0)) / (t1 - t0));
  }
  return 100;
}
const SUBTITLES: readonly [number, MessageKey][] = [
  [0, 'preparing.sub1'],
  [35, 'preparing.sub2'],
  [75, 'preparing.sub3'],
  [100, 'preparing.sub4'],
];

export function PreparingStep({ state, progress, next }: StepProps) {
  const [percent, setPercent] = useState(0);
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    // Real work in parallel with the animation: every answer must reach storage.
    // (Server sync happens after registration, when there is an account to write to.)
    let alive = true;
    void flushOnboarding().then(() => alive && setSaved(true));
    const start = Date.now();
    const timer = setInterval(() => {
      const p = percentAt(Math.min(1, (Date.now() - start) / DURATION_MS));
      setPercent(p);
      if (p >= 100) clearInterval(timer);
    }, 80);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, []);

  // A task is ticked only when its time has come AND its real work is done.
  const tasks: { key: MessageKey; done: boolean }[] = [
    { key: 'preparing.task1', done: percent >= 25 && saved },
    { key: 'preparing.task2', done: percent >= 50 && saved },
    { key: state.notifications === 'granted' ? 'preparing.task3on' : 'preparing.task3off', done: percent >= 75 },
    { key: 'preparing.task4', done: percent >= 100 && saved },
  ];
  const finished = tasks.every((task) => task.done);
  const subtitle = [...SUBTITLES].reverse().find(([at]) => percent >= at)?.[1] ?? 'preparing.sub1';

  return (
    <OnboardingScaffold progress={progress} footer={<PrimaryButton title={t('common.continue')} onPress={next} disabled={!finished} />}>
      <View style={{ alignItems: 'center', gap: 8, paddingTop: 16 }}>
        <OText variant="big" accessibilityLabel={t('preparing.percentLabel', { n: percent })} accessibilityLiveRegion="polite">
          {percent}%
        </OText>
        <OText variant="title" style={{ textAlign: 'center' }} accessibilityRole="header">
          {t('preparing.title')}
        </OText>
        <View style={[styles.track, { alignSelf: 'stretch' }]} accessibilityRole="progressbar" accessibilityValue={{ min: 0, max: 100, now: percent }}>
          <View style={[styles.fill, { width: `${percent}%` }]} />
        </View>
        <OText variant="muted">{t(subtitle)}</OText>
      </View>
      <Card>
        <OText style={{ fontWeight: '700' }}>{t('preparing.card')}</OText>
        {tasks.map((task) => (
          <View
            key={task.key}
            style={styles.taskRow}
            accessible
            accessibilityLabel={`${t(task.key)}, ${t(task.done ? 'preparing.done' : 'preparing.pending')}`}
          >
            {task.done ? (
              <Animated.View entering={ZoomIn.duration(250)}>
                <MaterialCommunityIcons name="check-circle" size={22} color={ob.success} />
              </Animated.View>
            ) : (
              <MaterialCommunityIcons name="circle-outline" size={22} color={ob.border} />
            )}
            <OText style={{ flex: 1, color: task.done ? ob.text : ob.muted }}>{t(task.key)}</OText>
          </View>
        ))}
      </Card>
    </OnboardingScaffold>
  );
}

export function SummaryStep({ state, progress, next }: StepProps) {
  const conditions = state.conditions.filter((c) => c !== 'none');
  const specialties = recommendedSpecialties(conditions);
  return (
    <OnboardingScaffold
      progress={progress}
      footer={
        <>
          <OText variant="caption" style={{ textAlign: 'center' }}>
            {t('summary.disclaimer')}
          </OText>
          <PrimaryButton title={t('summary.cta')} onPress={next} />
        </>
      }
    >
      <FadeItem index={0}>
        <MascotSlot pose="celebrate" size={88} />
        <OText variant="title" style={{ textAlign: 'center' }} accessibilityRole="header">
          {t('summary.title')}
        </OText>
      </FadeItem>
      <FadeItem index={1}>
        <Card>
          <CardTitle icon="clipboard-pulse-outline" text={t('summary.conditions')} />
          {conditions.length === 0 ? (
            <OText variant="muted">{t('summary.noConditions')}</OText>
          ) : (
            <View style={styles.badges}>
              {conditions.map((c) => {
                const opt = CONDITION_OPTIONS.find((o) => o.id === c);
                return opt ? <Badge key={c} text={t(opt.label)} /> : null;
              })}
            </View>
          )}
        </Card>
      </FadeItem>
      <FadeItem index={2}>
        <Card>
          <CardTitle icon="doctor" text={t('summary.specialties')} />
          {specialties.length === 0 ? (
            <OText variant="muted">{t('summary.specialtiesNone')}</OText>
          ) : (
            <>
              <View style={styles.badges}>
                {specialties.map((s) => (
                  <Badge key={s} text={t(specialtyLabel(s))} />
                ))}
              </View>
              <OText variant="caption">{t('summary.specialtiesNote')}</OText>
            </>
          )}
        </Card>
      </FadeItem>
      <FadeItem index={3}>
        <Card>
          {/* No number here: fluid targets come only from approved rules or the doctor (fluid.v2). */}
          <CardTitle icon="water-outline" text={t('summary.fluid')} />
          <OText variant="muted">{t('summary.fluidText')}</OText>
        </Card>
      </FadeItem>
      <FadeItem index={4}>
        <Card>
          <CardTitle icon="flag-checkered" text={t('summary.firstTask')} />
          <OText>{t('summary.firstTaskText')}</OText>
        </Card>
      </FadeItem>
    </OnboardingScaffold>
  );
}

export function FirstTaskStep({ progress, next, finish, state }: StepProps) {
  const choose = (task: 'doctor' | 'labs') => {
    void updateOnboarding({ firstTask: task });
    track('onboarding_answer', { step: 'first-task', value: task });
    next();
  };
  const skip = () => {
    track('onboarding_answer', { step: 'first-task', value: 'skip' });
    void updateOnboarding({ firstTask: null });
    finish('/welcome');
  };
  const tasks: { id: 'doctor' | 'labs'; icon: IconName; title: MessageKey; text: MessageKey }[] = [
    { id: 'doctor', icon: 'stethoscope', title: 'firstTask.doctor', text: 'firstTask.doctorText' },
    { id: 'labs', icon: 'flask-outline', title: 'firstTask.labs', text: 'firstTask.labsText' },
  ];
  return (
    <OnboardingScaffold progress={progress} footer={<PrimaryButton title={t('firstTask.skip')} variant="link" onPress={skip} />}>
      <FadeItem index={0}>
        <OText variant="title" accessibilityRole="header">
          {t('firstTask.title')}
        </OText>
      </FadeItem>
      {tasks.map((task, i) => (
        <FadeItem key={task.id} index={i + 1}>
          <Pressable
            onPress={() => choose(task.id)}
            accessibilityRole="button"
            accessibilityLabel={`${t(task.title)}. ${t(task.text)}`}
            accessibilityHint={t('firstTask.afterSignup')}
            style={({ pressed }) => [styles.card, state.firstTask === task.id && styles.cardOn, { opacity: pressed ? 0.85 : 1 }]}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12 }}>
              <View style={styles.iconBox}>
                <MaterialCommunityIcons name={task.icon} size={26} color={ob.accent} />
              </View>
              <View style={{ flex: 1 }}>
                <OText style={{ fontWeight: '700', fontSize: 18 }}>{t(task.title)}</OText>
                <OText variant="muted">{t(task.text)}</OText>
              </View>
              <MaterialCommunityIcons name="chevron-right" size={24} color={ob.muted} />
            </View>
          </Pressable>
        </FadeItem>
      ))}
      <OText variant="caption" style={{ textAlign: 'center' }}>
        {t('firstTask.afterSignup')}
      </OText>
    </OnboardingScaffold>
  );
}

/** Behind features.paywall (default off). No purchase logic yet. */
export function PaywallStep({ progress, next }: StepProps) {
  const open = (url: string | null) => {
    if (url) void Linking.openURL(url);
  };
  return (
    <OnboardingScaffold
      progress={progress}
      footer={
        <>
          <PrimaryButton title={t('common.continue')} onPress={next} />
          <View style={{ flexDirection: 'row', justifyContent: 'center', gap: 4 }}>
            {/* TODO: restore purchases once billing exists. */}
            <PrimaryButton title={t('paywall.restore')} variant="link" onPress={() => track('paywall_restore')} />
            {paywall.termsUrl ? <PrimaryButton title={t('paywall.terms')} variant="link" onPress={() => open(paywall.termsUrl)} /> : null}
            {paywall.privacyUrl ? <PrimaryButton title={t('paywall.privacy')} variant="link" onPress={() => open(paywall.privacyUrl)} /> : null}
          </View>
        </>
      }
    >
      <OText variant="title" accessibilityRole="header">
        {t('paywall.title')}
      </OText>
      {paywall.benefits.map((b, i) => (
        <FadeItem key={b} index={i}>
          <View style={introStyles.listCard}>
            <MaterialCommunityIcons name="check-circle" size={24} color={ob.success} />
            <OText style={{ flex: 1 }}>{b}</OText>
          </View>
        </FadeItem>
      ))}
      {paywall.yearlyPrice ? (
        <View style={[styles.card, styles.cardOn]}>
          <OText style={{ fontWeight: '700' }}>{t('paywall.yearly')}</OText>
          <OText style={{ color: ob.accent, fontSize: 24, fontWeight: '700' }}>{paywall.yearlyPrice}</OText>
        </View>
      ) : null}
    </OnboardingScaffold>
  );
}

function CardTitle({ icon, text }: { icon: IconName; text: string }) {
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
      <MaterialCommunityIcons name={icon} size={20} color={ob.accent} />
      <OText style={{ fontWeight: '700' }}>{text}</OText>
    </View>
  );
}

function Badge({ text }: { text: string }) {
  return (
    <View style={styles.badge}>
      <OText style={{ color: ob.accent, fontSize: 14, fontWeight: '600' }}>{text}</OText>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { gap: 8, padding: 16, borderRadius: ob.radius, borderWidth: 1, borderColor: ob.border, backgroundColor: ob.card },
  cardOn: { borderColor: ob.accent, backgroundColor: ob.accentSoft },
  track: { height: 6, borderRadius: 3, backgroundColor: ob.border, overflow: 'hidden', marginTop: 8 },
  fill: { height: 6, borderRadius: 3, backgroundColor: ob.accent },
  taskRow: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 32 },
  badges: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  badge: { paddingHorizontal: 12, paddingVertical: 6, borderRadius: 999, backgroundColor: ob.accentSoft, borderWidth: 1, borderColor: ob.accent },
  iconBox: { width: 48, height: 48, borderRadius: 12, backgroundColor: ob.bg, alignItems: 'center', justifyContent: 'center' },
});
