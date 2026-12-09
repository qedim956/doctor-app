import type { LabType } from '@clinic/domain';

export const LAB_LABELS: Record<LabType, string> = {
  creatinine: 'Kreatinin',
  potassium: 'Kalium',
  phosphorus: 'Fosfor',
  albumin: 'Albumin',
  urea: 'Sidik cövhəri (urea)',
  sodium: 'Natrium',
  calcium: 'Kalsium',
  bicarbonate: 'Bikarbonat',
  hemoglobin: 'Hemoqlobin',
  hba1c: 'HbA1c',
  fasting_glucose: 'Ac qanda qlükoza',
  uacr: 'Sidikdə albumin/kreatinin (UACR)',
  uric_acid: 'Sidik turşusu (qanda)',
  pth: 'PTH',
  wbc: 'Leykositlər',
  platelets: 'Trombositlər',
  neutrophils: 'Neytrofillər',
  lymphocytes: 'Limfositlər',
};
