import { randomUUID } from 'node:crypto';
import {
  DEFAULT_TIME_ZONE,
  LAB_FRESHNESS_MONTHS,
  labFreshness,
  LAB_UNITS,
  LabType,
  localDateOf,
  toCanonical,
} from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';

type LabResultProps = {
  id: string;
  patientId: string;
  type: LabType;
  value: number; // daxil edilən
  unit: string; // daxil edilən
  canonicalValue: number; // standart vahiddə
  takenAt: Date;
  createdAt: Date;
};

export class LabResult {
  private constructor(private readonly props: LabResultProps) {}

  static create(
    input: {
      patientId: string;
      type: LabType;
      value: number;
      unit: string;
      takenAt: Date; // calendar date, parsed from 'YYYY-MM-DD' (UTC midnight)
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

    let canonicalValue: number;
    try {
      canonicalValue = toCanonical(input.type, input.value, input.unit);
    } catch (e) {
      if (e instanceof RangeError) throw new DomainError(e.message);
      throw e;
    }
    return new LabResult({
      id: randomUUID(),
      patientId: input.patientId,
      type: input.type,
      value: input.value,
      unit: input.unit,
      canonicalValue,
      takenAt: input.takenAt,
      createdAt: now,
    });
  }

  static restore(props: LabResultProps) {
    return new LabResult(props);
  }
  toSnapshot(): LabResultProps {
    return { ...this.props };
  }
  toJSON() {
    return {
      ...this.props,
      canonicalUnit: LAB_UNITS[this.props.type].canonical,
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
