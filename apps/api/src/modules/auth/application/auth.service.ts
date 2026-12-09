import { timingSafeEqual } from 'node:crypto';
import { localize, msg } from '@clinic/domain';
import { Inject, Injectable } from '@nestjs/common';
import {
  ConflictError,
  DomainError,
  NotFoundError,
  UnauthorizedError,
} from '../../../common/errors.js';
import type { Locale, RegisterDoctorData } from '@clinic/domain';
import { CareTeamService } from '../../care-team/application/care-team.service.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import {
  PASSWORD_RESET_CODE_REPOSITORY,
  type PasswordResetCodeRepository,
  REFRESH_TOKEN_REPOSITORY,
  type RefreshTokenRepository,
  USER_REPOSITORY,
  type UserRepository,
} from '../domain/auth.repositories.js';
import { RESET_CODE_TTL_MS } from '../domain/auth.constants.js';
import { PasswordResetCode } from '../domain/password-reset-code.js';
import { RefreshToken } from '../domain/refresh-token.js';
import { User } from '../domain/user.js';
import {
  type AccessClaims,
  EMAIL_SENDER,
  type EmailSender,
  PASSWORD_HASHER,
  type PasswordHasher,
  SECRETS,
  type Secrets,
  TOKEN_SIGNER,
  type TokenSigner,
} from './ports.js';

export type Session = {
  accessToken: string;
  refreshToken: string;
  user: ReturnType<User['toJSON']>;
};

const BAD_CREDENTIALS = msg('bad_credentials');
const BAD_SESSION = msg('session_expired');
const BAD_RESET_CODE = msg('bad_reset_code');

function sameHex(a: string, b: string): boolean {
  const x = Buffer.from(a, 'hex');
  const y = Buffer.from(b, 'hex');
  return x.length === y.length && timingSafeEqual(x, y);
}

@Injectable()
export class AuthService {
  /** Hash of a random string, verified when the email is unknown: equal timing either way. */
  private dummyHash: Promise<string> | null = null;

  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(REFRESH_TOKEN_REPOSITORY) private readonly refreshTokens: RefreshTokenRepository,
    @Inject(PASSWORD_RESET_CODE_REPOSITORY) private readonly resetCodes: PasswordResetCodeRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(TOKEN_SIGNER) private readonly signer: TokenSigner,
    @Inject(SECRETS) private readonly secrets: Secrets,
    @Inject(EMAIL_SENDER) private readonly email: EmailSender,
    private readonly patients: PatientsService,
    private readonly careTeam: CareTeamService,
  ) {}

  // ---------- sessions ----------

  async login(input: { email: string; password: string }, now: Date): Promise<Session> {
    const user = await this.users.findByEmail(input.email);
    if (!user) {
      this.dummyHash ??= this.hasher.hash(this.secrets.newRefreshToken());
      await this.hasher.verify(input.password, await this.dummyHash);
      throw new UnauthorizedError(BAD_CREDENTIALS);
    }
    if (!(await this.hasher.verify(input.password, user.passwordHash))) {
      throw new UnauthorizedError(BAD_CREDENTIALS);
    }
    await this.assertActive(user);
    return this.startSession(user, now);
  }

  /**
   * Rotation with reuse detection: an already-rotated token coming back means it was
   * copied, so the whole family (every device of that login) is revoked.
   */
  async refresh(refreshToken: string, now: Date): Promise<Session> {
    const current = await this.refreshTokens.findByHash(this.secrets.hashRefreshToken(refreshToken));
    if (!current) throw new UnauthorizedError(BAD_SESSION);

    const status = current.status(now);
    if (status === 'rotated') {
      await this.refreshTokens.revokeFamily(current.familyId, now);
      throw new UnauthorizedError(BAD_SESSION);
    }
    if (status !== 'active') throw new UnauthorizedError(BAD_SESSION);

    const user = await this.users.findById(current.userId);
    if (!user) throw new UnauthorizedError(BAD_SESSION);
    await this.assertActive(user);

    const nextToken = this.secrets.newRefreshToken();
    const next = RefreshToken.issue(
      { userId: user.id, tokenHash: this.secrets.hashRefreshToken(nextToken), familyId: current.familyId },
      now,
    );
    if (!(await this.refreshTokens.rotate(current, next, now))) {
      // A concurrent refresh already used this token: same as reuse.
      await this.refreshTokens.revokeFamily(current.familyId, now);
      throw new UnauthorizedError(BAD_SESSION);
    }
    return { accessToken: await this.signer.signAccess(this.claims(user), now), refreshToken: nextToken, user: user.toJSON() };
  }

  /** Idempotent: an unknown or already revoked token is fine. */
  async logout(refreshToken: string, now: Date): Promise<void> {
    const token = await this.refreshTokens.findByHash(this.secrets.hashRefreshToken(refreshToken));
    if (token) await this.refreshTokens.revokeFamily(token.familyId, now);
  }

  async verifyAccessToken(accessToken: string, now: Date): Promise<AccessClaims | null> {
    return this.signer.verifyAccess(accessToken, now);
  }

  async me(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedError(BAD_SESSION);
    return user.toJSON();
  }

  async setLanguage(userId: string, language: Locale) {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedError(BAD_SESSION);
    const updated = user.withLanguage(language);
    await this.users.updateLanguage(updated);
    return updated.toJSON();
  }

  // ---------- passwords ----------

  /** Also how a patient replaces the temporary password. Logs out other devices. */
  async changePassword(
    userId: string,
    input: { currentPassword: string; newPassword: string },
    now: Date,
  ): Promise<Session> {
    const user = await this.users.findById(userId);
    if (!user) throw new UnauthorizedError(BAD_SESSION);
    if (!(await this.hasher.verify(input.currentPassword, user.passwordHash))) {
      throw new DomainError(msg('current_password_wrong'));
    }
    return this.setPassword(user, input.newPassword, now);
  }

  /** Same response whether or not the email exists (no account enumeration). */
  async forgotPassword(email: string, now: Date): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (!user) return;

    const code = this.secrets.newResetCode();
    await this.resetCodes.insert(
      PasswordResetCode.issue({ userId: user.id, codeHash: this.secrets.hashResetCode(user.id, code) }, now),
    );
    // In the user's chosen language (CLAUDE.md §17).
    await this.email.send({
      to: user.email,
      subject: localize(msg('reset_email_subject'), user.language),
      text: localize(msg('reset_email_body', { code, minutes: RESET_CODE_TTL_MS / 60000 }), user.language),
    });
  }

  async resetPassword(
    input: { email: string; code: string; newPassword: string },
    now: Date,
  ): Promise<Session> {
    const user = await this.users.findByEmail(input.email);
    if (!user) throw new DomainError(BAD_RESET_CODE);

    const latest = await this.resetCodes.findLatestForUser(user.id);
    if (!latest || latest.status(now) !== 'usable') throw new DomainError(BAD_RESET_CODE);

    if (!sameHex(this.secrets.hashResetCode(user.id, input.code), latest.codeHash)) {
      await this.resetCodes.update(latest.withFailedAttempt());
      throw new DomainError(BAD_RESET_CODE);
    }

    await this.resetCodes.update(latest.markUsed(now));
    return this.setPassword(user, input.newPassword, now);
  }

  // ---------- accounts ----------

  // ---------- self-registration ----------

  /** A patient signs up in the app: their own patient record, no doctor yet. */
  async registerPatient(
    input: { email: string; password: string; fullName: string; birthDate: Date; sex: 'male' | 'female' },
    now: Date,
  ): Promise<Session> {
    await this.assertEmailFree(input.email);
    const passwordHash = await this.hasher.hash(input.password);
    const patient = await this.patients.register(
      { fullName: input.fullName, birthDate: input.birthDate, sex: input.sex },
      undefined,
      now,
    );
    const user = User.registerPatient({ email: input.email, patientId: patient.id, passwordHash }, now);
    try {
      await this.users.insert(user);
    } catch (e) {
      await this.patients.delete(patient.id).catch(() => undefined); // email taken meanwhile: no orphan record
      throw e;
    }
    return this.startSession(user, now);
  }

  /** A doctor signs up: profile is `pending` until an administrator approves (CLAUDE.md §14). */
  async registerDoctor(
    input: Omit<RegisterDoctorData, 'workplaces'> & { workplaces: Array<{ clinicName: string; receptionHours?: string }> },
    now: Date,
  ): Promise<Session> {
    await this.assertEmailFree(input.email);
    const user = User.createDoctor({ email: input.email, passwordHash: await this.hasher.hash(input.password) }, now);
    await this.users.insert(user);
    await this.careTeam.setProfile(
      user.id,
      { fullName: input.fullName, degree: input.degree, specialty: input.specialty, workplaces: input.workplaces },
      now,
    );
    return this.startSession(user, now);
  }

  private async assertEmailFree(email: string) {
    if (await this.users.findByEmail(email)) throw new ConflictError(msg('email_taken'));
  }

  /** Used by the create-doctor CLI only. */
  async createDoctor(input: { email: string; password: string }, now: Date) {
    const user = User.createDoctor(
      { email: input.email, passwordHash: await this.hasher.hash(input.password) },
      now,
    );
    await this.users.insert(user);
    return user.toJSON();
  }

  /**
   * Doctor opens an app account for an existing patient. The temporary password is
   * returned ONCE (shown in the panel) and never stored in plain text.
   */
  async openPatientAccount(input: { patientId: string; email: string }, now: Date) {
    await this.patients.get(input.patientId); // NotFoundError → 404
    if (await this.users.findByPatientId(input.patientId)) {
      throw new ConflictError(msg('patient_has_account'));
    }
    const temporaryPassword = this.secrets.newTemporaryPassword();
    const user = User.createPatientAccount(
      {
        email: input.email,
        patientId: input.patientId,
        temporaryPasswordHash: await this.hasher.hash(temporaryPassword),
      },
      now,
    );
    await this.users.insert(user);
    return { user: user.toJSON(), temporaryPassword };
  }

  // ---------- helpers ----------

  private async setPassword(user: User, newPassword: string, now: Date): Promise<Session> {
    const updated = user.withNewPassword(await this.hasher.hash(newPassword), now);
    await this.users.updatePassword(updated);
    await this.refreshTokens.revokeAllForUser(updated.id, now);
    return this.startSession(updated, now);
  }

  /** A patient whose record was (soft) deleted can no longer sign in. */
  private async assertActive(user: User) {
    if (user.role !== 'patient' || user.patientId === null) return;
    try {
      await this.patients.get(user.patientId);
    } catch (e) {
      if (e instanceof NotFoundError) throw new UnauthorizedError(BAD_CREDENTIALS);
      throw e;
    }
  }

  private async startSession(user: User, now: Date): Promise<Session> {
    const refreshToken = this.secrets.newRefreshToken();
    await this.refreshTokens.insert(
      RefreshToken.issue({ userId: user.id, tokenHash: this.secrets.hashRefreshToken(refreshToken) }, now),
    );
    return {
      accessToken: await this.signer.signAccess(this.claims(user), now),
      refreshToken,
      user: user.toJSON(),
    };
  }

  private claims(user: User): AccessClaims {
    return {
      userId: user.id,
      role: user.role,
      patientId: user.patientId,
      mustChangePassword: user.mustChangePassword,
    };
  }
}
