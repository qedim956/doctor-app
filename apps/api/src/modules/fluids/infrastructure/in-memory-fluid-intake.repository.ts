import { FluidIntake } from '../domain/fluid-intake.js';
import type { FluidIntakeRepository } from '../domain/fluid-intake.repository.js';

/** Test double with the same semantics as the Drizzle adapter. */
export class InMemoryFluidIntakeRepository implements FluidIntakeRepository {
  private readonly rows: FluidIntake[] = [];

  async save(intake: FluidIntake): Promise<void> {
    this.rows.push(FluidIntake.restore(intake.toSnapshot()));
  }

  async listByPatientBetween(patientId: string, start: Date, end: Date): Promise<FluidIntake[]> {
    return this.rows
      .map((r) => r.toSnapshot())
      .filter(
        (s) =>
          s.patientId === patientId &&
          s.consumedAt.getTime() >= start.getTime() &&
          s.consumedAt.getTime() < end.getTime(),
      )
      .sort(
        (a, b) =>
          b.consumedAt.getTime() - a.consumedAt.getTime() ||
          b.createdAt.getTime() - a.createdAt.getTime(),
      )
      .map((s) => FluidIntake.restore(s));
  }
}
