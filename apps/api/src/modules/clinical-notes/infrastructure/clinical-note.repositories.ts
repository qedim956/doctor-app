import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { ClinicalNote, ClinicalNoteRepository } from '../domain/clinical-note.js';
import { clinicalNotesTable } from './clinical-notes.table.js';

@Injectable()
export class DrizzleClinicalNoteRepository implements ClinicalNoteRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(note: ClinicalNote) {
    await this.db.insert(clinicalNotesTable).values(note);
  }

  async listByPatient(patientId: string) {
    return this.db
      .select()
      .from(clinicalNotesTable)
      .where(eq(clinicalNotesTable.patientId, patientId))
      .orderBy(desc(clinicalNotesTable.createdAt));
  }
}

/** Test double. */
export class InMemoryClinicalNoteRepository implements ClinicalNoteRepository {
  readonly rows: ClinicalNote[] = [];
  async insert(note: ClinicalNote) {
    this.rows.push(note);
  }
  async listByPatient(patientId: string) {
    return this.rows
      .filter((n) => n.patientId === patientId)
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  }
}
