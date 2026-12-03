import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq, gte, isNull, lt } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { FoodLogEntry, FoodLogRepository } from '../domain/food-log.js';
import { foodLogsTable, foodLogVoidsTable } from './food-logs.table.js';

@Injectable()
export class DrizzleFoodLogRepository implements FoodLogRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(entry: FoodLogEntry) {
    await this.db.insert(foodLogsTable).values(entry);
  }
  async findById(id: string) {
    const [row] = await this.db.select().from(foodLogsTable).where(eq(foodLogsTable.id, id));
    return row ?? null;
  }
  async insertVoid(v: { entryId: string; voidedBy: string; voidedAt: Date }) {
    await this.db.insert(foodLogVoidsTable).values(v).onConflictDoNothing();
  }
  private live() {
    return this.db
      .select({ e: foodLogsTable })
      .from(foodLogsTable)
      .leftJoin(foodLogVoidsTable, eq(foodLogVoidsTable.entryId, foodLogsTable.id));
  }
  async listBetween(patientId: string, start: Date, end: Date) {
    const rows = await this.live()
      .where(and(eq(foodLogsTable.patientId, patientId), gte(foodLogsTable.eatenAt, start), lt(foodLogsTable.eatenAt, end), isNull(foodLogVoidsTable.entryId)))
      .orderBy(foodLogsTable.eatenAt);
    return rows.map((r) => r.e);
  }
  async listRecent(patientId: string, limit: number) {
    const rows = await this.live()
      .where(and(eq(foodLogsTable.patientId, patientId), isNull(foodLogVoidsTable.entryId)))
      .orderBy(desc(foodLogsTable.eatenAt))
      .limit(limit);
    return rows.map((r) => r.e);
  }
}

export class InMemoryFoodLogRepository implements FoodLogRepository {
  readonly entries: FoodLogEntry[] = [];
  readonly voids = new Set<string>();
  async insert(entry: FoodLogEntry) {
    this.entries.push(entry);
  }
  async findById(id: string) {
    return this.entries.find((e) => e.id === id) ?? null;
  }
  async insertVoid(v: { entryId: string }) {
    this.voids.add(v.entryId);
  }
  async listBetween(patientId: string, start: Date, end: Date) {
    return this.entries
      .filter((e) => e.patientId === patientId && !this.voids.has(e.id) && e.eatenAt >= start && e.eatenAt < end)
      .sort((a, b) => a.eatenAt.getTime() - b.eatenAt.getTime());
  }
  async listRecent(patientId: string, limit: number) {
    return this.entries
      .filter((e) => e.patientId === patientId && !this.voids.has(e.id))
      .sort((a, b) => b.eatenAt.getTime() - a.eatenAt.getTime())
      .slice(0, limit);
  }
}
