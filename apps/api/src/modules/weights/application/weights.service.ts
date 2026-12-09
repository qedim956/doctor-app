import { Inject, Injectable } from '@nestjs/common';
import { type CreateWeightInput, DEFAULT_TIME_ZONE, localDateOf } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { newWeightRecord, WEIGHT_REPOSITORY, type WeightRepository } from '../domain/weight-record.js';

/** Body weight history. No thresholds here: signals live in content/rules/monitoring.v*.json. */
@Injectable()
export class WeightsService {
  constructor(
    @Inject(WEIGHT_REPOSITORY) private readonly repo: WeightRepository,
    private readonly patients: PatientsService,
  ) {}

  async add(patientId: string, input: CreateWeightInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    if (input.measuredOn > localDateOf(now, DEFAULT_TIME_ZONE)) throw new DomainError('Ölçmə tarixi gələcəkdə ola bilməz');
    const row = newWeightRecord(input, { patientId, enteredBy: userId }, now);
    await this.repo.insert(row);
    return row;
  }

  /** One weight per day (the newest record of that day), oldest first. */
  async history(patientId: string) {
    await this.patients.get(patientId);
    const rows = await this.repo.byDay(patientId);
    return {
      latest: rows.at(-1) ?? null,
      records: rows.map((r) => ({ id: r.id, measuredOn: r.measuredOn, weightKg: r.weightKg, enteredBy: r.enteredBy, createdAt: r.createdAt })),
    };
  }
}
