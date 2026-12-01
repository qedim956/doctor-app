import { FluidIntake } from '../domain/fluid-intake.js';
import type { FluidIntakeRepository, FluidIntakeVoid } from '../domain/fluid-intake.repository.js';

/** Test double with the same semantics as the Drizzle adapter. */
export class InMemoryFluidIntakeRepository implements FluidIntakeRepository {
  private readonly rows: FluidIntake[] = [];
  readonly voids = new Map<string, FluidIntakeVoid>();

  async save(intake: FluidIntake): Promise<void> {
    this.rows.push(FluidIntake.restore(intake.toSnapshot()));
  }

  async findById(id: string): Promise<FluidIntake | null> {
    const row = this.rows.find((r) => r.id === id);
    return row ? FluidIntake.restore(row.toSnapshot()) : null;
  }

  async saveVoid(v: FluidIntakeVoid): Promise<void> {
    if (!this.voids.has(v.intakeId)) this.voids.set(v.intakeId, v);
  }

  async listByPatientBetween(patientId: string, start: Date, end: Date): Promise<FluidIntake[]> {
    return this.rows
      .map((r) => r.toSnapshot())
      .filter(
        (s) =>
          s.patientId === patientId &&
          !this.voids.has(s.id) &&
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
