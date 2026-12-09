import { createClinicalNoteSchema } from '@clinic/domain';
import { NotFoundError } from '../../../common/errors.js';
import { CareTeamService } from '../../care-team/application/care-team.service.js';
import {
  InMemoryDoctorProfileRepository,
  InMemoryLinkRequestRepository,
} from '../../care-team/infrastructure/care-team.repositories.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { InMemoryClinicalNoteRepository } from '../infrastructure/clinical-note.repositories.js';
import { ClinicalNotesService } from './clinical-notes.service.js';

const NOW = new Date('2026-12-01T10:00:00.000Z');
const LATER = new Date('2026-12-02T10:00:00.000Z');
const DR = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';

async function setup() {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const careTeam = new CareTeamService(new InMemoryDoctorProfileRepository(), new InMemoryLinkRequestRepository(), patients);
  await careTeam.setProfile(DR, { fullName: 'Dr. Leyla Əliyeva', degree: 'Ali kateqoriya', specialty: 'Nefroloq', workplaces: [{ clinicName: 'Klinika' }] }, NOW);
  const patient = await patients.register({ fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' }, DR, NOW);
  const repo = new InMemoryClinicalNoteRepository();
  return { service: new ClinicalNotesService(repo, patients, careTeam), repo, patientId: patient.id };
}

describe('ClinicalNotesService (CLAUDE.md §13)', () => {
  it('stores notes insert-only and lists them newest first with the author name (no email)', async () => {
    const { service, repo, patientId } = await setup();
    await service.add(patientId, DR, '  Kaliumu 2 həftədən sonra təkrarlayın  ', NOW);
    await service.add(patientId, DR, 'Maye qəbulu izlənsin', LATER);
    const { items: notes } = await service.list(patientId);
    expect(notes.map((n) => n.text)).toEqual(['Maye qəbulu izlənsin', 'Kaliumu 2 həftədən sonra təkrarlayın']);
    expect(notes[0]?.author).toEqual({ id: DR, fullName: 'Dr. Leyla Əliyeva' });
    expect(repo.rows).toHaveLength(2);
  });

  it('404 for an unknown patient', async () => {
    const { service } = await setup();
    await expect(service.list('00000000-0000-4000-8000-000000000000')).rejects.toThrow(NotFoundError);
  });

  it('rejects an empty note', () => {
    expect(createClinicalNoteSchema.safeParse({ text: '   ' }).success).toBe(false);
  });
});
