import { Inject, Injectable } from '@nestjs/common';
import {
  assessDiary,
  assessmentsDue,
  calcBmi,
  DEFAULT_TIME_ZONE,
  localDateOf,
  type MonitoringRules,
  type ParsedAssessmentInput,
  labReminders,
  type LabType,
  type Population,
  pewSignals,
  stageOfEgfr,
} from '@clinic/domain';
import { MONITORING_RULES } from '../../../common/clinical-rules/guidelines.loader.js';
import { DialysisService } from '../../dialysis/application/dialysis.service.js';
import { FoodLogsService } from '../../food-logs/application/food-logs.service.js';
import { LabsService } from '../../labs/application/labs.service.js';
import { NutrientTargetsService } from '../../nutrition/application/nutrient-targets.service.js';
import { NUTRITION_CONFIG, type NutritionConfig } from '../../nutrition/application/nutrition.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { VitalsService } from '../../vitals/application/vitals.service.js';
import { WeightsService } from '../../weights/application/weights.service.js';
import { ASSESSMENT_REPOSITORY, type AssessmentRepository, newAssessment } from '../domain/assessment.js';

const shiftDate = (date: string, days: number) => new Date(Date.parse(`${date}T12:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);

/**
 * Monitoring (CLAUDE.md §7, §12, §13): 3-day food record, assessment reminders, clinician-recorded SGA
 * and "talk to your dietitian" signals. Nothing here diagnoses or sets a target.
 */
@Injectable()
export class MonitoringService {
  constructor(
    @Inject(MONITORING_RULES) private readonly rules: MonitoringRules,
    @Inject(NUTRITION_CONFIG) private readonly config: NutritionConfig,
    @Inject(ASSESSMENT_REPOSITORY) private readonly repo: AssessmentRepository,
    private readonly targets: NutrientTargetsService,
    private readonly foodLogs: FoodLogsService,
    private readonly dialysis: DialysisService,
    private readonly labs: LabsService,
    private readonly patients: PatientsService,
    private readonly weights: WeightsService,
    private readonly vitals: VitalsService,
  ) {}

  async addAssessment(patientId: string, input: ParsedAssessmentInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    const a = newAssessment(patientId, input, userId, now);
    await this.repo.insert(a);
    return a;
  }

  async assessments(patientId: string) {
    await this.patients.get(patientId);
    return this.repo.listByPatient(patientId);
  }

  /** Patient and doctor: food record, reminders, signals. `doctor` adds the latest SGA. */
  async overview(patientId: string, now: Date, viewer: 'patient' | 'doctor') {
    const allowUnapproved = this.config.allowDraft;
    const t = await this.targets.targets(patientId, now);
    const { profiles, ckdStage, heightCm, weightKg, dryWeightKg } = t.inputs;
    const population: Population = { profiles, ckdStage };
    const today = localDateOf(now, DEFAULT_TIME_ZONE);
    const window = this.rules.diaryAssessment.lookbackDays;
    const dates = Array.from({ length: window }, (_, i) => shiftDate(today, -(window - 1 - i)));

    const [days, summary, latestLabs, records, weightHistory] = await Promise.all([
      this.foodLogs.dailyTotals(patientId, dates),
      this.dialysis.summary(patientId, now),
      this.labs.latest(patientId, now),
      this.repo.listByPatient(patientId),
      this.weights.history(patientId),
    ]);
    const dialysisDates = new Set(summary.sessions.map((s) => s.sessionDate));
    // Per-kg intake on the same weight the targets use (dry weight on dialysis).
    const diary = assessDiary(this.rules, { population, days, dialysisDates, weightKg: t.weight?.kg ?? null, allowUnapproved });

    const albuminLab = latestLabs.find((l) => l.type === 'albumin' && l.freshness === 'fresh');
    // BMI on the dry weight on dialysis, else the reported weight; unknown stays unknown.
    const bmiWeight = dryWeightKg ?? weightKg;
    const bmi = bmiWeight !== null && heightCm !== null ? calcBmi(bmiWeight, heightCm) : null;
    const pew = pewSignals(this.rules, {
      population,
      albumin: albuminLab ? { value: albuminLab.value, referenceLow: albuminLab.referenceLow } : null,
      bmi,
      diary,
      // Weight trend: on hemodialysis the prescribed dry weight (body weight swings between
      // sessions), otherwise the recorded body weight.
      weights: profiles.includes('hemodialysis')
        ? summary.dryWeights.map((d) => ({ measuredOn: d.effectiveFrom, weightKg: d.weightKg }))
        : weightHistory.records.map((r) => ({ measuredOn: r.measuredOn, weightKg: r.weightKg })),
      today,
      allowUnapproved,
    });

    const reminders = assessmentsDue(this.rules, {
      population,
      records: records.map((r) => ({ kind: r.kind, assessedOn: r.assessedOn, stable: r.stable })),
      today,
      allowUnapproved,
    });
    const lastSga = records.find((r) => r.kind === 'sga') ?? null;
    const transplant = await this.transplantReminders(patientId, t, latestLabs, weightHistory.records, today, now);

    return {
      today,
      diary,
      reminders,
      pew,
      transplant,
      ...(viewer === 'doctor' ? { lastSga: lastSga && { rating: lastSga.sgaRating, assessedOn: lastSga.assessedOn, note: lastSga.note } } : {}),
      ruleset: { key: this.rules.key, version: this.rules.version, status: this.rules.status },
    };
  }

  /** Kidney transplant: lab-due reminders and signals (KDIGO KTR 2009, owner 2026-12-19); both viewers see them. */
  private async transplantReminders(
    patientId: string,
    t: Awaited<ReturnType<NutrientTargetsService['targets']>>,
    latestLabs: Awaited<ReturnType<LabsService['latest']>>,
    weightRecords: ReadonlyArray<{ measuredOn: string; weightKg: number }>,
    today: string,
    now: Date,
  ) {
    const rules = this.rules.labReminders;
    if (!rules || !t.inputs.profiles.includes('transplant')) return { status: 'not_applicable' as const };
    // Stage for the intervals only (never shown to the patient, K4): fresh eGFR first, else the intake answer.
    const { egfr } = await this.labs.summary(patientId, { role: 'doctor' }, now);
    const stage = (egfr && egfr.inputFreshness === 'fresh' ? stageOfEgfr(rules, egfr.value) : null) ?? t.inputs.ckdStage;
    const bp = rules.bloodPressure.minReadings !== null ? (await this.vitals.bloodPressure(patientId, { limit: 100 })).items : [];
    const labDates: Partial<Record<LabType, string[]>> = {};
    const freshValues: Partial<Record<LabType, number>> = {};
    for (const l of latestLabs) {
      labDates[l.type] = [localDateOf(new Date(l.takenAt), DEFAULT_TIME_ZONE)];
      if (l.freshness === 'fresh') freshValues[l.type] = l.value;
    }
    return labReminders(rules, this.rules.sources, {
      profiles: t.inputs.profiles,
      transplantDate: t.inputs.transplantDate,
      phase: t.transplant?.phase ?? null,
      stage,
      labDates,
      freshValues,
      bloodPressure: bp.map((b) => ({ on: localDateOf(b.measuredAt, DEFAULT_TIME_ZONE), systolic: b.systolic, diastolic: b.diastolic })),
      weights: weightRecords.map((w) => ({ on: w.measuredOn, kg: w.weightKg })),
      answers: t.inputs.answers,
      today,
      allowUnapproved: this.config.allowDraft,
    });
  }
}
