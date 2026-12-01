import type { LabType } from '@clinic/domain';
import type { LabResult, LabVerification } from './lab-result.js';

export const LAB_RESULT_REPOSITORY = Symbol('LAB_RESULT_REPOSITORY');

/** Reads return results together with their verification, if any. */
export interface LabResultRepository {
  /** The result, plus its verification when it has one (clinician entry), atomically. */
  save(result: LabResult): Promise<void>;
  findById(id: string): Promise<LabResult | null>;
  /** Insert only; a second verification of the same result is ignored. */
  saveVerification(verification: LabVerification): Promise<void>;
  listByPatient(patientId: string, type?: LabType): Promise<LabResult[]>;
  latestByPatient(patientId: string): Promise<LabResult[]>;
}
