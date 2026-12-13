import { Inject, Injectable } from '@nestjs/common';
import type { Capability } from '@clinic/domain';
import { and, asc, eq, isNull } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import { isUniqueViolation } from '../../../db/pg-errors.js';
import type { CapabilityGrant, CapabilityRepository } from '../domain/capabilities.js';
import { userCapabilitiesTable as t } from './user-capabilities.table.js';

@Injectable()
export class DrizzleCapabilityRepository implements CapabilityRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async activeFor(userId: string): Promise<Capability[]> {
    const rows = await this.db
      .select({ capability: t.capability })
      .from(t)
      .where(and(eq(t.userId, userId), isNull(t.revokedAt)));
    return rows.map((r) => r.capability);
  }

  async listActive(): Promise<CapabilityGrant[]> {
    return this.db.select().from(t).where(isNull(t.revokedAt)).orderBy(asc(t.grantedAt));
  }

  async grant(grant: CapabilityGrant): Promise<boolean> {
    try {
      await this.db.insert(t).values(grant);
      return true;
    } catch (e) {
      if (isUniqueViolation(e)) return false;
      throw e;
    }
  }

  async revoke(userId: string, capability: Capability, by: string | null, now: Date): Promise<boolean> {
    const rows = await this.db
      .update(t)
      .set({ revokedBy: by, revokedAt: now })
      .where(and(eq(t.userId, userId), eq(t.capability, capability), isNull(t.revokedAt)))
      .returning({ id: t.id });
    return rows.length > 0;
  }
}
