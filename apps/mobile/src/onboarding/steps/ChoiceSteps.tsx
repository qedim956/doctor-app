import { useState } from 'react';
import { t } from '../../i18n';
import { track } from '../analytics';
import { CONDITION_OPTIONS, GOAL_OPTIONS, SOURCE_OPTIONS, toggleCondition, type ConditionId, type GoalId, type SourceId } from '../options';
import { updateOnboarding } from '../state';
import { ChoiceCard, FadeItem, OnboardingScaffold, OText, PrimaryButton } from '../ui';
import type { StepProps } from './types';

export function SourceStep({ state, progress, next }: StepProps) {
  const [value, setValue] = useState<SourceId | null>(state.source);
  const submit = () => {
    void updateOnboarding({ source: value });
    track('onboarding_answer', { step: 'source', value: value ?? '' });
    next();
  };
  return (
    <OnboardingScaffold progress={progress} footer={<PrimaryButton title={t('common.continue')} onPress={submit} disabled={!value} />}>
      <FadeItem index={0}>
        <OText variant="title" accessibilityRole="header">
          {t('source.title')}
        </OText>
      </FadeItem>
      {SOURCE_OPTIONS.map((o, i) => (
        <FadeItem key={o.id} index={i + 1}>
          <ChoiceCard label={t(o.label)} icon={o.icon} selected={value === o.id} onPress={() => setValue(o.id)} />
        </FadeItem>
      ))}
    </OnboardingScaffold>
  );
}

export function GoalsStep({ state, progress, next }: StepProps) {
  const [value, setValue] = useState<GoalId[]>(state.goals);
  const toggle = (id: GoalId) => setValue((v) => (v.includes(id) ? v.filter((x) => x !== id) : [...v, id]));
  const submit = () => {
    void updateOnboarding({ goals: value });
    track('onboarding_answer', { step: 'goals', value });
    next();
  };
  return (
    <OnboardingScaffold progress={progress} footer={<PrimaryButton title={t('common.continue')} onPress={submit} disabled={value.length === 0} />}>
      <FadeItem index={0}>
        <OText variant="title" accessibilityRole="header">
          {t('goals.title')}
        </OText>
        <OText variant="muted">{t('goals.hint')}</OText>
      </FadeItem>
      {GOAL_OPTIONS.map((o, i) => (
        <FadeItem key={o.id} index={i + 1}>
          <ChoiceCard multi label={t(o.label)} icon={o.icon} selected={value.includes(o.id)} onPress={() => toggle(o.id)} />
        </FadeItem>
      ))}
    </OnboardingScaffold>
  );
}

export function ConditionsStep({ state, progress, next }: StepProps) {
  const [value, setValue] = useState<ConditionId[]>(state.conditions);
  const submit = () => {
    void updateOnboarding({ conditions: value });
    // Health data: only the count leaves the device.
    track('onboarding_answer', { step: 'conditions', count: value.includes('none') ? 0 : value.length });
    next();
  };
  return (
    <OnboardingScaffold progress={progress} footer={<PrimaryButton title={t('common.continue')} onPress={submit} disabled={value.length === 0} />}>
      <FadeItem index={0}>
        <OText variant="title" accessibilityRole="header">
          {t('conditions.title')}
        </OText>
        <OText variant="muted">{t('conditions.hint')}</OText>
      </FadeItem>
      {CONDITION_OPTIONS.map((o, i) => (
        <FadeItem key={o.id} index={i + 1}>
          <ChoiceCard
            multi
            label={t(o.label)}
            icon={o.icon}
            selected={value.includes(o.id)}
            onPress={() => setValue((v) => toggleCondition(v, o.id))}
          />
        </FadeItem>
      ))}
    </OnboardingScaffold>
  );
}
