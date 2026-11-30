import { Inject, Injectable } from '@nestjs/common';
import { DEFAULT_TIME_ZONE, dayRange, localDateOf } from '@clinic/domain';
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
  ) {}

  async add(patientId: string, input: { amountMl: number; consumedAt?: Date }, now: Date) {
    await this.patients.get(patientId); // missing → NotFoundError → 404

    const intake = FluidIntake.create({ ...input, patientId }, now);
    await this.repo.save(intake);
    return intake;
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

    return { date, totalMl, entries };
  }
}
