import { randomUUID } from 'node:crypto';
import { msg } from '@clinic/domain';
import type { DoctorApprovalStatus, LinkRequestStatus } from '@clinic/domain';
import { ConflictError } from '../../../common/errors.js';

export type Workplace = { clinicName: string; receptionHours: string | null };

/** Public face of a doctor for patients: never the email. */
export type DoctorProfile = {
  userId: string;
  fullName: string;
  degree: string;
  specialty: string;
  /** In order; the first is the main workplace. */
  workplaces: Workplace[];
  /** CLAUDE.md §14: only `approved` doctors are listed and can receive requests. */
  approvalStatus: DoctorApprovalStatus;
  approvedAt: Date | null;
  updatedAt: Date;
};

/**
 * A patient's request to be followed by a doctor. Creating it is the patient's consent;
 * the doctor decides. One pending request per patient and doctor.
 */
export type LinkRequest = {
  id: string;
  patientId: string;
  doctorUserId: string;
  /** The patient's user account that sent it (consent record). */
  requestedBy: string;
  status: LinkRequestStatus;
  createdAt: Date;
  decidedAt: Date | null;
  decidedBy: string | null;
};

export function newLinkRequest(
  input: { patientId: string; doctorUserId: string; requestedBy: string },
  now: Date,
): LinkRequest {
  return { id: randomUUID(), ...input, status: 'pending', createdAt: now, decidedAt: null, decidedBy: null };
}

/** Only a pending request can be accepted, declined or cancelled. */
export function decide(
  request: LinkRequest,
  status: Exclude<LinkRequestStatus, 'pending'>,
  by: string,
  now: Date,
): LinkRequest {
  if (request.status !== 'pending') throw new ConflictError(msg('request_answered'));
  return { ...request, status, decidedAt: now, decidedBy: by };
}

export const DOCTOR_PROFILE_REPOSITORY = Symbol('DOCTOR_PROFILE_REPOSITORY');
export const LINK_REQUEST_REPOSITORY = Symbol('LINK_REQUEST_REPOSITORY');

export interface DoctorProfileRepository {
  /** Profile fields and workplaces (replaced as a whole). Never changes the approval status. */
  save(profile: DoctorProfile): Promise<void>;
  setApproval(userId: string, status: DoctorApprovalStatus, now: Date): Promise<boolean>;
  find(userId: string): Promise<DoctorProfile | null>;
  /** Approved doctors, by name. */
  listApproved(): Promise<DoctorProfile[]>;
  /** Every profile, any approval status (admin). */
  listAll(): Promise<DoctorProfile[]>;
}

export interface LinkRequestRepository {
  /** ConflictError if a pending request for the same pair exists. */
  insert(request: LinkRequest): Promise<void>;
  /** Saves a decided request; false if it was no longer pending (lost race). */
  saveDecision(request: LinkRequest): Promise<boolean>;
  findById(id: string): Promise<LinkRequest | null>;
  pendingForDoctor(doctorUserId: string): Promise<LinkRequest[]>;
  /** Latest request per doctor for this patient. */
  latestForPatient(patientId: string): Promise<LinkRequest[]>;
}
