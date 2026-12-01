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
}
