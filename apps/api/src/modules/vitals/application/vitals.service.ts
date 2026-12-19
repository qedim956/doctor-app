import { Inject, Injectable } from '@nestjs/common';
import { type CreateBloodPressureInput, type CreateGlucoseInput, type CreateUrinePhInput, type PageQuery, toPage, msg } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { newVitalRecord, VITALS_REPOSITORY, type VitalsRepository } from '../domain/vital-records.js';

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

  /** Newest first, one page. */
  async bloodPressure(patientId: string, page: PageQuery) {
    await this.patients.get(patientId);
    return toPage(await this.repo.bloodPressure(patientId, page), page.limit, (r) => ({ at: r.measuredAt.toISOString(), id: r.id }));
  }

  /** Newest first, one page. */
  async glucose(patientId: string, page: PageQuery) {
    await this.patients.get(patientId);
    return toPage(await this.repo.glucose(patientId, page), page.limit, (r) => ({ at: r.measuredAt.toISOString(), id: r.id }));
  }

  /** Home urine pH (kidney stones): stored and shown to the doctor; no thresholds or alerts (owner 2026-12-20). */
  async addUrinePh(patientId: string, input: CreateUrinePhInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    const measuredAt = this.measuredAt(input.measuredAt, now);
    const row = newVitalRecord({ value: input.value }, { patientId, enteredBy: userId, measuredAt }, now);
    await this.repo.insertUrinePh(row);
    return row;
  }

  /** Newest first, one page. */
  async urinePh(patientId: string, page: PageQuery) {
    await this.patients.get(patientId);
    return toPage(await this.repo.urinePh(patientId, page), page.limit, (r) => ({ at: r.measuredAt.toISOString(), id: r.id }));
  }

  private measuredAt(iso: string, now: Date) {
    const at = new Date(iso);
    if (at.getTime() > now.getTime() + FUTURE_SKEW_MS) throw new DomainError(msg('measured_at_future'));
    return at;
  }
}
