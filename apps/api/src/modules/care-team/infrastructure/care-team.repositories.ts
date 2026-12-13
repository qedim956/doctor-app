import { Inject, Injectable } from '@nestjs/common';
import { msg } from '@clinic/domain';
import type { DoctorApprovalStatus } from '@clinic/domain';
import { and, asc, desc, eq, inArray, type SQL, sql } from 'drizzle-orm';
import { ConflictError } from '../../../common/errors.js';
import { type Db, DB } from '../../../db/db.module.js';
import { isUniqueViolation } from '../../../db/pg-errors.js';
import type {
  DoctorProfile,
  DoctorProfileRepository,
  LinkRequest,
  LinkRequestRepository,
} from '../domain/care-team.js';
import { doctorLinkRequestsTable, doctorProfilesTable, doctorWorkplacesTable } from './care-team.table.js';

const PENDING_EXISTS = msg('request_pending_exists');

@Injectable()
export class DrizzleDoctorProfileRepository implements DoctorProfileRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async save(p: DoctorProfile) {
    await this.db.transaction(async (tx) => {
      await tx
        .insert(doctorProfilesTable)
        .values({ userId: p.userId, fullName: p.fullName, degree: p.degree, specialty: p.specialty, updatedAt: p.updatedAt })
        .onConflictDoUpdate({
          target: doctorProfilesTable.userId,
          set: { fullName: p.fullName, degree: p.degree, specialty: p.specialty, updatedAt: p.updatedAt },
        });
      await tx.delete(doctorWorkplacesTable).where(eq(doctorWorkplacesTable.doctorUserId, p.userId));
      if (p.workplaces.length > 0) {
        await tx
          .insert(doctorWorkplacesTable)
          .values(p.workplaces.map((w, position) => ({ doctorUserId: p.userId, position, ...w })));
      }
    });
  }

  async setApproval(userId: string, status: DoctorApprovalStatus, now: Date) {
    const rows = await this.db
      .update(doctorProfilesTable)
      .set({ approvalStatus: status, approvedAt: status === 'approved' ? now : null })
      .where(eq(doctorProfilesTable.userId, userId))
      .returning({ userId: doctorProfilesTable.userId });
    return rows.length > 0;
  }

  async find(userId: string) {
    return (await this.load(eq(doctorProfilesTable.userId, userId)))[0] ?? null;
  }

  async listApproved() {
    return this.load(eq(doctorProfilesTable.approvalStatus, 'approved'));
  }

  async listAll() {
    return this.load(sql`true`);
  }

  private async load(where: SQL) {
    const profiles = await this.db.select().from(doctorProfilesTable).where(where).orderBy(asc(doctorProfilesTable.fullName));
    if (profiles.length === 0) return [];
    const workplaces = await this.db
      .select()
      .from(doctorWorkplacesTable)
      .where(inArray(doctorWorkplacesTable.doctorUserId, profiles.map((p) => p.userId)))
      .orderBy(asc(doctorWorkplacesTable.position));
    return profiles.map((p) => ({
      ...p,
      workplaces: workplaces
        .filter((w) => w.doctorUserId === p.userId)
        .map((w) => ({ clinicName: w.clinicName, receptionHours: w.receptionHours })),
    }));
  }
}

@Injectable()
export class DrizzleLinkRequestRepository implements LinkRequestRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(r: LinkRequest) {
    try {
      await this.db.insert(doctorLinkRequestsTable).values(r);
    } catch (e) {
      if (isUniqueViolation(e)) throw new ConflictError(PENDING_EXISTS);
      throw e;
    }
  }

  async saveDecision(r: LinkRequest) {
    const rows = await this.db
      .update(doctorLinkRequestsTable)
      .set({ status: r.status, decidedAt: r.decidedAt, decidedBy: r.decidedBy })
      .where(and(eq(doctorLinkRequestsTable.id, r.id), eq(doctorLinkRequestsTable.status, 'pending')))
      .returning({ id: doctorLinkRequestsTable.id });
    return rows.length > 0;
  }

  async findById(id: string) {
    const [row] = await this.db.select().from(doctorLinkRequestsTable).where(eq(doctorLinkRequestsTable.id, id)).limit(1);
    return row ?? null;
  }

  async pendingForDoctor(doctorUserId: string) {
    return this.db
      .select()
      .from(doctorLinkRequestsTable)
      .where(and(eq(doctorLinkRequestsTable.doctorUserId, doctorUserId), eq(doctorLinkRequestsTable.status, 'pending')))
      .orderBy(asc(doctorLinkRequestsTable.createdAt));
  }

  async latestForPatient(patientId: string) {
    return this.db
      .selectDistinctOn([doctorLinkRequestsTable.doctorUserId])
      .from(doctorLinkRequestsTable)
      .where(eq(doctorLinkRequestsTable.patientId, patientId))
      .orderBy(doctorLinkRequestsTable.doctorUserId, desc(doctorLinkRequestsTable.createdAt));
  }
}

/** Test doubles with the same semantics. */
export class InMemoryDoctorProfileRepository implements DoctorProfileRepository {
  readonly rows = new Map<string, DoctorProfile>();
  async save(p: DoctorProfile) {
    const existing = this.rows.get(p.userId);
    this.rows.set(p.userId, existing ? { ...p, approvalStatus: existing.approvalStatus, approvedAt: existing.approvedAt } : p);
  }
  async setApproval(userId: string, status: DoctorApprovalStatus, now: Date) {
    const p = this.rows.get(userId);
    if (!p) return false;
    this.rows.set(userId, { ...p, approvalStatus: status, approvedAt: status === 'approved' ? now : null });
    return true;
  }
  async find(userId: string) {
    return this.rows.get(userId) ?? null;
  }
  async listApproved() {
    return [...this.rows.values()].filter((p) => p.approvalStatus === 'approved').sort((a, b) => a.fullName.localeCompare(b.fullName));
  }

  async listAll() {
    return [...this.rows.values()].sort((a, b) => a.fullName.localeCompare(b.fullName));
  }
}

export class InMemoryLinkRequestRepository implements LinkRequestRepository {
  readonly rows: LinkRequest[] = [];
  async insert(r: LinkRequest) {
    if (this.rows.some((x) => x.status === 'pending' && x.patientId === r.patientId && x.doctorUserId === r.doctorUserId)) {
      throw new ConflictError(PENDING_EXISTS);
    }
    this.rows.push(r);
  }
  async saveDecision(r: LinkRequest) {
    const i = this.rows.findIndex((x) => x.id === r.id && x.status === 'pending');
    if (i === -1) return false;
    this.rows[i] = r;
    return true;
  }
  async findById(id: string) {
    return this.rows.find((x) => x.id === id) ?? null;
  }
  async pendingForDoctor(doctorUserId: string) {
    return this.rows.filter((x) => x.doctorUserId === doctorUserId && x.status === 'pending');
  }
  async latestForPatient(patientId: string) {
    const latest = new Map<string, LinkRequest>();
    for (const r of this.rows.filter((x) => x.patientId === patientId)) {
      const cur = latest.get(r.doctorUserId);
      if (!cur || r.createdAt.getTime() >= cur.createdAt.getTime()) latest.set(r.doctorUserId, r);
    }
    return [...latest.values()];
  }
}
