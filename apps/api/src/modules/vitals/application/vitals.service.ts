import { Inject, Injectable } from '@nestjs/common';
import type { CreateBloodPressureInput, CreateGlucoseInput } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { newVitalRecord, VITALS_REPOSITORY, type VitalsRepository } from '../domain/vital-records.js';

/** How many latest measurements a list returns (pagination comes with §26.7). */
export const VITALS_LIST_LIMIT = 100;
/** Clock skew allowed between the phone and the server. */
const FUTURE_SKEW_MS = 5 * 60_000;

/** Blood pressure and glucose. Stores and lists; no thresholds, no alerts (CLAUDE.md §18). */
@Injectable()
export class VitalsService {
  constructor(
    @Inject(VITALS_REPOSITORY) private readonly repo: VitalsRepository,
    private readonly patients: PatientsService,
  ) {}

  async addBloodPressure(patientId: string, input: CreateBloodPressureInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    const measuredAt = this.measuredAt(input.measuredAt, now);
    const row = newVitalRecord({ systolic: input.systolic, diastolic: input.diastolic, pulse: input.pulse ?? null }, { patientId, enteredBy: userId, measuredAt }, now);
    await this.repo.insertBloodPressure(row);
    return row;
  }

  async addGlucose(patientId: string, input: CreateGlucoseInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    const measuredAt = this.measuredAt(input.measuredAt, now);
    const row = newVitalRecord({ value: input.value, unit: input.unit, context: input.context }, { patientId, enteredBy: userId, measuredAt }, now);
    await this.repo.insertGlucose(row);
    return row;
  }

  async bloodPressure(patientId: string) {
    await this.patients.get(patientId);
    return this.repo.bloodPressure(patientId, VITALS_LIST_LIMIT);
  }

  async glucose(patientId: string) {
    await this.patients.get(patientId);
    return this.repo.glucose(patientId, VITALS_LIST_LIMIT);
  }

  private measuredAt(iso: string, now: Date) {
    const at = new Date(iso);
    if (at.getTime() > now.getTime() + FUTURE_SKEW_MS) throw new DomainError('Ölçmə vaxtı gələcəkdə ola bilməz');
    return at;
  }
}
