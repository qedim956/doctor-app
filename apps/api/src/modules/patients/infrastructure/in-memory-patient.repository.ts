import { Injectable } from '@nestjs/common';
import type { DoctorPatientLink } from '../domain/doctor-patient-link.js';
import { Patient } from '../domain/patient.js';
import type { PatientRepository } from '../domain/patient.repository.js';

/** Test double with the same semantics as the Drizzle adapter. */
@Injectable()
export class InMemoryPatientRepository implements PatientRepository {
  private readonly items = new Map<string, Patient>();
  readonly links: DoctorPatientLink[] = [];

  async create(patient: Patient, link?: DoctorPatientLink) {
    this.items.set(patient.id, patient);
    if (link) this.links.push(link);
  }

  async findById(id: string) {
    return this.items.get(id) ?? null;
  }

  async findAllForDoctor(doctorUserId: string) {
    return [...this.items.values()].filter((p) => this.isLinked(doctorUserId, p.id));
  }

  async hasActiveLink(doctorUserId: string, patientId: string) {
    return this.items.has(patientId) && this.isLinked(doctorUserId, patientId);
  }

  async addLink(link: DoctorPatientLink) {
    if (!this.isLinked(link.doctorUserId, link.patientId)) this.links.push(link);
  }

  async revokeLink(doctorUserId: string, patientId: string, now: Date) {
    const i = this.links.findIndex((l) => l.doctorUserId === doctorUserId && l.patientId === patientId && l.revokedAt === null);
    const link = this.links[i];
    if (!link) return false;
    this.links[i] = { ...link, revokedAt: now };
    return true;
  }

  async linkedDoctorIds(patientId: string) {
    return this.links.filter((l) => l.patientId === patientId && l.revokedAt === null).map((l) => l.doctorUserId);
  }

  async delete(id: string) {
    return this.items.delete(id);
  }

  private isLinked(doctorUserId: string, patientId: string) {
    return this.links.some((l) => l.doctorUserId === doctorUserId && l.patientId === patientId && l.revokedAt === null);
  }
}
