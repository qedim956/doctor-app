import type { MessageKey } from '../i18n';
import type { ConditionId } from './options';

export type SpecialtyId = 'endocrinologist' | 'nephrologist' | 'cardiologist' | 'pulmonologist';

// TODO(K21): condition → specialty mapping awaits approval by the clinical owner.
// Onboarding conditions are self-reported interests, not clinical diagnoses (intake v5 stays the source).
const SPECIALTY_BY_CONDITION: Record<ConditionId, SpecialtyId | null> = {
  diabetes: 'endocrinologist',
  hypertension: 'cardiologist',
  heart: 'cardiologist',
  asthma: 'pulmonologist',
  thyroid: 'endocrinologist',
  kidney: 'nephrologist',
  none: null,
};

export function recommendedSpecialties(conditions: readonly ConditionId[]): SpecialtyId[] {
  const out: SpecialtyId[] = [];
  for (const c of conditions) {
    const s = SPECIALTY_BY_CONDITION[c];
    if (s && !out.includes(s)) out.push(s);
  }
  return out;
}

export const specialtyLabel = (id: SpecialtyId): MessageKey => `specialty.${id}`;
