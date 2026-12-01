import { randomUUID } from 'node:crypto';
import {
  FLUID_AMOUNT_MAX_ML,
  FLUID_AMOUNT_MIN_ML,
  type FluidSource,
  FUTURE_TOLERANCE_MS,
} from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';

/** consumedAt is later than now + FUTURE_TOLERANCE_MS (handoff §7, variant D). */
export class FutureConsumedAtError extends DomainError {
  constructor() {
    super('İçmə vaxtı gələcəkdə ola bilməz');
  }
}

type FluidIntakeProps = {
  id: string;
  patientId: string;
  amountMl: number;
  source: FluidSource;
  consumedAt: Date; // UTC instant
  createdAt: Date;
};

export class FluidIntake {
  private constructor(private readonly props: FluidIntakeProps) {}

  /**
   * consumedAt omitted → server `now` ("I just drank"; the phone clock is not used).
   * consumedAt given → accepted up to now + tolerance and stored unchanged (no clamp:
   * a medical fact is not silently rewritten).
   */
  static create(
    input: { patientId: string; amountMl: number; consumedAt?: Date; source?: FluidSource },
    now: Date,
  ): FluidIntake {
    if (
      !Number.isInteger(input.amountMl) ||
      input.amountMl < FLUID_AMOUNT_MIN_ML ||
      input.amountMl > FLUID_AMOUNT_MAX_ML
    ) {
      throw new DomainError(
        `Miqdar ${FLUID_AMOUNT_MIN_ML}–${FLUID_AMOUNT_MAX_ML} ml arasında tam ədəd olmalıdır`,
      );
    }

    const consumedAt = input.consumedAt ?? now;
    if (Number.isNaN(consumedAt.getTime())) {
      throw new DomainError('İçmə vaxtı düzgün deyil');
    }
    if (consumedAt.getTime() > now.getTime() + FUTURE_TOLERANCE_MS) {
      throw new FutureConsumedAtError();
    }

    return new FluidIntake({
      id: randomUUID(),
      patientId: input.patientId,
      amountMl: input.amountMl,
      source: input.source ?? 'drink',
      consumedAt,
      createdAt: now,
    });
  }

  static restore(props: FluidIntakeProps): FluidIntake {
    return new FluidIntake(props);
  }

  get id(): string {
    return this.props.id;
  }

  get patientId(): string {
    return this.props.patientId;
  }

  get amountMl(): number {
    return this.props.amountMl;
  }

  get consumedAt(): Date {
    return this.props.consumedAt;
  }

  toSnapshot(): FluidIntakeProps {
    return { ...this.props };
  }

  toJSON() {
    return { ...this.props };
  }
}
