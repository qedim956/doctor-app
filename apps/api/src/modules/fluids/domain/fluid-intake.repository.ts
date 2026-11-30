import { FluidIntake } from './fluid-intake.js';

export const FLUID_INTAKE_REPOSITORY = Symbol('FLUID_INTAKE_REPOSITORY');

export interface FluidIntakeRepository {
  /** Insert only: medical facts are never updated. */
  save(intake: FluidIntake): Promise<void>;
  /** Entries with start <= consumedAt < end, newest first. */
  listByPatientBetween(patientId: string, start: Date, end: Date): Promise<FluidIntake[]>;
}
