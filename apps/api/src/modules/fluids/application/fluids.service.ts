import { Inject, Injectable, Optional } from '@nestjs/common';
import { FoodLogsService } from '../../food-logs/application/food-logs.service.js';
import { DEFAULT_TIME_ZONE, dayRange, type FluidSource, localDateOf, msg } from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { FluidIntake } from '../domain/fluid-intake.js';
import {
  FLUID_INTAKE_REPOSITORY,
  type FluidIntakeRepository,
} from '../domain/fluid-intake.repository.js';

@Injectable()
export class FluidsService {
  constructor(
    @Inject(FLUID_INTAKE_REPOSITORY) private readonly repo: FluidIntakeRepository,
    private readonly patients: PatientsService,
    @Optional() private readonly foodLogs?: FoodLogsService,
  ) {}

  /** Food water per day (K14); null when the food diary is not wired (unit tests). */
  private async foodWater(patientId: string, dates: string[]) {
    if (!this.foodLogs) return null;
    return new Map((await this.foodLogs.waterOfDays(patientId, dates)).map((d) => [d.date, d]));
  }

  async add(
    patientId: string,
    input: { amountMl: number; consumedAt?: Date; source?: FluidSource },
    now: Date,
  ) {
    await this.patients.get(patientId); // missing → NotFoundError → 404

    const intake = FluidIntake.create({ ...input, patientId }, now);
    await this.repo.save(intake);
    return intake;
  }

  /**
   * Undo an entry (CLAUDE.md §4: insert-only). Recorded as a separate void row; the entry is kept for
   * the history but no longer counts. Idempotent. An entry of another patient → 404.
   */
  async void(patientId: string, intakeId: string, voidedBy: string, now: Date): Promise<void> {
    const intake = await this.repo.findById(intakeId);
    if (!intake || intake.patientId !== patientId) throw new NotFoundError(msg('entry_not_found'));
    await this.repo.saveVoid({ intakeId, voidedBy, voidedAt: now });
  }

  /**
   * Today's entries and total for the patient. "Today" is the local calendar day in
   * DEFAULT_TIME_ZONE (Asia/Baku) until patients get their own timezone field.
   * The total is derived from the entries, never stored.
   */
  async today(patientId: string, now: Date) {
    await this.patients.get(patientId);

    const date = localDateOf(now, DEFAULT_TIME_ZONE);
    const { start, end } = dayRange(date, DEFAULT_TIME_ZONE);
    const entries = await this.repo.listByPatientBetween(patientId, start, end);
    const totalMl = entries.reduce((sum, e) => sum + e.amountMl, 0);
    // K14 (owner 2026-12-20): water of logged foods counts too, shown as its own line.
    const food = (await this.foodWater(patientId, [date]))?.get(date) ?? null;
    const foodWater = food ? { ml: food.ml, unknownEntries: food.unknownEntries } : null;

    return { date, totalMl, foodWater, allMl: totalMl + (foodWater?.ml ?? 0), entries };
  }

  /** Daily totals of the last `days` local days, oldest first (derived, never stored). */
  async week(patientId: string, now: Date, days = 7) {
    await this.patients.get(patientId);
    const today = localDateOf(now, DEFAULT_TIME_ZONE);
    const dates = Array.from({ length: days }, (_, i) =>
      new Date(Date.parse(`${today}T12:00:00Z`) - (days - 1 - i) * 86_400_000).toISOString().slice(0, 10),
    );
    const first = dates[0] ?? today;
    const { start } = dayRange(first, DEFAULT_TIME_ZONE);
    const { end } = dayRange(today, DEFAULT_TIME_ZONE);
    const entries = await this.repo.listByPatientBetween(patientId, start, end);
    const totals = new Map(dates.map((d) => [d, 0]));
    for (const e of entries) {
      const d = localDateOf(e.consumedAt, DEFAULT_TIME_ZONE);
      totals.set(d, (totals.get(d) ?? 0) + e.amountMl);
    }
    const food = await this.foodWater(patientId, dates);
    return dates.map((date) => {
      const totalMl = totals.get(date) ?? 0;
      const foodMl = food?.get(date)?.ml ?? 0;
      return { date, totalMl, foodWaterMl: food ? foodMl : null, allMl: totalMl + foodMl };
    });
  }
}
