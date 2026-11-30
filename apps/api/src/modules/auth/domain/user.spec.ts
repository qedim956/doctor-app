import { DomainError } from '../../../common/errors.js';
import { User } from './user.js';

const NOW = new Date('2026-11-30T10:00:00.000Z');
const LATER = new Date('2026-12-01T10:00:00.000Z');
const PATIENT_ID = '737a2711-a82e-4414-ae6c-abfcc1f95d44';
const OTHER_PATIENT_ID = '11111111-1111-1111-1111-111111111111';

const patientAccount = () =>
  User.createPatientAccount(
    { email: 'aysel@mail.az', patientId: PATIENT_ID, temporaryPasswordHash: 'temp-hash' },
    NOW,
  );

describe('User.createDoctor', () => {
  it('creates a doctor without patient link or forced password change', () => {
    const s = User.createDoctor({ email: 'hekim@klinika.az', passwordHash: 'hash' }, NOW).toSnapshot();
    expect(s).toMatchObject({
      email: 'hekim@klinika.az',
      role: 'doctor',
      patientId: null,
      mustChangePassword: false,
      createdAt: NOW,
      passwordChangedAt: NOW,
    });
  });

  it.each(['Hekim@Klinika.az', ' hekim@klinika.az', 'hekim'])('rejects non-normalized email %j', (email) => {
    expect(() => User.createDoctor({ email, passwordHash: 'hash' }, NOW)).toThrow(DomainError);
  });

  it('rejects an empty password hash', () => {
    expect(() => User.createDoctor({ email: 'hekim@klinika.az', passwordHash: '' }, NOW)).toThrow(DomainError);
  });
});

describe('User.createPatientAccount', () => {
  it('links the patient and forces a password change', () => {
    const s = patientAccount().toSnapshot();
    expect(s).toMatchObject({ role: 'patient', patientId: PATIENT_ID, mustChangePassword: true });
  });
});

describe('User.withNewPassword', () => {
  it('replaces the hash, clears the flag and records the time, without mutating the original', () => {
    const original = patientAccount();
    const updated = original.withNewPassword('new-hash', LATER);

    expect(updated.toSnapshot()).toMatchObject({
      passwordHash: 'new-hash',
      mustChangePassword: false,
      passwordChangedAt: LATER,
    });
    expect(original.mustChangePassword).toBe(true);
    expect(original.passwordHash).toBe('temp-hash');
  });
});

describe('User.canAccessPatient', () => {
  it('lets a doctor access any patient', () => {
    const doctor = User.createDoctor({ email: 'hekim@klinika.az', passwordHash: 'hash' }, NOW);
    expect(doctor.canAccessPatient(PATIENT_ID)).toBe(true);
    expect(doctor.canAccessPatient(OTHER_PATIENT_ID)).toBe(true);
  });

  it('lets a patient access only their own record', () => {
    const patient = patientAccount();
    expect(patient.canAccessPatient(PATIENT_ID)).toBe(true);
    expect(patient.canAccessPatient(OTHER_PATIENT_ID)).toBe(false);
  });
});

describe('User.toJSON', () => {
  it('never contains the password hash', () => {
    const json = JSON.stringify(patientAccount());
    expect(json).not.toContain('temp-hash');
    expect(json).not.toContain('passwordHash');
  });
});
