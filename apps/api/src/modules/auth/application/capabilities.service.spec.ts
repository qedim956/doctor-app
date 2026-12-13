import { describe, expect, it } from 'vitest';
import { ConflictError, DomainError, NotFoundError } from '../../../common/errors.js';
import { User } from '../domain/user.js';
import { InMemoryCapabilityRepository, InMemoryUserRepository } from '../infrastructure/in-memory-auth.repositories.js';
import { CapabilitiesService } from './capabilities.service.js';

const NOW = new Date('2026-12-09T10:00:00Z');

async function setup() {
  const users = new InMemoryUserRepository();
  const grants = new InMemoryCapabilityRepository();
  const doctor = User.createDoctor({ email: 'leyla@klinika.az', passwordHash: 'h' }, NOW);
  const patient = User.createPatientAccount({ email: 'aysel@mail.az', temporaryPasswordHash: 'h', patientId: '737a2711-a82e-4414-ae6c-abfcc1f95d44' }, NOW);
  await users.insert(doctor);
  await users.insert(patient);
  return { service: new CapabilitiesService(grants, users), grants, doctor };
}

describe('CapabilitiesService (CLAUDE.md §5)', () => {
  it('grants to a doctor once, lists it, and revoke ends it', async () => {
    const { service, doctor } = await setup();
    await service.grant('leyla@klinika.az', 'clinical_reviewer', null, NOW);
    expect(await service.of(doctor.id)).toEqual(['clinical_reviewer']);
    await expect(service.grant('leyla@klinika.az', 'clinical_reviewer', null, NOW)).rejects.toThrow(ConflictError);
    expect(await service.list()).toMatchObject([{ email: 'leyla@klinika.az', capability: 'clinical_reviewer' }]);
    await service.revoke(doctor.id, 'clinical_reviewer', 'someone', NOW);
    expect(await service.of(doctor.id)).toEqual([]);
    await expect(service.revoke(doctor.id, 'clinical_reviewer', 'someone', NOW)).rejects.toThrow(NotFoundError);
  });

  it('never grants to patients or unknown emails', async () => {
    const { service } = await setup();
    await expect(service.grant('aysel@mail.az', 'admin', null, NOW)).rejects.toThrow(NotFoundError);
    await expect(service.grant('nobody@mail.az', 'admin', null, NOW)).rejects.toThrow(NotFoundError);
  });

  it('an admin cannot revoke their own admin capability', async () => {
    const { service, doctor } = await setup();
    await service.grant('leyla@klinika.az', 'admin', null, NOW);
    await expect(service.revoke(doctor.id, 'admin', doctor.id, NOW)).rejects.toThrow(DomainError);
    expect(await service.of(doctor.id)).toEqual(['admin']);
  });
});
