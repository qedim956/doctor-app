import { randomUUID } from 'node:crypto';
import { Inject, Injectable } from '@nestjs/common';
import { and, desc, eq } from 'drizzle-orm';
import type { TransplantPhase } from '@clinic/domain';
import { type Db, DB } from '../../../db/db.module.js';
import { individualNutrientTargetsTable, transplantPhasesTable } from './clinical-plan.table.js';

export type IndividualNutrient = 'protein' | 'energy';
export type IndividualTargetRow = {
  id: string;
  patientId: string;
  nutrient: IndividualNutrient;
  minPerKg: number | null;
  maxPerKg: number | null;
  note: string | null;
  ruleId: string | null;
  ketoAnalogues: boolean | null;
  prescribedBy: string;
  createdAt: Date;
};
export type TransplantPhaseRow = { id: string; patientId: string; phase: TransplantPhase; note: string | null; setBy: string; createdAt: Date };
export type CurrentIndividualTargets = Partial<Record<IndividualNutrient, { min: number; max: number; note: string | null; ruleId: string | null; ketoAnalogues: boolean | null; at: Date }>>;

export const newRow = <T extends { id: string; createdAt: Date }>(data: Omit<T, 'id' | 'createdAt'>, now: Date): T =>
  ({ ...data, id: randomUUID(), createdAt: now }) as T;

export const CLINICAL_PLAN_REPOSITORY = Symbol('CLINICAL_PLAN_REPOSITORY');

export interface ClinicalPlanRepository {
  insertTarget(row: IndividualTargetRow): Promise<void>;
  insertPhase(row: TransplantPhaseRow): Promise<void>;
  currentTargets(patientId: string): Promise<CurrentIndividualTargets>;
  currentPhase(patientId: string): Promise<TransplantPhaseRow | null>;
}

const toCurrent = (rows: Array<IndividualTargetRow | undefined>): CurrentIndividualTargets => {
  const out: CurrentIndividualTargets = {};
  for (const r of rows) {
    if (r && r.minPerKg !== null && r.maxPerKg !== null) out[r.nutrient] = { min: r.minPerKg, max: r.maxPerKg, note: r.note, ruleId: r.ruleId ?? null, ketoAnalogues: r.ketoAnalogues ?? null, at: r.createdAt };
  }
  return out;
};

@Injectable()
export class DrizzleClinicalPlanRepository implements ClinicalPlanRepository {
  constructor(@Inject(DB) private readonly db: Db) {}
  async insertTarget(row: IndividualTargetRow) {
    await this.db.insert(individualNutrientTargetsTable).values(row);
  }
  async insertPhase(row: TransplantPhaseRow) {
    await this.db.insert(transplantPhasesTable).values(row);
  }
  async currentTargets(patientId: string) {
    const t = individualNutrientTargetsTable;
    const latest = async (nutrient: IndividualNutrient) => {
      const [row] = await this.db.select().from(t).where(and(eq(t.patientId, patientId), eq(t.nutrient, nutrient))).orderBy(desc(t.createdAt)).limit(1);
      return row;
    };
    return toCurrent(await Promise.all([latest('protein'), latest('energy')]));
  }
  async currentPhase(patientId: string) {
    const t = transplantPhasesTable;
    const [row] = await this.db.select().from(t).where(eq(t.patientId, patientId)).orderBy(desc(t.createdAt)).limit(1);
    return row ?? null;
  }
}

export class InMemoryClinicalPlanRepository implements ClinicalPlanRepository {
  readonly targets: IndividualTargetRow[] = [];
  readonly phases: TransplantPhaseRow[] = [];
  async insertTarget(row: IndividualTargetRow) {
    this.targets.push(row);
  }
  async insertPhase(row: TransplantPhaseRow) {
    this.phases.push(row);
  }
  async currentTargets(patientId: string) {
    const latest = (n: IndividualNutrient) =>
      this.targets.filter((r) => r.patientId === patientId && r.nutrient === n).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0];
    return toCurrent([latest('protein'), latest('energy')]);
  }
  async currentPhase(patientId: string) {
    return this.phases.filter((r) => r.patientId === patientId).sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())[0] ?? null;
  }
}
