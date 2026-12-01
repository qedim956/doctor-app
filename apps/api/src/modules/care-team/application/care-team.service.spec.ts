import { ConflictError, NotFoundError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import {
  InMemoryDoctorProfileRepository,
  InMemoryLinkRequestRepository,
} from '../infrastructure/care-team.repositories.js';
import { CareTeamService } from './care-team.service.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const DR_A = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const DR_B = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const PATIENT_USER = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

async function setup() {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const service = new CareTeamService(new InMemoryDoctorProfileRepository(), new InMemoryLinkRequestRepository(), patients);
  const work = [{ clinicName: 'Mərkəzi Klinika', receptionHours: undefined }];
  await service.setProfile(DR_A, { fullName: 'Dr. Leyla Əliyeva', degree: 'Ali kateqoriya', specialty: 'Nefroloq', workplaces: work }, NOW);
  await service.setProfile(DR_B, { fullName: 'Dr. Murad Həsənov', degree: 'Birinci kateqoriya', specialty: 'Endokrinoloq', workplaces: work }, NOW);
  await service.setApproval(DR_A, 'approved', NOW);
  await service.setApproval(DR_B, 'approved', NOW);
  const patient = await patients.register({ fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' }, undefined, NOW);
  return { service, patients, patientId: patient.id };
}

const statusOf = async (service: CareTeamService, patientId: string, doctorId: string) =>
  (await service.careTeam(patientId)).find((r) => r.doctor.id === doctorId)?.status;

describe('CareTeamService (CLAUDE.md §5: patient chooses, doctor accepts)', () => {
  it('the directory shows the public profile only (no account data)', async () => {
    const { service } = await setup();
    expect(await service.directory()).toEqual([
      { id: DR_A, fullName: 'Dr. Leyla Əliyeva', degree: 'Ali kateqoriya', specialty: 'Nefroloq', workplaces: [{ clinicName: 'Mərkəzi Klinika', receptionHours: null }] },
      { id: DR_B, fullName: 'Dr. Murad Həsənov', degree: 'Birinci kateqoriya', specialty: 'Endokrinoloq', workplaces: [{ clinicName: 'Mərkəzi Klinika', receptionHours: null }] },
    ]);
  });

  it('a pending or rejected doctor is not listed and cannot be requested (CLAUDE.md §14)', async () => {
    const { service, patientId } = await setup();
    await service.setApproval(DR_B, 'rejected', NOW);
    expect((await service.directory()).map((d) => d.id)).toEqual([DR_A]);
    await expect(service.request(patientId, DR_B, PATIENT_USER, NOW)).rejects.toThrow(NotFoundError);
  });

  it('editing the profile keeps the approval status', async () => {
    const { service } = await setup();
    await service.setProfile(DR_A, { fullName: 'Dr. Leyla Əliyeva', degree: 'Professor', specialty: 'Nefroloq', workplaces: [{ clinicName: 'Yeni Klinika' }] }, NOW);
    expect(await service.getProfile(DR_A)).toMatchObject({ degree: 'Professor', approvalStatus: 'approved' });
  });

  it('request → pending; the doctor has no access until accepting', async () => {
    const { service, patients, patientId } = await setup();
    const request = await service.request(patientId, DR_A, PATIENT_USER, NOW);
    expect(await statusOf(service, patientId, DR_A)).toBe('pending');
    expect(await patients.doctorHasPatient(DR_A, patientId)).toBe(false);

    const incoming = await service.incoming(DR_A, NOW);
    expect(incoming).toEqual([
      { id: request.id, createdAt: NOW, patient: { id: patientId, fullName: 'Aysel Məmmədova', age: 56, sex: 'female' } },
    ]);

    await service.accept(request.id, DR_A, NOW);
    expect(await patients.doctorHasPatient(DR_A, patientId)).toBe(true);
    expect(await statusOf(service, patientId, DR_A)).toBe('linked');
    expect(await service.incoming(DR_A, NOW)).toEqual([]);
  });

  it('decline → no access; the patient can ask again', async () => {
    const { service, patients, patientId } = await setup();
    const request = await service.request(patientId, DR_A, PATIENT_USER, NOW);
    await service.decline(request.id, DR_A, NOW);
    expect(await patients.doctorHasPatient(DR_A, patientId)).toBe(false);
    expect(await statusOf(service, patientId, DR_A)).toBe('available');
    await expect(service.request(patientId, DR_A, PATIENT_USER, NOW)).resolves.toMatchObject({ status: 'pending' });
  });

  it('one pending request per doctor; no request to a doctor already linked', async () => {
    const { service, patientId } = await setup();
    const request = await service.request(patientId, DR_A, PATIENT_USER, NOW);
    await expect(service.request(patientId, DR_A, PATIENT_USER, NOW)).rejects.toThrow(ConflictError);
    await service.accept(request.id, DR_A, NOW);
    await expect(service.request(patientId, DR_A, PATIENT_USER, NOW)).rejects.toThrow(ConflictError);
  });

  it('another doctor cannot see or decide the request', async () => {
    const { service, patientId } = await setup();
    const request = await service.request(patientId, DR_A, PATIENT_USER, NOW);
    expect(await service.incoming(DR_B, NOW)).toEqual([]);
    await expect(service.accept(request.id, DR_B, NOW)).rejects.toThrow(NotFoundError);
  });

  it('a decided or cancelled request cannot be decided again', async () => {
    const { service, patientId } = await setup();
    const request = await service.request(patientId, DR_A, PATIENT_USER, NOW);
    await service.cancel(patientId, request.id, PATIENT_USER, NOW);
    await expect(service.accept(request.id, DR_A, NOW)).rejects.toThrow(ConflictError);
  });

  it('the patient removes a doctor: access ends', async () => {
    const { service, patients, patientId } = await setup();
    const request = await service.request(patientId, DR_A, PATIENT_USER, NOW);
    await service.accept(request.id, DR_A, NOW);
    await service.removeDoctor(patientId, DR_A, NOW);
    expect(await patients.doctorHasPatient(DR_A, patientId)).toBe(false);
    expect(await statusOf(service, patientId, DR_A)).toBe('available');
  });

  it('only doctors with a profile can be requested', async () => {
    const { service, patientId } = await setup();
    await expect(
      service.request(patientId, 'dddddddd-dddd-4ddd-8ddd-dddddddddddd', PATIENT_USER, NOW),
    ).rejects.toThrow(NotFoundError);
  });
});
