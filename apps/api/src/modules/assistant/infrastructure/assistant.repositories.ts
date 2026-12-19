import { Inject, Injectable } from '@nestjs/common';
import { and, count, eq, gte } from 'drizzle-orm';
import type { PageQuery } from '@clinic/domain';
import { afterCursor, newestFirst, pageInMemory } from '../../../common/keyset.js';
import { type Db, DB } from '../../../db/db.module.js';
import type { AssistantMessage, AssistantRepository } from '../domain/assistant.js';
import { assistantMessagesTable } from './assistant-messages.table.js';

@Injectable()
export class DrizzleAssistantRepository implements AssistantRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insertMany(messages: AssistantMessage[]) {
    if (messages.length > 0) await this.db.insert(assistantMessagesTable).values(messages);
  }

  async listByPatient(patientId: string, page: PageQuery) {
    const t = assistantMessagesTable;
    return this.db
      .select()
      .from(t)
      .where(and(eq(t.patientId, patientId), afterCursor(t.createdAt, t.id, page.cursor, (s) => new Date(s))))
      .orderBy(...newestFirst(t.createdAt, t.id))
      .limit(page.limit + 1);
  }

  async countPatientMessagesSince(patientId: string, since: Date) {
    const t = assistantMessagesTable;
    const [row] = await this.db
      .select({ n: count() })
      .from(t)
      .where(and(eq(t.patientId, patientId), eq(t.role, 'patient'), gte(t.createdAt, since)));
    return row?.n ?? 0;
  }
}

/** Test double. */
export class InMemoryAssistantRepository implements AssistantRepository {
  readonly rows: AssistantMessage[] = [];
  async insertMany(messages: AssistantMessage[]) {
    this.rows.push(...messages);
  }
  async listByPatient(patientId: string, page: PageQuery) {
    return pageInMemory(this.rows.filter((m) => m.patientId === patientId), (m) => m.createdAt.toISOString(), page.cursor, page.limit);
  }
  async countPatientMessagesSince(patientId: string, since: Date) {
    return this.rows.filter((m) => m.patientId === patientId && m.role === 'patient' && m.createdAt >= since).length;
  }
}
