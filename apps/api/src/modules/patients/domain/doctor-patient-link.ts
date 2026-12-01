import { randomUUID } from 'node:crypto';

/**
 * How a doctor got access to a patient. `registered_by_doctor`: the doctor created the
 * record. `patient_request`: the patient asked and the doctor accepted (consent).
 * `migration_backfill`: records from before access control (dev data only).
 */
export const DOCTOR_PATIENT_LINK_SOURCES = ['registered_by_doctor', 'migration_backfill', 'patient_request'] as const;
export type DoctorPatientLinkSource = (typeof DOCTOR_PATIENT_LINK_SOURCES)[number];

export type DoctorPatientLink = {
  id: string;
  doctorUserId: string;
  patientId: string;
  source: DoctorPatientLinkSource;
  createdAt: Date;
  revokedAt: Date | null;
};

export function newDoctorPatientLink(
  input: { doctorUserId: string; patientId: string; source: DoctorPatientLinkSource },
  now: Date,
): DoctorPatientLink {
  return { id: randomUUID(), ...input, createdAt: now, revokedAt: null };
}
