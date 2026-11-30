import { randomUUID } from 'node:crypto';
import {
  DEFAULT_TIME_ZONE,
  LAB_MAX_AGE_MONTHS,
  LAB_UNITS,
  LabType,
  labDateWindow,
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
    const takenOn = input.takenAt.toISOString().slice(0, 10);
    const { earliest, latest } = labDateWindow(now, DEFAULT_TIME_ZONE);
    if (takenOn > latest) {
      throw new DomainError('Analiz tarixi gələcəkdə ola bilməz');
    }
    if (takenOn < earliest) {
      throw new DomainError(
        `Analiz tarixi son ${LAB_MAX_AGE_MONTHS} ay içində olmalıdır (${earliest} və sonra)`,
      );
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
}
