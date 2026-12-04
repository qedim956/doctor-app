import type { ComponentType } from 'react';
import type { StepId } from '../steps';
import { ConditionsStep, GoalsStep, SourceStep } from './ChoiceSteps';
import { FirstTaskStep, NotificationsStep, PaywallStep, PreparingStep, SocialProofStep, SummaryStep } from './FinalSteps';
import { EmpathyStep, MeetStep, ProblemStep, WelcomeStep } from './IntroSteps';
import { AgeStep, HeightStep, WeightStep } from './MeasureSteps';
import type { StepProps } from './types';

export type { StepProps } from './types';

export const STEP_SCREENS: Record<StepId, ComponentType<StepProps>> = {
  welcome: WelcomeStep,
  problem: ProblemStep,
  empathy: EmpathyStep,
  intro: MeetStep,
  source: SourceStep,
  goals: GoalsStep,
  conditions: ConditionsStep,
  age: AgeStep,
  weight: WeightStep,
  height: HeightStep,
  social: SocialProofStep,
  notifications: NotificationsStep,
  preparing: PreparingStep,
  summary: SummaryStep,
  'first-task': FirstTaskStep,
  paywall: PaywallStep,
};
