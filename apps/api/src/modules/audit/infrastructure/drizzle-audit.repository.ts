import { Inject, Injectable } from '@nestjs/common';
import { DB, type Db } from '../../../db/db.module.js';
import type { AuditEvent, AuditRepository } from '../domain/audit-event.js';
import { auditLogsTable } from './audit-logs.table.js';

@Injectable()
export class DrizzleAuditRepository implements AuditRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(event: AuditEvent): Promise<void> {
    await this.db.insert(auditLogsTable).values(event);
  }
}

/** Test double. */
export class InMemoryAuditRepository implements AuditRepository {
  readonly events: AuditEvent[] = [];

  async insert(event: AuditEvent): Promise<void> {
    this.events.push(event);
  }
}
