import { randomUUID } from 'node:crypto';
import { DomainError } from '../../../common/errors.js';
import { calcAge, msg } from '@clinic/domain';

export type Sex = 'male' | 'female';

type PatientProps = {
  id: string;
  fullName: string;
  birthDate: Date;
  sex: Sex;
  createdAt: Date;
};

export class Patient {
  private constructor(private readonly props: PatientProps) {}

  static create(
    input: { fullName: string; birthDate: Date; sex: Sex },
    now = new Date(),
  ) {
    const fullName = input.fullName?.trim() ?? '';
    if (fullName.length < 2)
      throw new DomainError(msg('name_min', { min: 2 }));
    if (Number.isNaN(input.birthDate.getTime()) || input.birthDate > now) {
      throw new DomainError(msg('birth_date_invalid'));
    }
    if (input.sex !== 'male' && input.sex !== 'female') {
      throw new DomainError(msg('sex_invalid'));
    }
    return new Patient({
      id: randomUUID(),
      fullName,
      birthDate: input.birthDate,
      sex: input.sex,
      createdAt: now,
    });
  }

  static restore(props: PatientProps) {
    return new Patient(props);
  }

  get id() {
    return this.props.id;
  }

  toSnapshot(): PatientProps {
    return { ...this.props }; // DB-yə yazanda: yalnız saxlanan sahələr
  }

  /** API view: age on the date of `now` (was wrongly computed at creation). */
  toView(now: Date) {
    return { ...this.props, age: calcAge(this.props.birthDate, now) };
  }

  toJSON() {
    return this.toView(new Date());
  }
}
