import { ConflictError, DomainError, NotFoundError, UnauthorizedError } from '../../../common/errors.js';
import { CareTeamService } from '../../care-team/application/care-team.service.js';
import {
  InMemoryDoctorProfileRepository,
  InMemoryLinkRequestRepository,
} from '../../care-team/infrastructure/care-team.repositories.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { RESET_CODE_MAX_ATTEMPTS, RESET_CODE_TTL_MS, REFRESH_TOKEN_TTL_MS } from '../domain/auth.constants.js';
import { CryptoSecrets } from '../infrastructure/crypto-secrets.js';
import {
  InMemoryPasswordResetCodeRepository,
  InMemoryRefreshTokenRepository,
  InMemoryUserRepository,
} from '../infrastructure/in-memory-auth.repositories.js';
import { JoseTokenSigner } from '../infrastructure/jose-token-signer.js';
import { AuthService } from './auth.service.js';
import type { Email, EmailSender, PasswordHasher } from './ports.js';

const NOW = new Date('2026-11-30T10:00:00.000Z');
const at = (ms: number) => new Date(NOW.getTime() + ms);

/** Fast, transparent hasher: the real scrypt one has its own tests. */
const fakeHasher: PasswordHasher = {
  hash: async (p) => `hashed:${p}`,
  verify: async (p, h) => h === `hashed:${p}`,
};

class CapturingEmailSender implements EmailSender {
  readonly sent: Email[] = [];
  async send(email: Email) {
    this.sent.push(email);
  }
  lastCode(): string {
    const m = /kod: (\d{6})/.exec(this.sent.at(-1)?.text ?? '');
    if (!m) throw new Error('no code in last email');
    return m[1];
  }
}

async function setup() {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const patient = await patients.register({
    fullName: 'Aysel Məmmədova',
    birthDate: new Date('1970-05-01'),
    sex: 'female',
  });
  const refreshRepo = new InMemoryRefreshTokenRepository();
  const email = new CapturingEmailSender();
  const signer = new JoseTokenSigner('test-secret-that-is-at-least-32-characters-long');
  const careTeam = new CareTeamService(new InMemoryDoctorProfileRepository(), new InMemoryLinkRequestRepository(), patients);
  const service = new AuthService(
    new InMemoryUserRepository(),
    refreshRepo,
    new InMemoryPasswordResetCodeRepository(),
    fakeHasher,
    signer,
    new CryptoSecrets('pepper-that-is-at-least-32-characters-long'),
    email,
    patients,
    careTeam,
  );
  return { service, patients, careTeam, patientId: patient.id, refreshRepo, email, signer };
}

/** Patient account whose temporary password has already been replaced. */
async function activePatient() {
  const ctx = await setup();
  const { temporaryPassword } = await ctx.service.openPatientAccount(
    { patientId: ctx.patientId, email: 'aysel@mail.az' },
    NOW,
  );
  const first = await ctx.service.login({ email: 'aysel@mail.az', password: temporaryPassword }, NOW);
  await ctx.service.changePassword(
    first.user.id,
    { currentPassword: temporaryPassword, newPassword: 'aysel-parol-1' },
    NOW,
  );
  return { ...ctx, userId: first.user.id };
}

describe('AuthService: patient account (temporary password)', () => {
  it('returns a temporary password once and forces a change on first login', async () => {
    const { service, patientId, signer } = await setup();
    const { user, temporaryPassword } = await service.openPatientAccount(
      { patientId, email: 'aysel@mail.az' },
      NOW,
    );
    expect(temporaryPassword).toHaveLength(12);
    expect(user).toMatchObject({ role: 'patient', patientId, mustChangePassword: true });

    const session = await service.login({ email: 'aysel@mail.az', password: temporaryPassword }, NOW);
    await expect(signer.verifyAccess(session.accessToken, NOW)).resolves.toMatchObject({
      role: 'patient',
      patientId,
      mustChangePassword: true,
    });
  });

  it('after changing the password the flag is cleared in the new token', async () => {
    const { service, signer, patientId } = await setup();
    const { temporaryPassword } = await service.openPatientAccount({ patientId, email: 'aysel@mail.az' }, NOW);
    const first = await service.login({ email: 'aysel@mail.az', password: temporaryPassword }, NOW);

    const changed = await service.changePassword(
      first.user.id,
      { currentPassword: temporaryPassword, newPassword: 'aysel-parol-1' },
      NOW,
    );

    await expect(signer.verifyAccess(changed.accessToken, NOW)).resolves.toMatchObject({ mustChangePassword: false });
    await expect(service.login({ email: 'aysel@mail.az', password: temporaryPassword }, NOW)).rejects.toThrow(
      UnauthorizedError,
    );
  });

  it('rejects a second account for the same patient and an unknown patient', async () => {
    const { service, patientId } = await setup();
    await service.openPatientAccount({ patientId, email: 'aysel@mail.az' }, NOW);
    await expect(service.openPatientAccount({ patientId, email: 'other@mail.az' }, NOW)).rejects.toThrow(ConflictError);
    await expect(
      service.openPatientAccount({ patientId: '00000000-0000-0000-0000-000000000000', email: 'x@mail.az' }, NOW),
    ).rejects.toThrow(NotFoundError);
  });

  it('a soft-deleted patient can no longer log in or refresh', async () => {
    const { service, patients, patientId, refreshRepo } = await activePatient();
    const session = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);
    expect(refreshRepo.rows.size).toBeGreaterThan(0);

    await patients.delete(patientId);

    await expect(service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW)).rejects.toThrow(
      UnauthorizedError,
    );
    await expect(service.refresh(session.refreshToken, NOW)).rejects.toThrow(UnauthorizedError);
  });
});

describe('AuthService.login', () => {
  it('same error for unknown email and wrong password', async () => {
    const { service } = await activePatient();
    const unknown = service.login({ email: 'nobody@mail.az', password: 'x' }, NOW);
    const wrong = service.login({ email: 'aysel@mail.az', password: 'wrong' }, NOW);
    await expect(unknown).rejects.toThrow(UnauthorizedError);
    await expect(wrong).rejects.toThrow(UnauthorizedError);
    await expect(service.login({ email: 'nobody@mail.az', password: 'x' }, NOW)).rejects.toThrow('@bad_credentials');
    await expect(service.login({ email: 'aysel@mail.az', password: 'wrong' }, NOW)).rejects.toThrow('@bad_credentials');
  });

  it('doctor created by the CLI can log in', async () => {
    const { service, signer } = await setup();
    await service.createDoctor({ email: 'hekim@klinika.az', password: 'hekim-parol-1' }, NOW);
    const s = await service.login({ email: 'hekim@klinika.az', password: 'hekim-parol-1' }, NOW);
    await expect(signer.verifyAccess(s.accessToken, NOW)).resolves.toMatchObject({ role: 'doctor', patientId: null });
  });
});

describe('AuthService.refresh (rotation + reuse detection)', () => {
  it('rotates: returns a new refresh token and the old one stops working', async () => {
    const { service } = await activePatient();
    const s1 = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);

    const s2 = await service.refresh(s1.refreshToken, at(1000));
    expect(s2.refreshToken).not.toBe(s1.refreshToken);

    const s3 = await service.refresh(s2.refreshToken, at(2000));
    expect(s3.refreshToken).not.toBe(s2.refreshToken);
  });

  it('reusing an old token revokes the whole family, including the newest token', async () => {
    const { service } = await activePatient();
    const s1 = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);
    const s2 = await service.refresh(s1.refreshToken, at(1000));

    await expect(service.refresh(s1.refreshToken, at(2000))).rejects.toThrow(UnauthorizedError); // reuse
    await expect(service.refresh(s2.refreshToken, at(3000))).rejects.toThrow(UnauthorizedError); // family dead
  });

  it('other logins (devices) survive a reuse in one family', async () => {
    const { service } = await activePatient();
    const phone = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);
    const tablet = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);
    await service.refresh(phone.refreshToken, at(1000));
    await expect(service.refresh(phone.refreshToken, at(2000))).rejects.toThrow(UnauthorizedError);

    await expect(service.refresh(tablet.refreshToken, at(3000))).resolves.toBeDefined();
  });

  it('rejects an expired or unknown token', async () => {
    const { service } = await activePatient();
    const s = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);
    await expect(service.refresh(s.refreshToken, at(REFRESH_TOKEN_TTL_MS))).rejects.toThrow(UnauthorizedError);
    await expect(service.refresh('not-a-token', NOW)).rejects.toThrow(UnauthorizedError);
  });

  it('logout revokes the family and is idempotent', async () => {
    const { service } = await activePatient();
    const s = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);
    await service.logout(s.refreshToken, at(1000));
    await service.logout(s.refreshToken, at(2000));
    await service.logout('unknown', at(2000));
    await expect(service.refresh(s.refreshToken, at(3000))).rejects.toThrow(UnauthorizedError);
  });
});

describe('AuthService.setLanguage (§17)', () => {
  it('defaults to az, stores the choice and returns it on me()', async () => {
    const { service, userId } = await activePatient();
    expect(await service.me(userId)).toMatchObject({ language: 'az' });
    expect(await service.setLanguage(userId, 'ru')).toMatchObject({ language: 'ru' });
    expect(await service.me(userId)).toMatchObject({ language: 'ru' });
  });
});

describe('AuthService.changePassword', () => {
  it('requires the current password', async () => {
    const { service, userId } = await activePatient();
    await expect(
      service.changePassword(userId, { currentPassword: 'wrong', newPassword: 'yeni-parol-22' }, NOW),
    ).rejects.toThrow(DomainError);
  });

  it('logs out every other session', async () => {
    const { service, userId } = await activePatient();
    const other = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);
    await service.changePassword(userId, { currentPassword: 'aysel-parol-1', newPassword: 'yeni-parol-22' }, at(1000));
    await expect(service.refresh(other.refreshToken, at(2000))).rejects.toThrow(UnauthorizedError);
  });
});

describe('AuthService: forgot / reset password', () => {
  it('unknown email: no email sent, no error (no enumeration)', async () => {
    const { service, email } = await activePatient();
    await expect(service.forgotPassword('nobody@mail.az', NOW)).resolves.toBeUndefined();
    expect(email.sent).toHaveLength(0);
  });

  it('emails a 6-digit code that resets the password once and logs out other sessions', async () => {
    const { service, email } = await activePatient();
    const old = await service.login({ email: 'aysel@mail.az', password: 'aysel-parol-1' }, NOW);

    await service.forgotPassword('aysel@mail.az', NOW);
    expect(email.sent[0]).toMatchObject({ to: 'aysel@mail.az', subject: 'Parol bərpası kodu' });
    const code = email.lastCode();

    await service.resetPassword({ email: 'aysel@mail.az', code, newPassword: 'berpa-parol-1' }, at(1000));

    await expect(service.login({ email: 'aysel@mail.az', password: 'berpa-parol-1' }, at(2000))).resolves.toBeDefined();
    await expect(service.refresh(old.refreshToken, at(2000))).rejects.toThrow(UnauthorizedError);
    await expect(
      service.resetPassword({ email: 'aysel@mail.az', code, newPassword: 'yene-parol-1' }, at(3000)),
    ).rejects.toThrow(DomainError); // single use
  });

  it('only the newest code works', async () => {
    const { service, email } = await activePatient();
    await service.forgotPassword('aysel@mail.az', NOW);
    const first = email.lastCode();
    await service.forgotPassword('aysel@mail.az', at(1000));
    const second = email.lastCode();
    if (first === second) return; // 1-in-a-million collision, nothing to check

    await expect(
      service.resetPassword({ email: 'aysel@mail.az', code: first, newPassword: 'berpa-parol-1' }, at(2000)),
    ).rejects.toThrow(DomainError);
    await expect(
      service.resetPassword({ email: 'aysel@mail.az', code: second, newPassword: 'berpa-parol-1' }, at(2000)),
    ).resolves.toBeDefined();
  });

  it('expires after the TTL', async () => {
    const { service, email } = await activePatient();
    await service.forgotPassword('aysel@mail.az', NOW);
    await expect(
      service.resetPassword(
        { email: 'aysel@mail.az', code: email.lastCode(), newPassword: 'berpa-parol-1' },
        at(RESET_CODE_TTL_MS),
      ),
    ).rejects.toThrow(DomainError);
  });

  it(`locks after ${RESET_CODE_MAX_ATTEMPTS} wrong codes, even the right code then fails`, async () => {
    const { service, email } = await activePatient();
    await service.forgotPassword('aysel@mail.az', NOW);
    const right = email.lastCode();
    const wrong = right === '000000' ? '111111' : '000000';

    for (let i = 0; i < RESET_CODE_MAX_ATTEMPTS; i++) {
      await expect(
        service.resetPassword({ email: 'aysel@mail.az', code: wrong, newPassword: 'berpa-parol-1' }, NOW),
      ).rejects.toThrow(DomainError);
    }
    await expect(
      service.resetPassword({ email: 'aysel@mail.az', code: right, newPassword: 'berpa-parol-1' }, NOW),
    ).rejects.toThrow(DomainError);
  });
});

describe('AuthService: self-registration', () => {
  const patientInput = {
    email: 'nermin@mail.az',
    password: 'nermin-parol-1',
    fullName: 'Nərmin Həsənova',
    birthDate: new Date('1985-02-10'),
    sex: 'female' as const,
  };

  it('a patient gets their own record and a session, without a temporary password', async () => {
    const { service, patients } = await setup();
    const session = await service.registerPatient(patientInput, NOW);
    expect(session.user).toMatchObject({ role: 'patient', mustChangePassword: false });
    expect(session.user.patientId).not.toBeNull();
    expect((await patients.get(session.user.patientId ?? '')).toSnapshot().fullName).toBe('Nərmin Həsənova');
    await expect(service.login({ email: 'nermin@mail.az', password: 'nermin-parol-1' }, NOW)).resolves.toBeDefined();
  });

  it('an email that is already used is refused', async () => {
    const { service } = await setup();
    await service.registerPatient(patientInput, NOW);
    await expect(service.registerPatient(patientInput, NOW)).rejects.toThrow(ConflictError);
  });

  it('a doctor is created with a pending profile: not listed for patients until approved (CLAUDE.md §14)', async () => {
    const { service, careTeam } = await setup();
    const session = await service.registerDoctor(
      {
        email: 'leyla@klinika.az',
        password: 'leyla-parol-1',
        fullName: 'Dr. Leyla Əliyeva',
        degree: 'Ali kateqoriyalı həkim',
        specialty: 'Nefroloq',
        workplaces: [{ clinicName: 'Mərkəzi Klinika', receptionHours: 'B.e.–Cümə 09:00–13:00' }, { clinicName: 'Ailə Klinikası' }],
      },
      NOW,
    );
    expect(session.user.role).toBe('doctor');
    expect(await careTeam.getProfile(session.user.id)).toMatchObject({
      approvalStatus: 'pending',
      workplaces: [
        { clinicName: 'Mərkəzi Klinika', receptionHours: 'B.e.–Cümə 09:00–13:00' },
        { clinicName: 'Ailə Klinikası', receptionHours: null },
      ],
    });
    expect(await careTeam.directory()).toEqual([]);
    await careTeam.setApproval(session.user.id, 'approved', NOW);
    expect((await careTeam.directory()).map((d) => d.fullName)).toEqual(['Dr. Leyla Əliyeva']);
  });
});
