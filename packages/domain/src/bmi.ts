import { msg } from './text.js';
export function calcBmi(weightKg: number, heightCm: number): number {
  if (weightKg <= 0 || heightCm <= 0) {
    throw new RangeError("Weight and height must be positive");
  }
  const heightM = heightCm / 100;
  return weightKg / (heightM * heightM);
}

/**
 * WHO adult BMI classification (kg/m²). Standard international categories, used as the
 * clinical owner's main indicator (2026-12-03; overweight = BMI ≥ 25). Lower bounds inclusive.
 */
export const BMI_CATEGORIES = [
  { key: 'underweight', label: 'Çəki çatışmazlığı', from: 0 },
  { key: 'normal', label: 'Normal çəki', from: 18.5 },
  { key: 'overweight', label: 'Artıq çəki', from: 25 },
  { key: 'obesity_1', label: 'Piylənmə, I dərəcə', from: 30 },
  { key: 'obesity_2', label: 'Piylənmə, II dərəcə', from: 35 },
  { key: 'obesity_3', label: 'Piylənmə, III dərəcə', from: 40 },
] as const;
export type BmiCategoryKey = (typeof BMI_CATEGORIES)[number]['key'];

/** The WHO normal range, shown to the patient as the reference. */
export const BMI_NORMAL_RANGE = { from: 18.5, to: 24.9 } as const;
export const BMI_SOURCE = msg('bmi_source');

export function bmiCategory(bmi: number): (typeof BMI_CATEGORIES)[number] {
  let found: (typeof BMI_CATEGORIES)[number] = BMI_CATEGORIES[0];
  for (const c of BMI_CATEGORIES) if (bmi >= c.from) found = c;
  return found;
}
