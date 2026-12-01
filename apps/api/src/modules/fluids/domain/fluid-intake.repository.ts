import { FluidIntake } from './fluid-intake.js';

export const FLUID_INTAKE_REPOSITORY = Symbol('FLUID_INTAKE_REPOSITORY');

/** "Undo" of an entry (CLAUDE.md §4: insert-only). The entry itself is never changed or deleted. */
export type FluidIntakeVoid = { intakeId: string; voidedBy: string; voidedAt: Date };

export interface FluidIntakeRepository {
  /** Insert only: medical facts are never updated. */
  save(intake: FluidIntake): Promise<void>;
  findById(id: string): Promise<FluidIntake | null>;
  /** Idempotent: voiding an already voided entry keeps the first void. */
  saveVoid(v: FluidIntakeVoid): Promise<void>;
  /** Non-voided entries with start <= consumedAt < end, newest first. */
  listByPatientBetween(patientId: string, start: Date, end: Date): Promise<FluidIntake[]>;
}
