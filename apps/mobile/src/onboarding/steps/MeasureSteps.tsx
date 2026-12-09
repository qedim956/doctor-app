import MaterialCommunityIcons from '@expo/vector-icons/MaterialCommunityIcons';
import { useState, type ReactNode } from 'react';
import { Pressable, StyleSheet, TextInput, View } from 'react-native';
import { t } from '../../i18n';
import { track } from '../analytics';
import { updateOnboarding } from '../state';
import { ob } from '../theme';
import { FadeItem, OnboardingScaffold, OText, PrimaryButton } from '../ui';
import type { StepProps } from './types';

// Input plausibility limits (typing errors), not clinical thresholds.
export const LIMITS = {
  age: { min: 1, max: 110, adult: 18 },
  weightKg: { min: 20, max: 300 },
  heightCm: { min: 100, max: 250 },
} as const;
const LB_PER_KG = 2.20462;
const CM_PER_IN = 2.54;

/** "72,5" → 72.5; empty or invalid → null. */
function parseNumber(text: string): number | null {
  const n = Number(text.replace(',', '.').trim());
  return text.trim() !== '' && Number.isFinite(n) ? n : null;
}
const round1 = (n: number) => Math.round(n * 10) / 10;

function BigNumber({ value, onChange, unit, label, decimal = false, autoFocus = true }: {
  value: string;
  onChange: (v: string) => void;
  unit: string;
  label: string;
  decimal?: boolean;
  autoFocus?: boolean;
}) {
  return (
    <View style={styles.bigRow}>
      <TextInput
        value={value}
        onChangeText={(v) => onChange(v.replace(/[^0-9.,]/g, ''))}
        keyboardType={decimal ? 'decimal-pad' : 'number-pad'}
        autoFocus={autoFocus}
        maxLength={5}
        accessibilityLabel={label}
        maxFontSizeMultiplier={1.4}
        placeholder="0"
        placeholderTextColor={ob.disabledText}
        selectionColor={ob.accent}
        style={styles.bigInput}
      />
      <OText style={{ color: ob.muted, fontSize: 22 }}>{unit}</OText>
    </View>
  );
}

function UnitToggle<U extends string>({ units, value, onChange }: { units: readonly { id: U; label: string }[]; value: U; onChange: (u: U) => void }) {
  return (
    <View style={styles.toggle} accessibilityRole="radiogroup" accessibilityLabel={t('measure.unitToggle')}>
      {units.map((u) => {
        const on = u.id === value;
        return (
          <Pressable
            key={u.id}
            onPress={() => onChange(u.id)}
            accessibilityRole="radio"
            accessibilityState={{ checked: on }}
            style={[styles.toggleItem, on && { backgroundColor: ob.accent }]}
          >
            <OText style={{ color: on ? ob.onAccent : ob.muted, fontWeight: '700' }}>{u.label}</OText>
          </Pressable>
        );
      })}
    </View>
  );
}

function MeasureLayout({ title, progress, canContinue, onSubmit, error, children }: {
  title: string;
  progress: StepProps['progress'];
  canContinue: boolean;
  onSubmit: () => void;
  error: string | null;
  children: ReactNode;
}) {
  return (
    <OnboardingScaffold
      progress={progress}
      footer={
        <>
          <View style={styles.privacy} accessible>
            <MaterialCommunityIcons name="lock-outline" size={16} color={ob.muted} />
            <OText variant="caption">{t('common.privacy')}</OText>
          </View>
          <PrimaryButton title={t('common.continue')} onPress={onSubmit} disabled={!canContinue} />
        </>
      }
    >
      <FadeItem index={0}>
        <OText variant="title" accessibilityRole="header">
          {title}
        </OText>
      </FadeItem>
      <FadeItem index={1}>
        <View style={{ alignItems: 'center', gap: 16, paddingTop: 24 }}>{children}</View>
      </FadeItem>
      {error ? (
        <OText accessibilityLiveRegion="polite" accessibilityRole="alert" style={{ color: ob.danger, textAlign: 'center' }}>
          {error}
        </OText>
      ) : null}
    </OnboardingScaffold>
  );
}

export function AgeStep({ state, progress, next }: StepProps) {
  const [text, setText] = useState(state.ageYears === null ? '' : String(state.ageYears));
  const age = parseNumber(text);
  const inRange = age !== null && Number.isInteger(age) && age >= LIMITS.age.min && age <= LIMITS.age.max;
  const minor = inRange && age < LIMITS.age.adult;
  const error =
    text === '' ? null : !inRange ? t('age.error', { min: LIMITS.age.min, max: LIMITS.age.max }) : minor ? t('age.minor') : null;
  const submit = () => {
    if (!inRange || minor) return;
    void updateOnboarding({ ageYears: age });
    track('onboarding_answer', { step: 'age', answered: true });
    next();
  };
  return (
    <MeasureLayout title={t('age.title')} progress={progress} canContinue={inRange && !minor} onSubmit={submit} error={error}>
      <BigNumber value={text} onChange={setText} unit={t('age.unit')} label={t('age.title')} />
    </MeasureLayout>
  );
}

export function WeightStep({ state, progress, next }: StepProps) {
  const [unit, setUnit] = useState(state.weightUnit);
  const toText = (kg: number | null, u: 'kg' | 'lbs') => (kg === null ? '' : String(round1(u === 'kg' ? kg : kg * LB_PER_KG)));
  const [text, setText] = useState(toText(state.weightKg, state.weightUnit));
  const value = parseNumber(text);
  const kg = value === null ? null : unit === 'kg' ? value : value / LB_PER_KG;
  const valid = kg !== null && kg >= LIMITS.weightKg.min && kg <= LIMITS.weightKg.max;
  const bounds = unit === 'kg' ? LIMITS.weightKg : { min: Math.round(LIMITS.weightKg.min * LB_PER_KG), max: Math.round(LIMITS.weightKg.max * LB_PER_KG) };
  const switchUnit = (u: 'kg' | 'lbs') => {
    if (u === unit) return;
    setText(toText(kg, u));
    setUnit(u);
  };
  const submit = () => {
    if (!valid) return;
    void updateOnboarding({ weightKg: round1(kg), weightUnit: unit });
    track('onboarding_answer', { step: 'weight', answered: true, unit });
    next();
  };
  return (
    <MeasureLayout
      title={t('weight.title')}
      progress={progress}
      canContinue={valid}
      onSubmit={submit}
      error={text !== '' && !valid ? t('weight.error', { ...bounds, unit: t(unit === 'kg' ? 'weight.kg' : 'weight.lbs') }) : null}
    >
      <UnitToggle units={[{ id: 'kg', label: t('weight.kg') }, { id: 'lbs', label: t('weight.lbs') }]} value={unit} onChange={switchUnit} />
      <BigNumber value={text} onChange={setText} unit={t(unit === 'kg' ? 'weight.kg' : 'weight.lbs')} label={t('weight.title')} decimal />
    </MeasureLayout>
  );
}

export function HeightStep({ state, progress, next }: StepProps) {
  const [unit, setUnit] = useState(state.heightUnit);
  const fromCm = (cm: number | null) => {
    if (cm === null) return { cm: '', ft: '', inch: '' };
    const totalIn = Math.round(cm / CM_PER_IN);
    return { cm: String(Math.round(cm)), ft: String(Math.floor(totalIn / 12)), inch: String(totalIn % 12) };
  };
  const [fields, setFields] = useState(() => fromCm(state.heightCm));
  const ft = parseNumber(fields.ft);
  const inch = parseNumber(fields.inch) ?? 0;
  const cm = unit === 'cm' ? parseNumber(fields.cm) : ft === null ? null : (ft * 12 + inch) * CM_PER_IN;
  const valid = cm !== null && cm >= LIMITS.heightCm.min && cm <= LIMITS.heightCm.max;
  const touched = unit === 'cm' ? fields.cm !== '' : fields.ft !== '';
  const switchUnit = (u: 'cm' | 'ft') => {
    if (u === unit) return;
    setFields(fromCm(cm));
    setUnit(u);
  };
  const submit = () => {
    if (!valid) return;
    void updateOnboarding({ heightCm: Math.round(cm), heightUnit: unit });
    track('onboarding_answer', { step: 'height', answered: true, unit });
    next();
  };
  return (
    <MeasureLayout
      title={t('height.title')}
      progress={progress}
      canContinue={valid}
      onSubmit={submit}
      error={touched && !valid ? t('height.error', LIMITS.heightCm) : null}
    >
      <UnitToggle units={[{ id: 'cm', label: t('height.cm') }, { id: 'ft', label: t('height.ft') }]} value={unit} onChange={switchUnit} />
      {unit === 'cm' ? (
        <BigNumber value={fields.cm} onChange={(v) => setFields((f) => ({ ...f, cm: v }))} unit={t('height.cm')} label={t('height.title')} />
      ) : (
        <View style={{ flexDirection: 'row', gap: 16 }}>
          <BigNumber value={fields.ft} onChange={(v) => setFields((f) => ({ ...f, ft: v }))} unit={t('height.ft')} label={`${t('height.title')} (${t('height.ft')})`} />
          <BigNumber value={fields.inch} onChange={(v) => setFields((f) => ({ ...f, inch: v }))} unit={t('height.in')} label={`${t('height.title')} (${t('height.in')})`} autoFocus={false} />
        </View>
      )}
    </MeasureLayout>
  );
}

const styles = StyleSheet.create({
  bigRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  bigInput: {
    minWidth: 90,
    minHeight: 72,
    color: ob.text,
    fontSize: 56,
    fontWeight: '700',
    textAlign: 'center',
    borderBottomWidth: 2,
    borderBottomColor: ob.accent,
  },
  toggle: { flexDirection: 'row', padding: 4, borderRadius: ob.radius, backgroundColor: ob.card, borderWidth: 1, borderColor: ob.border },
  toggleItem: { minWidth: 72, minHeight: 48, borderRadius: 10, alignItems: 'center', justifyContent: 'center', paddingHorizontal: 16 },
  privacy: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 6 },
});
