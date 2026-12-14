import { Inject, Injectable } from '@nestjs/common';
import {
  type CreateStoneUrinePanelInput,
  createStoneUrinePanelSchema,
  DEFAULT_TIME_ZONE,
  localDateOf,
  msg,
  type NutritionGuidelines,
  ruleRuns,
  type SetStoneFindingInput,
  suggestStoneFindings,
} from '@clinic/domain';
import { NUTRITION_GUIDELINES } from '../../../common/clinical-rules/guidelines.loader.js';
import { DomainError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { newStoneFinding, newStonePanel, STONE_REPOSITORY, type StoneRepository } from '../domain/stone-records.js';

/** 24-h urine panels and doctor-confirmed findings. No thresholds here: they live in the nutrition reference. */
@Injectable()
export class StonesService {
  constructor(
    @Inject(STONE_REPOSITORY) private readonly repo: StoneRepository,
    @Inject(NUTRITION_GUIDELINES) private readonly guidelines: NutritionGuidelines,
    private readonly patients: PatientsService,
  ) {}

  async addPanel(patientId: string, input: CreateStoneUrinePanelInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    const values = createStoneUrinePanelSchema.parse(input);
    if (values.collectedOn > localDateOf(now, DEFAULT_TIME_ZONE)) throw new DomainError(msg('measured_on_future'));
    await this.repo.insertPanel(newStonePanel(values, { patientId, enteredBy: userId }, now));
    return this.state(patientId);
  }

  async setFinding(patientId: string, input: SetStoneFindingInput, userId: string, now: Date) {
    await this.patients.get(patientId);
    await this.repo.insertFinding(newStoneFinding(input, { patientId, setBy: userId }, now));
    return this.state(patientId);
  }

  /** Panels (newest first), suggestions from the latest panel, and the current findings. */
  async state(patientId: string) {
    const patient = await this.patients.get(patientId);
    const [panels, findings] = await Promise.all([this.repo.panels(patientId), this.repo.currentFindings(patientId)]);
    const latest = panels[0] ?? null;
    const ref = this.guidelines.urinePanel;
    const suggestions = latest && ref && ruleRuns(ref.governance, false) ? suggestStoneFindings(latest, patient.toSnapshot().sex, ref.thresholds) : [];
    const confirmed = new Set(findings.filter((f) => f.present).map((f) => f.finding));
    return {
      panels,
      latest,
      // Only what the doctor has not confirmed yet is still a suggestion.
      suggestions: suggestions.filter((s) => !confirmed.has(s.finding)),
      findings,
      confirmed: [...confirmed],
    };
  }

  /** Findings the doctor confirmed: the only ones that run stone rules. */
  async confirmedFindings(patientId: string): Promise<string[]> {
    const rows = await this.repo.currentFindings(patientId);
    return rows.filter((r) => r.present).map((r) => r.finding);
  }
}
