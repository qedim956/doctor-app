import { randomUUID } from 'node:crypto';
import { DEFAULT_LOCALE, type Locale, type UserRole, msg } from '@clinic/domain';
import { DomainError } from '../../../common/errors.js';

type UserProps = {
  id: string;
  email: string; // trimmed + lowercased (emailSchema)
  passwordHash: string;
  role: UserRole;
  patientId: string | null; // set only for role 'patient'
  mustChangePassword: boolean; // true while the doctor-issued temporary password is in use
  createdAt: Date;
  passwordChangedAt: Date;
  language: Locale; // preferred UI language (§17)
};

function assertEmail(email: string) {
  if (email !== email.trim().toLowerCase() || !email.includes('@')) {
    throw new DomainError(msg('email_invalid'));
  }
}

function assertHash(hash: string) {
  if (hash.length === 0) throw new DomainError('Parol hash-i boşdur');
}

export class User {
  private constructor(private readonly props: UserProps) {}

  static createDoctor(input: { email: string; passwordHash: string }, now: Date): User {
    assertEmail(input.email);
    assertHash(input.passwordHash);
    return new User({
      id: randomUUID(),
      email: input.email,
      passwordHash: input.passwordHash,
      role: 'doctor',
      patientId: null,
      mustChangePassword: false,
      createdAt: now,
      passwordChangedAt: now,
      language: DEFAULT_LOCALE,
    });
  }

  /** Account opened by a doctor with a one-time temporary password the patient must replace. */
  static createPatientAccount(
    input: { email: string; patientId: string; temporaryPasswordHash: string },
    now: Date,
  ): User {
    assertEmail(input.email);
    assertHash(input.temporaryPasswordHash);
    return new User({
      id: randomUUID(),
      email: input.email,
      passwordHash: input.temporaryPasswordHash,
      role: 'patient',
      patientId: input.patientId,
      mustChangePassword: true,
      createdAt: now,
      passwordChangedAt: now,
      language: DEFAULT_LOCALE,
    });
  }

  /** Patient who signed up in the app with their own password. */
  static registerPatient(input: { email: string; patientId: string; passwordHash: string }, now: Date): User {
    assertEmail(input.email);
    assertHash(input.passwordHash);
    return new User({
      id: randomUUID(),
      email: input.email,
      passwordHash: input.passwordHash,
      role: 'patient',
      patientId: input.patientId,
      mustChangePassword: false,
      createdAt: now,
      passwordChangedAt: now,
      language: DEFAULT_LOCALE,
    });
  }

  static restore(props: UserProps): User {
    return new User(props);
  }

  /** Password set by the user (change or reset): clears the temporary-password flag. */
  withNewPassword(passwordHash: string, now: Date): User {
    assertHash(passwordHash);
    return new User({ ...this.props, passwordHash, mustChangePassword: false, passwordChangedAt: now });
  }

  /** Preferred UI language; nothing clinical depends on it. */
  withLanguage(language: Locale): User {
    return new User({ ...this.props, language });
  }

  get id() {
    return this.props.id;
  }
  get email() {
    return this.props.email;
  }
  get language() {
    return this.props.language;
  }

  get role() {
    return this.props.role;
  }
  get patientId() {
    return this.props.patientId;
  }
  get passwordHash() {
    return this.props.passwordHash;
  }
  get mustChangePassword() {
    return this.props.mustChangePassword;
  }

  toSnapshot(): UserProps {
    return { ...this.props };
  }

  /** Never exposes the password hash. */
  toJSON() {
    const { passwordHash: _hidden, ...rest } = this.props;
    return rest;
  }
}
