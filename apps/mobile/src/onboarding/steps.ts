import { features, hasSocialProof } from './config';

export const ALL_STEPS = [
  'welcome',
  'problem',
  'empathy',
  'intro',
  'source',
  'goals',
  'conditions',
  'age',
  'weight',
  'height',
  'social',
  'notifications',
  'preparing',
  'summary',
  'first-task',
  'paywall',
] as const;

export type StepId = (typeof ALL_STEPS)[number];

export function isStepId(value: unknown): value is StepId {
  return typeof value === 'string' && (ALL_STEPS as readonly string[]).includes(value);
}

/** Steps in order, minus the ones switched off by content or flags. */
export function activeSteps(): StepId[] {
  return ALL_STEPS.filter((s) => (s !== 'social' || hasSocialProof()) && (s !== 'paywall' || features.paywall));
}
