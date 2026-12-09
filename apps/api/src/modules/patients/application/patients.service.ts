import { Inject, Injectable } from '@nestjs/common';
import { msg } from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { type DoctorPatientLinkSource, newDoctorPatientLink } from '../domain/doctor-patient-link.js';
import { Patient, type Sex } from '../domain/patient.js';
import { PATIENT_REPOSITORY, type PatientRepository } from '../domain/patient.repository.js';

@Injectable()
export class PatientsService {
  constructor(@Inject(PATIENT_REPOSITORY) private readonly repo: PatientRepository) {}

  /**
   * New patient. With `doctorUserId` the registering doctor is linked in the same
   * transaction (CLAUDE.md §5: doctors see only their own patients).
   */
  async register(input: { fullName: string; birthDate: Date; sex: Sex }, doctorUserId?: string, now = new Date()) {
    const patient = Patient.create(input, now);
    const link = doctorUserId
      ? newDoctorPatientLink({ doctorUserId, patientId: patient.id, source: 'registered_by_doctor' }, now)
      : undefined;
    await this.repo.create(patient, link);
    return patient;
  }

  async get(id: string) {
    const patient = await this.repo.findById(id);
    if (!patient) throw new NotFoundError(msg('patient_not_found'));
    return patient;
  }

  async delete(id: string) {
    const deleted = await this.repo.delete(id);
    if (!deleted) throw new NotFoundError(msg('patient_not_found'));
  }

  /** The doctor's own patients only. */
  listForDoctor(doctorUserId: string) {
    return this.repo.findAllForDoctor(doctorUserId);
  }

  /** Give a doctor access (idempotent). */
  async linkDoctor(doctorUserId: string, patientId: string, source: DoctorPatientLinkSource, now: Date) {
    await this.get(patientId);
    await this.repo.addLink(newDoctorPatientLink({ doctorUserId, patientId, source }, now));
  }

  /** Withdraw a doctor's access; the link row stays as history. */
  async unlinkDoctor(doctorUserId: string, patientId: string, now: Date) {
    if (!(await this.repo.revokeLink(doctorUserId, patientId, now))) throw new NotFoundError(msg('doctor_not_linked'));
  }

  linkedDoctorIds(patientId: string) {
    return this.repo.linkedDoctorIds(patientId);
  }

  /** Active link between this doctor and this (non-deleted) patient. */
  doctorHasPatient(doctorUserId: string, patientId: string) {
    return this.repo.hasActiveLink(doctorUserId, patientId);
  }
}
