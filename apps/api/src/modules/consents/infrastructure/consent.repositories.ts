import { readFileSync } from 'node:fs';
import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { type ConsentDocuments, consentDocumentsSchema } from '@clinic/domain';
import { type Db, DB } from '../../../db/db.module.js';
import type { ConsentRecord, ConsentRepository } from '../domain/consent.js';
import { patientConsentsTable } from './patient-consents.table.js';

/** Current consent texts. A changed text is a new document version (earlier consents stop counting). */
export const CONSENT_DOCUMENTS_FILE = 'content/consents/consents.v1.json';

// Same relative path from src/ and dist/: modules/consents/infrastructure → apps/api
export function loadConsentDocuments(file = CONSENT_DOCUMENTS_FILE): ConsentDocuments {
  const parsed = consentDocumentsSchema.safeParse(JSON.parse(readFileSync(new URL(`../../../../${file}`, import.meta.url), 'utf8')));
  if (!parsed.success) throw new Error(`Invalid consent documents ${file}: ${parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; ')}`);
  return parsed.data;
}

@Injectable()
export class DrizzleConsentRepository implements ConsentRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(record: ConsentRecord) {
    await this.db.insert(patientConsentsTable).values(record);
  }

  async latest(patientId: string) {
    const t = patientConsentsTable;
    const rows = await this.db.select().from(t).where(eq(t.patientId, patientId)).orderBy(desc(t.createdAt), desc(t.id));
    const seen = new Set<string>();
    return rows.filter((r) => !seen.has(r.kind) && seen.add(r.kind));
  }
}

/** Test double. */
export class InMemoryConsentRepository implements ConsentRepository {
  readonly rows: ConsentRecord[] = [];
  async insert(record: ConsentRecord) {
    this.rows.push(record);
  }
  async latest(patientId: string) {
    const sorted = this.rows.filter((r) => r.patientId === patientId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
    const seen = new Set<string>();
    return sorted.filter((r) => !seen.has(r.kind) && seen.add(r.kind));
  }
}
