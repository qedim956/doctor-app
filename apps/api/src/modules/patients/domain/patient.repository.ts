import type { DoctorPatientLink } from './doctor-patient-link.js';
import { Patient } from './patient.js';

export const PATIENT_REPOSITORY = Symbol('PATIENT_REPOSITORY');

export interface PatientRepository {
  /** New patient, plus the doctor link when given, in one transaction. */
  create(patient: Patient, link?: DoctorPatientLink): Promise<void>;
  delete(id: string): Promise<boolean>;
  findById(id: string): Promise<Patient | null>;
  /** Non-deleted patients with an active link to this doctor. */
  findAllForDoctor(doctorUserId: string): Promise<Patient[]>;
  hasActiveLink(doctorUserId: string, patientId: string): Promise<boolean>;
  /** Insert a link unless an active one exists (idempotent). */
  addLink(link: DoctorPatientLink): Promise<void>;
  /** Set revoked_at on the active link; false if there was none. */
  revokeLink(doctorUserId: string, patientId: string, now: Date): Promise<boolean>;
  /** Doctors with an active link to this patient. */
  linkedDoctorIds(patientId: string): Promise<string[]>;
}
