import { Inject, Injectable, Optional } from '@nestjs/common';
import { msg } from '@clinic/domain';
import type { CkdStage, LabType, UserRole } from '@clinic/domain';
import { stageOfEgfr } from '@clinic/domain';
import { loadMonitoringRules } from '../../../common/clinical-rules/guidelines.loader.js';
import { EGFR_APPROVED_FOR_PATIENTS } from '../domain/clinical-gates.js';
import { calcAge, calcEgfrCkdEpi2021, LAB_FRESHNESS_MONTHS, type LabFreshness, PAGE_LIMIT_DEFAULT, type PageQuery, toPage } from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { LabResult } from '../domain/lab-result.js';
import {
  LAB_RESULT_REPOSITORY,
  type LabResultRepository,
} from '../domain/lab-result.repository.js';

/** Override of the per-type freshness windows (tests only; production uses the K3 config). */
export const LAB_FRESHNESS_WINDOWS = Symbol('LAB_FRESHNESS_WINDOWS');

@Injectable()
export class LabsService {
  private readonly windows: Record<LabType, number | null>;

  constructor(
    @Inject(LAB_RESULT_REPOSITORY) private readonly repo: LabResultRepository,
    private readonly patients: PatientsService,
    @Optional() @Inject(LAB_FRESHNESS_WINDOWS) windows?: Record<LabType, number | null>,
  ) {
    this.windows = windows ?? LAB_FRESHNESS_MONTHS;
  }

  /**
   * Store a new result. The source comes from the role of the user who entered it
   * (CLAUDE.md §6); a doctor's entry is verified by that doctor at once.
   */
  async add(
    patientId: string,
    input: { type: LabType; value: number; unit: string; takenAt: Date; referenceLow?: number; referenceHigh?: number },
    actor: { userId: string; role: UserRole },
    now: Date,
  ) {
    await this.patients.get(patientId); // yoxdursa NotFoundError → 404
    const result = LabResult.create(
      {
        ...input,
        patientId,
        source: actor.role === 'doctor' ? 'clinician_entry' : 'manual_entry',
        enteredBy: actor.userId,
      },
      now,
    );
    await this.repo.save(result);
    return result.toView(now, this.windows); // old labs are accepted; the client shows freshness
  }

  /** A doctor confirms a result. Idempotent: a verified result stays as it was. */
  async verify(patientId: string, labResultId: string, doctorUserId: string, now: Date) {
    const result = await this.repo.findById(labResultId);
    if (!result || result.patientId !== patientId) throw new NotFoundError(msg('lab_not_found'));
    const verification = result.verify(doctorUserId, now);
    if (!verification) return result.toView(now, this.windows);
    await this.repo.saveVerification(verification);
    return LabResult.restore(result.toSnapshot(), verification).toView(now, this.windows);
  }

  /** Newest taken first, one page. */
  async list(patientId: string, now: Date, type?: LabType, page: PageQuery = { limit: PAGE_LIMIT_DEFAULT }) {
    await this.patients.get(patientId);
    const rows = await this.repo.listByPatient(patientId, page, type);
    const p = toPage(rows, page.limit, (r) => ({ at: r.toSnapshot().takenAt.toISOString(), id: r.id }));
    return { items: p.items.map((r) => r.toView(now, this.windows)), nextCursor: p.nextCursor };
  }

  /** Latest result per lab type, with freshness at `now` (used by the questionnaire). */
  async latest(patientId: string, now: Date) {
    await this.patients.get(patientId);
    return (await this.repo.latestByPatient(patientId)).map((r) => r.toView(now, this.windows));
  }

  /**
   * Latest result per lab type + eGFR. Patients don't get eGFR until gate K4 is
   * approved; doctors get it with `egfrApproved: false`.
   */
  async summary(patientId: string, viewer: { role: UserRole }, now: Date) {
    const full = await this.computeSummary(patientId, now);
    if (viewer.role === 'patient' && !EGFR_APPROVED_FOR_PATIENTS) {
      return { latest: full.latest, egfr: null, egfrHiddenReason: 'pending_clinical_approval' as const };
    }
    return { ...full, egfrApproved: EGFR_APPROVED_FOR_PATIENTS };
  }

  private async computeSummary(patientId: string, now: Date) {
    // 1. xəstə: yoxdursa, add()-dəki kimi eyni xəta
    const patient = await this.patients.get(patientId);
    const { birthDate, sex } = patient.toSnapshot();

    // 2. hər növdən ən son nəticə
    const latest = await this.repo.latestByPatient(patientId);

    // 3. kreatinini tap
    const creatinineLab = latest.find((r) => r.toSnapshot().type === 'creatinine');

    // 4. eGFR
    let egfr: null | {
      value: number;
      formula: string;
      basedOnLabId: string;
      takenAt: Date;
      /** Freshness of the creatinine it is based on: only `fresh` counts as current (CLAUDE.md §8). */
      inputFreshness: LabFreshness;
      /** KDIGO GFR category of this value (approved content, gate K4 decided 2026-12-20). */
      stage: CkdStage | null;
    } = null;

    if (creatinineLab) {
      const creatinine = creatinineLab.toSnapshot();
      const age = calcAge(birthDate, creatinine.takenAt); // analiz tarixinə görə yaş
      if (age >= 18) {
        const value = Math.round(calcEgfrCkdEpi2021({ creatinineUmolL: creatinine.canonicalValue, age, sex }));
        egfr = {
          value,
          stage: gfrStage(value),
          formula: 'CKD-EPI 2021',
          basedOnLabId: creatinine.id,
          takenAt: creatinine.takenAt,
          inputFreshness: creatinineLab.freshness(now, this.windows),
        };
      }
    }

    // 5.
    return { latest: latest.map((r) => r.toView(now, this.windows)), egfr };
  }
}

let gfrRules: ReturnType<typeof loadMonitoringRules>['labReminders'] | undefined;
/** GFR category from the approved content's bands (monitoring rules), loaded once. */
function gfrStage(egfr: number): CkdStage | null {
  gfrRules ??= loadMonitoringRules().labReminders;
  return gfrRules ? stageOfEgfr(gfrRules, egfr) : null;
}
