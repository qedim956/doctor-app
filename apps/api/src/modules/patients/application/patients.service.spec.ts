import { DomainError, NotFoundError } from '../../../common/errors.js';
import { InMemoryPatientRepository } from '../infrastructure/in-memory-patient.repository.js';
import { PatientsService } from './patients.service.js';

describe('PatientsService', () => {
  let service: PatientsService;

  beforeEach(() => {
    service = new PatientsService(new InMemoryPatientRepository());
  });

  it('registers and finds a patient', async () => {
    const p = await service.register({
      fullName: 'Aysel Məmmədova',
      birthDate: new Date('1970-05-01'),
      sex: 'female',
    });
    expect((await service.get(p.id)).id).toBe(p.id);
  });

  it('rejects a birth date in the future', async () => {
    await expect(
      service.register({
        fullName: 'Test',
        birthDate: new Date('2999-01-01'),
        sex: 'male',
      }),
    ).rejects.toThrow(DomainError);
  });

  it('throws NotFoundError for unknown id', async () => {
    await expect(
      service.get('00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow(NotFoundError);
  });

  it('a doctor lists only the patients linked to them (CLAUDE.md §5)', async () => {
    const mine = await service.register({ fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' }, 'doctor-a');
    await service.register({ fullName: 'Kamran Əliyev', birthDate: new Date('1965-03-10'), sex: 'male' }, 'doctor-b');
    await service.register({ fullName: 'Nərmin Həsənova', birthDate: new Date('1980-01-01'), sex: 'female' });
    expect((await service.listForDoctor('doctor-a')).map((p) => p.id)).toEqual([mine.id]);
    expect(await service.doctorHasPatient('doctor-a', mine.id)).toBe(true);
    expect(await service.doctorHasPatient('doctor-b', mine.id)).toBe(false);
  });

  it('deleted patient is not listed and no longer accessible', async () => {
    const p = await service.register(
      { fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' },
      'doctor-a',
    );
    await service.delete(p.id);
    expect(await service.listForDoctor('doctor-a')).toHaveLength(0);
    expect(await service.doctorHasPatient('doctor-a', p.id)).toBe(false);
  });

  it('throws NotFoundError when deleting unknown id', async () => {
    await expect(
      service.delete('00000000-0000-0000-0000-000000000000'),
    ).rejects.toThrow(NotFoundError);
  });
});
