import { randomUUID } from 'node:crypto';
import {
  DEFAULT_TIME_ZONE,
  LAB_FRESHNESS_MONTHS,
  labFreshness,
  type LabSource,
  LAB_UNITS,
  type LabType,
  type LabVerificationStatus,
  localDateOf,
  toCanonical,
} from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';

/** One row of lab_results. Insert only (CLAUDE.md §6: never overwrite a result). */
type LabResultProps = {
  id: string;
  patientId: string;
  type: LabType;
  value: number; // as entered
  unit: string; // as entered
  canonicalValue: number; // in the canonical unit
  takenAt: Date;
  /** Reference range from the report, in the entered unit. null = not supplied. */
  referenceLow: number | null;
  referenceHigh: number | null;
  source: LabSource;
  /** null only for results stored before this field existed. */
  enteredBy: string | null;
  createdAt: Date;
};

/** A doctor confirmed the result. Separate insert-only record: the result is never edited. */
export type LabVerification = { labResultId: string; verifiedBy: string; verifiedAt: Date };

export class LabResult {
  private constructor(
    private readonly props: LabResultProps,
    private readonly verificationRecord: LabVerification | null,
  ) {}

  static create(
    input: {
      patientId: string;
      type: LabType;
      value: number;
      unit: string;
      takenAt: Date; // calendar date, parsed from 'YYYY-MM-DD' (UTC midnight)
      referenceLow?: number;
      referenceHigh?: number;
      /** From the role of the user who entered it; never from the request body. */
      source?: LabSource;
      enteredBy?: string;
    },
    now: Date,
  ) {
    if (Number.isNaN(input.takenAt.getTime())) {
      throw new DomainError('Analiz tarixi düzgün deyil');
    }
    // Compare calendar dates; "today" is the Baku date, not the UTC date.
    // An old lab is accepted; its freshness is derived when read (CLAUDE.md §6), only the future is rejected.
    if (input.takenAt.toISOString().slice(0, 10) > localDateOf(now, DEFAULT_TIME_ZONE)) {
      throw new DomainError('Analiz tarixi gələcəkdə ola bilməz');
    }
    if (
      input.referenceLow !== undefined &&
      input.referenceHigh !== undefined &&
      input.referenceLow > input.referenceHigh
    ) {
      throw new DomainError('Normanın yuxarı həddi aşağı həddən kiçik ola bilməz');
    }

    let canonicalValue: number;
    try {
      canonicalValue = toCanonical(input.type, input.value, input.unit);
    } catch (e) {
      if (e instanceof RangeError) throw new DomainError(e.message);
      throw e;
    }
    const id = randomUUID();
    const source = input.source ?? 'manual_entry';
    // A result entered by a doctor counts as confirmed by that doctor.
    const verification =
      source === 'clinician_entry' && input.enteredBy
        ? { labResultId: id, verifiedBy: input.enteredBy, verifiedAt: now }
        : null;
    return new LabResult(
      {
        id,
        patientId: input.patientId,
        type: input.type,
        value: input.value,
        unit: input.unit,
        canonicalValue,
        takenAt: input.takenAt,
        referenceLow: input.referenceLow ?? null,
        referenceHigh: input.referenceHigh ?? null,
        source,
        enteredBy: input.enteredBy ?? null,
        createdAt: now,
      },
      verification,
    );
  }

  static restore(props: LabResultProps, verification: LabVerification | null = null) {
    return new LabResult(props, verification);
  }

  get id() {
    return this.props.id;
  }
  get patientId() {
    return this.props.patientId;
  }
  get verification() {
    return this.verificationRecord;
  }

  /** New verification record; null if the result is already verified (idempotent). */
  verify(doctorUserId: string, now: Date): LabVerification | null {
    if (this.verificationRecord) return null;
    return { labResultId: this.props.id, verifiedBy: doctorUserId, verifiedAt: now };
  }

  toSnapshot(): LabResultProps {
    return { ...this.props };
  }

  toJSON() {
    const status: LabVerificationStatus = this.verificationRecord ? 'verified' : 'unverified';
    return {
      ...this.props,
      canonicalUnit: LAB_UNITS[this.props.type].canonical,
      verificationStatus: status,
      verifiedBy: this.verificationRecord?.verifiedBy ?? null,
      verifiedAt: this.verificationRecord?.verifiedAt ?? null,
    };
  }

  /** Freshness at time `now`, per lab type (CLAUDE.md §6, gate K3). Derived, never stored. */
  freshness(now: Date, windows: Record<LabType, number | null> = LAB_FRESHNESS_MONTHS) {
    return labFreshness(
      this.props.type,
      this.props.takenAt.toISOString().slice(0, 10),
      now,
      DEFAULT_TIME_ZONE,
      windows,
    );
  }

  /** API view at time `now`. */
  toView(now: Date, windows: Record<LabType, number | null> = LAB_FRESHNESS_MONTHS) {
    return { ...this.toJSON(), freshness: this.freshness(now, windows) };
  }
}
