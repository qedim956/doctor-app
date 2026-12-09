import { Inject, Injectable } from '@nestjs/common';
import { and, eq } from 'drizzle-orm';
import type { PageQuery } from '@clinic/domain';
import { afterCursor, newestFirst, pageInMemory } from '../../../common/keyset.js';
import { type Db, DB } from '../../../db/db.module.js';
import type { ClinicalNote, ClinicalNoteRepository } from '../domain/clinical-note.js';
import { clinicalNotesTable } from './clinical-notes.table.js';

@Injectable()
export class DrizzleClinicalNoteRepository implements ClinicalNoteRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(note: ClinicalNote) {
    await this.db.insert(clinicalNotesTable).values(note);
  }

  async listByPatient(patientId: string, page: PageQuery) {
    const t = clinicalNotesTable;
    return this.db
      .select()
      .from(t)
      .where(and(eq(t.patientId, patientId), afterCursor(t.createdAt, t.id, page.cursor, (s) => new Date(s))))
      .orderBy(...newestFirst(t.createdAt, t.id))
      .limit(page.limit + 1);
  }
}

/** Test double. */
export class InMemoryClinicalNoteRepository implements ClinicalNoteRepository {
  readonly rows: ClinicalNote[] = [];
  async insert(note: ClinicalNote) {
    this.rows.push(note);
  }
  async listByPatient(patientId: string, page: PageQuery) {
    return pageInMemory(this.rows.filter((n) => n.patientId === patientId), (n) => n.createdAt.toISOString(), page.cursor, page.limit);
  }
}
