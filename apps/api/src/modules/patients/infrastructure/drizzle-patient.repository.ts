import { Inject, Injectable } from '@nestjs/common';
import { and, eq, isNull } from 'drizzle-orm';
import { DB, type Db } from '../../../db/db.module.js';
import type { DoctorPatientLink } from '../domain/doctor-patient-link.js';
import { Patient } from '../domain/patient.js';
import type { PatientRepository } from '../domain/patient.repository.js';
import { doctorPatientLinksTable } from './doctor-patient-links.table.js';
import { patientsTable } from './patients.table.js';

@Injectable()
export class DrizzlePatientRepository implements PatientRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async create(patient: Patient, link?: DoctorPatientLink) {
    await this.db.transaction(async (tx) => {
      await tx.insert(patientsTable).values(patient.toSnapshot());
      if (link) await tx.insert(doctorPatientLinksTable).values(link);
    });
  }

  async findById(id: string) {
    const rows = await this.db
      .select()
      .from(patientsTable)
      .where(and(eq(patientsTable.id, id), isNull(patientsTable.deletedAt)))
      .limit(1);
    return rows[0] ? Patient.restore(rows[0]) : null;
  }

  async findAllForDoctor(doctorUserId: string) {
    const rows = await this.db
      .select({ patient: patientsTable })
      .from(patientsTable)
      .innerJoin(
        doctorPatientLinksTable,
        and(
          eq(doctorPatientLinksTable.patientId, patientsTable.id),
          eq(doctorPatientLinksTable.doctorUserId, doctorUserId),
          isNull(doctorPatientLinksTable.revokedAt),
        ),
      )
      .where(isNull(patientsTable.deletedAt));
    return rows.map((r) => Patient.restore(r.patient));
  }

  async hasActiveLink(doctorUserId: string, patientId: string) {
    const rows = await this.db
      .select({ id: doctorPatientLinksTable.id })
      .from(doctorPatientLinksTable)
      .innerJoin(patientsTable, eq(patientsTable.id, doctorPatientLinksTable.patientId))
      .where(
        and(
          eq(doctorPatientLinksTable.doctorUserId, doctorUserId),
          eq(doctorPatientLinksTable.patientId, patientId),
          isNull(doctorPatientLinksTable.revokedAt),
          isNull(patientsTable.deletedAt),
        ),
      )
      .limit(1);
    return rows.length > 0;
  }

  async addLink(link: DoctorPatientLink) {
    // The partial unique index (one active link per pair) makes this idempotent.
    await this.db.insert(doctorPatientLinksTable).values(link).onConflictDoNothing();
  }

  async revokeLink(doctorUserId: string, patientId: string, now: Date) {
    const rows = await this.db
      .update(doctorPatientLinksTable)
      .set({ revokedAt: now })
      .where(
        and(
          eq(doctorPatientLinksTable.doctorUserId, doctorUserId),
          eq(doctorPatientLinksTable.patientId, patientId),
          isNull(doctorPatientLinksTable.revokedAt),
        ),
      )
      .returning({ id: doctorPatientLinksTable.id });
    return rows.length > 0;
  }

  async linkedDoctorIds(patientId: string) {
    const rows = await this.db
      .select({ doctorUserId: doctorPatientLinksTable.doctorUserId })
      .from(doctorPatientLinksTable)
      .where(and(eq(doctorPatientLinksTable.patientId, patientId), isNull(doctorPatientLinksTable.revokedAt)));
    return rows.map((r) => r.doctorUserId);
  }

  async delete(id: string) {
    const rows = await this.db
      .update(patientsTable)
      .set({ deletedAt: new Date() })
      .where(and(eq(patientsTable.id, id), isNull(patientsTable.deletedAt)))
      .returning({ id: patientsTable.id });
    return rows.length > 0;
  }
}
