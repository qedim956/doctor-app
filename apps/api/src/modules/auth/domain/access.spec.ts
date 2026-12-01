import { canAccessPatient } from './access.js';

const ME = '737a2711-a82e-4414-ae6c-abfcc1f95d44';
const OTHER = '11111111-1111-4111-8111-111111111111';

describe('canAccessPatient (CLAUDE.md §5)', () => {
  const patient = { role: 'patient' as const, patientId: ME };
  const doctor = { role: 'doctor' as const, patientId: null };

  it('a patient only their own record, whatever the link says', () => {
    expect(canAccessPatient(patient, ME, false)).toBe(true);
    expect(canAccessPatient(patient, OTHER, true)).toBe(false);
  });

  it('a doctor only with an active link', () => {
    expect(canAccessPatient(doctor, OTHER, true)).toBe(true);
    expect(canAccessPatient(doctor, OTHER, false)).toBe(false);
  });
});
