import type { UserRole } from '@clinic/domain';

/** The one authorization rule for patient data: doctors see everyone, a patient only themself. */
export function canAccessPatient(
  subject: { role: UserRole; patientId: string | null },
  targetPatientId: string,
): boolean {
  return subject.role === 'doctor' || subject.patientId === targetPatientId;
}
