export const LAB_TYPES = [
  'creatinine',
  'potassium',
  'phosphorus',
  'albumin',
  'urea',
  'sodium',
  'calcium',
  'bicarbonate',
  'hemoglobin',
  'hba1c',
  'fasting_glucose',
  'uacr',
  // Urine protein/creatinine ratio (owner 2026-12-19: GN proteinuria from PCR, not 24-h urine)
  'pcr',
  // Lipid profile (transplant reminders, owner 2026-12-19)
  'total_cholesterol',
  'ldl_cholesterol',
  'hdl_cholesterol',
  'triglycerides',
  'uric_acid',
  'pth',
  // Complete blood count (owner, 2026-12-03: asked for transplant patients)
  'wbc',
  'platelets',
  'neutrophils',
  'lymphocytes',
] as const;
export type LabType = (typeof LAB_TYPES)[number];

/**
 * Who entered a lab result (CLAUDE.md §6). Set by the server from the user's role, never
 * by the client. `imported_report` is reserved for report import (OCR, P2).
 */
export const LAB_SOURCES = ['manual_entry', 'clinician_entry', 'imported_report'] as const;
export type LabSource = (typeof LAB_SOURCES)[number];

export type LabVerificationStatus = 'verified' | 'unverified';

type UnitConfig = {
  canonical: string;                  // standart vahid (DB-də hesablama üçün)
  factors: Record<string, number>;    // vahid → standarta vurma əmsalı
};

/**
 * Unit conversion factors (chemistry, not clinical rules). mg/dL → mmol/L factors are
 * 10 / molar mass (g/mol): urea 60.06, calcium 40.08, glucose 180.16, phosphorus 30.97.
 * Monovalent ions: mEq/L = mmol/L. CLAUDE.md §6: conversion only through tested functions.
 */
export const LAB_UNITS: Record<LabType, UnitConfig> = {
  creatinine:      { canonical: 'umol/L', factors: { 'umol/L': 1, 'mg/dL': 88.4 } },
  potassium:       { canonical: 'mmol/L', factors: { 'mmol/L': 1 } },
  phosphorus:      { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mg/dL': 0.3229 } },
  albumin:         { canonical: 'g/L',    factors: { 'g/L': 1, 'g/dL': 10 } },
  urea:            { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mg/dL': 0.1665 } }, // urea, not BUN
  sodium:          { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mEq/L': 1 } },
  calcium:         { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mg/dL': 0.2495 } }, // total calcium
  bicarbonate:     { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mEq/L': 1 } },
  hemoglobin:      { canonical: 'g/L',    factors: { 'g/L': 1, 'g/dL': 10 } },
  // NGSP %. IFCC mmol/mol needs an affine formula (% = 0.0915 × mmol/mol + 2.15): not a factor, so not offered yet.
  hba1c:           { canonical: '%',      factors: { '%': 1 } },
  fasting_glucose: { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mg/dL': 0.05551 } },
  // Urine albumin/creatinine ratio: 1 mg/mmol = 8.84 mg/g (creatinine 113.12 g/mol).
  uacr:            { canonical: 'mg/g',   factors: { 'mg/g': 1, 'mg/mmol': 8.84 } },
  // Urine protein/creatinine ratio: 1 mg/mmol = 8.84 mg/g; 1 g/g = 1000 mg/g.
  pcr:             { canonical: 'mg/g',   factors: { 'mg/g': 1, 'mg/mmol': 8.84, 'g/g': 1000 } },
  // Cholesterol 386.65 g/mol: 1 mg/dL = 0.02586 mmol/L. Triglycerides (as triolein, 885.4 g/mol): 1 mg/dL = 0.01129 mmol/L.
  total_cholesterol: { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mg/dL': 0.02586 } },
  ldl_cholesterol: { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mg/dL': 0.02586 } },
  hdl_cholesterol: { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mg/dL': 0.02586 } },
  triglycerides:   { canonical: 'mmol/L', factors: { 'mmol/L': 1, 'mg/dL': 0.01129 } },
  uric_acid:       { canonical: 'umol/L', factors: { 'umol/L': 1, 'mg/dL': 59.48 } }, // serum; 168.11 g/mol
  // Intact PTH(1-84), 9425 g/mol: 1 pmol/L = 9.425 pg/mL.
  pth:             { canonical: 'pg/mL',  factors: { 'pg/mL': 1, 'pmol/L': 9.425 } },
  // Counts: 10^9/L = 10^3/µL. Differential percentages (%) need the WBC to convert: not offered.
  wbc:             { canonical: '10^9/L', factors: { '10^9/L': 1, '10^3/uL': 1 } },
  platelets:       { canonical: '10^9/L', factors: { '10^9/L': 1, '10^3/uL': 1 } },
  neutrophils:     { canonical: '10^9/L', factors: { '10^9/L': 1, '10^3/uL': 1 } },
  lymphocytes:     { canonical: '10^9/L', factors: { '10^9/L': 1, '10^3/uL': 1 } },
};

export function toCanonical(type: LabType, value: number, unit: string): number {
  if (!Number.isFinite(value) || value <= 0) {
    throw new RangeError(`Invalid value: ${value}. Value must be positive and finite.`);
  }

  const factor = LAB_UNITS[type].factors[unit];
  if (factor === undefined) {
    throw new RangeError(
      `Invalid unit: ${unit}. Accepted units are: ${Object.keys(LAB_UNITS[type].factors).join(', ')}`,
    );
  }
  return value * factor;
}