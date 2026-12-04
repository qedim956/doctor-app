import type { IconName } from '../components/charts';
import type { MessageKey } from '../i18n';

export interface Option<Id extends string> {
  id: Id;
  label: MessageKey;
  icon: IconName;
}

export const SOURCE_OPTIONS = [
  { id: 'store', label: 'source.store', icon: 'storefront-outline' },
  { id: 'social', label: 'source.social', icon: 'instagram' },
  { id: 'google', label: 'source.google', icon: 'google' },
  { id: 'clinician', label: 'source.clinician', icon: 'doctor' },
  { id: 'friends', label: 'source.friends', icon: 'account-group-outline' },
  { id: 'other', label: 'source.other', icon: 'dots-horizontal' },
] as const satisfies readonly Option<string>[];

export const GOAL_OPTIONS = [
  { id: 'doctor', label: 'goals.doctor', icon: 'stethoscope' },
  { id: 'chronic', label: 'goals.chronic', icon: 'chart-line' },
  { id: 'labs', label: 'goals.labs', icon: 'flask-outline' },
  { id: 'meds', label: 'goals.meds', icon: 'pill' },
  { id: 'family', label: 'goals.family', icon: 'human-male-child' },
  { id: 'wellness', label: 'goals.wellness', icon: 'heart-pulse' },
] as const satisfies readonly Option<string>[];

export const CONDITION_OPTIONS = [
  { id: 'diabetes', label: 'conditions.diabetes', icon: 'needle' },
  { id: 'hypertension', label: 'conditions.hypertension', icon: 'gauge' },
  { id: 'heart', label: 'conditions.heart', icon: 'heart-outline' },
  { id: 'asthma', label: 'conditions.asthma', icon: 'lungs' },
  { id: 'thyroid', label: 'conditions.thyroid', icon: 'butterfly-outline' },
  { id: 'kidney', label: 'conditions.kidney', icon: 'water-outline' },
  { id: 'none', label: 'conditions.none', icon: 'close-circle-outline' },
] as const satisfies readonly Option<string>[];

export type SourceId = (typeof SOURCE_OPTIONS)[number]['id'];
export type GoalId = (typeof GOAL_OPTIONS)[number]['id'];
export type ConditionId = (typeof CONDITION_OPTIONS)[number]['id'];

/** "none" is exclusive: picking it clears the rest, picking anything else clears "none". */
export function toggleCondition(current: readonly ConditionId[], id: ConditionId): ConditionId[] {
  if (id === 'none') return current.includes('none') ? [] : ['none'];
  const rest = current.filter((c) => c !== 'none');
  return rest.includes(id) ? rest.filter((c) => c !== id) : [...rest, id];
}
