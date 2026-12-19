import { Inject, Injectable, Optional } from '@nestjs/common';
import { msg } from '@clinic/domain';
import type { CareTeamStatus, DoctorApprovalStatus, DoctorProfileData } from '@clinic/domain';
import { ConflictError, NotFoundError } from '../../../common/errors.js';
import { NotificationsService } from '../../notifications/application/notifications.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import {
  decide,
  DOCTOR_PROFILE_REPOSITORY,
  type DoctorProfileRepository,
  LINK_REQUEST_REPOSITORY,
  type LinkRequest,
  type LinkRequestRepository,
  newLinkRequest,
} from '../domain/care-team.js';

/**
 * CLAUDE.md §5: the patient chooses a doctor (consent), the doctor accepts, and only
 * then gets access through doctor_patient_links (patients module).
 */
@Injectable()
export class CareTeamService {
  constructor(
    @Inject(DOCTOR_PROFILE_REPOSITORY) private readonly profiles: DoctorProfileRepository,
    @Inject(LINK_REQUEST_REPOSITORY) private readonly requests: LinkRequestRepository,
    private readonly patients: PatientsService,
    @Optional() private readonly notifications?: NotificationsService,
  ) {}

  // ---------- doctor profile ----------

  /** Create or edit the doctor's profile. Editing never changes the approval status. */
  async setProfile(
    doctorUserId: string,
    input: Omit<DoctorProfileData, 'workplaces'> & { workplaces: Array<{ clinicName: string; receptionHours?: string }> },
    now: Date,
  ) {
    const existing = await this.profiles.find(doctorUserId);
    await this.profiles.save({
      userId: doctorUserId,
      fullName: input.fullName,
      degree: input.degree,
      specialty: input.specialty,
      workplaces: input.workplaces.map((w) => ({ clinicName: w.clinicName, receptionHours: w.receptionHours ?? null })),
      approvalStatus: existing?.approvalStatus ?? 'pending',
      approvedAt: existing?.approvedAt ?? null,
      updatedAt: now,
    });
    const saved = await this.profiles.find(doctorUserId);
    if (!saved) throw new Error('doctor profile was not saved');
    return saved;
  }

  getProfile(doctorUserId: string) {
    return this.profiles.find(doctorUserId);
  }

  /** Administrator decision (CLAUDE.md §14). For now only from the CLI. */
  async setApproval(doctorUserId: string, status: DoctorApprovalStatus, now: Date) {
    if (!(await this.profiles.setApproval(doctorUserId, status, now))) throw new NotFoundError(msg('doctor_profile_not_found'));
  }

  /** Approved doctors patients can choose. No email or account data. */
  /** All doctor profiles with their approval status, pending first (admin, CLAUDE.md §14). */
  async allDoctors() {
    const order = { pending: 0, approved: 1, rejected: 2 } as const;
    return (await this.profiles.listAll()).sort((a, b) => order[a.approvalStatus] - order[b.approvalStatus]);
  }

  async directory() {
    return (await this.profiles.listApproved()).map((p) => ({
      id: p.userId,
      fullName: p.fullName,
      degree: p.degree,
      specialty: p.specialty,
      workplaces: p.workplaces,
    }));
  }

  // ---------- patient side ----------

  /** Every doctor with this patient's status: linked, pending (with request id) or available. */
  async careTeam(patientId: string) {
    await this.patients.get(patientId);
    const [doctors, linked, latest] = await Promise.all([
      this.directory(),
      this.patients.linkedDoctorIds(patientId),
      this.requests.latestForPatient(patientId),
    ]);
    const linkedSet = new Set(linked);
    const pending = new Map(latest.filter((r) => r.status === 'pending').map((r) => [r.doctorUserId, r.id]));
    return doctors.map((doctor) => {
      const status: CareTeamStatus = linkedSet.has(doctor.id) ? 'linked' : pending.has(doctor.id) ? 'pending' : 'available';
      return { doctor, status, requestId: status === 'pending' ? (pending.get(doctor.id) ?? null) : null };
    });
  }

  async request(patientId: string, doctorUserId: string, patientUserId: string, now: Date) {
    await this.patients.get(patientId);
    const doctor = await this.profiles.find(doctorUserId);
    if (!doctor || doctor.approvalStatus !== 'approved') throw new NotFoundError(msg('doctor_not_found'));
    if (await this.patients.doctorHasPatient(doctorUserId, patientId)) {
      throw new ConflictError(msg('already_your_doctor'));
    }
    const request = newLinkRequest({ patientId, doctorUserId, requestedBy: patientUserId }, now);
    await this.requests.insert(request);
    void this.notifications?.notifyUser(doctorUserId, 'link_request');
    return request;
  }

  async cancel(patientId: string, requestId: string, patientUserId: string, now: Date) {
    const request = await this.requests.findById(requestId);
    if (!request || request.patientId !== patientId) throw new NotFoundError(msg('request_not_found'));
    return this.save(decide(request, 'cancelled', patientUserId, now));
  }

  /** The patient withdraws a doctor's access (CLAUDE.md §19: access revocation). */
  removeDoctor(patientId: string, doctorUserId: string, now: Date) {
    return this.patients.unlinkDoctor(doctorUserId, patientId, now);
  }

  // ---------- doctor side ----------

  /** Pending requests to this doctor, with what the doctor needs to decide. */
  async incoming(doctorUserId: string, now: Date) {
    const pending = await this.requests.pendingForDoctor(doctorUserId);
    const rows = await Promise.all(
      pending.map(async (r) => {
        const patient = await this.patients.get(r.patientId).catch(() => null); // deleted meanwhile
        if (!patient) return null;
        const p = patient.toView(now);
        return { id: r.id, createdAt: r.createdAt, patient: { id: p.id, fullName: p.fullName, age: p.age, sex: p.sex } };
      }),
    );
    return rows.filter((r) => r !== null);
  }

  /** Accept: the link is created first (idempotent), then the request is closed. */
  async accept(requestId: string, doctorUserId: string, now: Date) {
    const request = await this.ownRequest(requestId, doctorUserId);
    const decided = decide(request, 'accepted', doctorUserId, now);
    await this.patients.linkDoctor(doctorUserId, request.patientId, 'patient_request', now);
    return this.save(decided);
  }

  async decline(requestId: string, doctorUserId: string, now: Date) {
    const request = await this.ownRequest(requestId, doctorUserId);
    return this.save(decide(request, 'declined', doctorUserId, now));
  }

  private async ownRequest(requestId: string, doctorUserId: string) {
    const request = await this.requests.findById(requestId);
    // Another doctor's request looks like a missing one: no hint that it exists.
    if (!request || request.doctorUserId !== doctorUserId) throw new NotFoundError(msg('request_not_found'));
    return request;
  }

  private async save(decided: LinkRequest) {
    if (!(await this.requests.saveDecision(decided))) throw new ConflictError(msg('request_answered'));
    return decided;
  }
}
