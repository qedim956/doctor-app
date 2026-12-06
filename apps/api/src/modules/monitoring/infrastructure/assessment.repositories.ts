import { Inject, Injectable } from '@nestjs/common';
import { desc, eq } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { Assessment, AssessmentRepository } from '../domain/assessment.js';
import { nutritionAssessmentsTable } from './assessments.table.js';

@Injectable()
export class DrizzleAssessmentRepository implements AssessmentRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async insert(a: Assessment) {
    await this.db.insert(nutritionAssessmentsTable).values(a);
  }

  async listByPatient(patientId: string) {
    return this.db
      .select()
      .from(nutritionAssessmentsTable)
      .where(eq(nutritionAssessmentsTable.patientId, patientId))
      .orderBy(desc(nutritionAssessmentsTable.assessedOn), desc(nutritionAssessmentsTable.createdAt));
  }
}

/** Test double. */
export class InMemoryAssessmentRepository implements AssessmentRepository {
  readonly rows: Assessment[] = [];
  async insert(a: Assessment) {
    this.rows.push(a);
  }
  async listByPatient(patientId: string) {
    return this.rows
      .filter((a) => a.patientId === patientId)
      .sort((a, b) => b.assessedOn.localeCompare(a.assessedOn) || b.createdAt.getTime() - a.createdAt.getTime());
  }
}
