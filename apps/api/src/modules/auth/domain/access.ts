import type { UserRole } from '@clinic/domain';

/**
 * The one authorization rule for patient data (CLAUDE.md §5): a patient only themself,
 * a doctor only patients linked to them. `doctorLinked` comes from doctor_patient_links.
 */
export function canAccessPatient(
  subject: { role: UserRole; patientId: string | null },
  targetPatientId: string,
  doctorLinked: boolean,
): boolean {
  if (subject.role === 'patient') return subject.patientId === targetPatientId;
  if (subject.role === 'doctor') return doctorLinked;
  return false;
}
