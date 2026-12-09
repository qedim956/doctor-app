import { Inject, Injectable } from '@nestjs/common';
import {
  computeIdwg,
  type CreateDialysisSessionInput,
  type CreateDryWeightInput,
  DEFAULT_TIME_ZONE,
  dryWeightOn,
  localDateOf,
  msg,
} from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { DIALYSIS_REPOSITORY, type DialysisRepository, newRecord } from '../domain/dialysis-records.js';

/** Hemodialysis records and IDWG (InterdialyticWeightGainMonitor data, no thresholds yet). */
@Injectable()
export class DialysisService {
  constructor(
    @Inject(DIALYSIS_REPOSITORY) private readonly repo: DialysisRepository,
    private readonly patients: PatientsService,
  ) {}

  async addDryWeight(patientId: string, input: CreateDryWeightInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    this.notInFuture(input.effectiveFrom, now, 'dry_weight_date_future');
    const row = newRecord(input, { patientId, enteredBy: userId }, now);
    await this.repo.insertDryWeight(row);
    return row;
  }

  async addSession(patientId: string, input: CreateDialysisSessionInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    this.notInFuture(input.sessionDate, now, 'session_date_future');
    const row = newRecord(
      {
        sessionDate: input.sessionDate,
        preWeightKg: input.preWeightKg,
        postWeightKg: input.postWeightKg ?? null,
        durationMinutes: input.durationMinutes ?? null,
      },
      { patientId, enteredBy: userId },
      now,
    );
    await this.repo.insertSession(row);
    return row;
  }

  async addUrineOutput(
    patientId: string,
    input: { volumeMl: number; periodHours: number; measuredOn: string },
    userId: string,
    now: Date,
  ) {
    await this.patients.get(patientId);
    this.notInFuture(input.measuredOn, now, 'measured_on_future');
    const row = newRecord(input, { patientId, enteredBy: userId }, now);
    await this.repo.insertUrineOutput(row);
    return row;
  }

  /** Everything the patient and the doctor see on the dialysis screen. */
  async summary(patientId: string, now: Date) {
    await this.patients.get(patientId);
    const [dryWeights, sessions, urine] = await Promise.all([
      this.repo.dryWeights(patientId),
      this.repo.sessions(patientId),
      this.repo.urineOutputs(patientId),
    ]);
    const today = localDateOf(now, DEFAULT_TIME_ZONE);
    return {
      currentDryWeightKg: dryWeightOn(dryWeights, today),
      dryWeights,
      sessions,
      /** Newest first. Never 0 by default: no record means "unknown", not anuria. */
      latestUrineOutput: urine[0] ?? null,
      urineOutputs: urine,
      idwg: computeIdwg(sessions, dryWeights),
    };
  }

  private notInFuture(date: string, now: Date, code: 'dry_weight_date_future' | 'session_date_future' | 'measured_on_future') {
    if (date > localDateOf(now, DEFAULT_TIME_ZONE)) throw new DomainError(msg(code));
  }
}
