import { NotFoundError } from '../../../common/errors.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import { FutureConsumedAtError } from '../domain/fluid-intake.js';
import { InMemoryFluidIntakeRepository } from '../infrastructure/in-memory-fluid-intake.repository.js';
import { FluidsService } from './fluids.service.js';

const NOW = new Date('2026-11-30T10:00:00.000Z'); // 14:00 on 30 Nov in Baku
const UNKNOWN_ID = '00000000-0000-0000-0000-000000000000';

describe('FluidsService', () => {
  let service: FluidsService;
  let patientId: string;

  beforeEach(async () => {
    const patients = new PatientsService(new InMemoryPatientRepository());
    const patient = await patients.register({
      fullName: 'Aysel Məmmədova',
      birthDate: new Date('1970-05-01'),
      sex: 'female',
    });
    patientId = patient.id;
    service = new FluidsService(new InMemoryFluidIntakeRepository(), patients);
  });

  it('adds an entry and sums today (Baku day), newest first', async () => {
    await service.add(patientId, { amountMl: 250, consumedAt: new Date('2026-11-30T05:00:00Z') }, NOW);
    await service.add(patientId, { amountMl: 300 }, NOW); // "just now"

    const today = await service.today(patientId, NOW);

    expect(today.date).toBe('2026-11-30');
    expect(today.totalMl).toBe(550);
    expect(today.entries.map((e) => e.amountMl)).toEqual([300, 250]);
  });

  it('counts only the Baku calendar day: [20:00Z previous day, 20:00Z today)', async () => {
    await service.add(patientId, { amountMl: 100, consumedAt: new Date('2026-11-29T19:59:59Z') }, NOW); // 23:59:59 on 29 Nov
    await service.add(patientId, { amountMl: 200, consumedAt: new Date('2026-11-29T20:00:00Z') }, NOW); // 00:00 on 30 Nov

    const today = await service.today(patientId, NOW);

    expect(today.totalMl).toBe(200);
  });

  it('returns an empty day with total 0', async () => {
    expect(await service.today(patientId, NOW)).toEqual({ date: '2026-11-30', totalMl: 0, foodWater: null, allMl: 0, entries: [] });
  });

  it("does not mix other patients' entries", async () => {
    const patients = new PatientsService(new InMemoryPatientRepository());
    const a = await patients.register({ fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' });
    const b = await patients.register({ fullName: 'Kamran Əliyev', birthDate: new Date('1965-03-10'), sex: 'male' });
    const svc = new FluidsService(new InMemoryFluidIntakeRepository(), patients);

    await svc.add(a.id, { amountMl: 400 }, NOW);
    await svc.add(b.id, { amountMl: 150 }, NOW);

    expect((await svc.today(a.id, NOW)).totalMl).toBe(400);
  });

  it('stores the source; manual entries default to "drink"', async () => {
    const drink = await service.add(patientId, { amountMl: 200 }, NOW);
    const food = await service.add(patientId, { amountMl: 150, source: 'food' }, NOW);
    expect(drink.toSnapshot().source).toBe('drink');
    expect(food.toSnapshot().source).toBe('food');
  });

  it('void (undo): the entry stops counting but is not deleted; idempotent', async () => {
    const keep = await service.add(patientId, { amountMl: 300 }, NOW);
    const mistake = await service.add(patientId, { amountMl: 2000 }, NOW);

    await service.void(patientId, mistake.id, 'user-1', NOW);
    await service.void(patientId, mistake.id, 'user-1', NOW);

    const today = await service.today(patientId, NOW);
    expect(today.totalMl).toBe(300);
    expect(today.entries.map((e) => e.id)).toEqual([keep.id]);
  });

  it("cannot void another patient's entry or an unknown one (404)", async () => {
    const patients = new PatientsService(new InMemoryPatientRepository());
    const a = await patients.register({ fullName: 'Aysel Məmmədova', birthDate: new Date('1970-05-01'), sex: 'female' });
    const b = await patients.register({ fullName: 'Kamran Əliyev', birthDate: new Date('1965-03-10'), sex: 'male' });
    const svc = new FluidsService(new InMemoryFluidIntakeRepository(), patients);
    const entryOfA = await svc.add(a.id, { amountMl: 250 }, NOW);

    await expect(svc.void(b.id, entryOfA.id, 'user-b', NOW)).rejects.toThrow(NotFoundError);
    await expect(svc.void(a.id, UNKNOWN_ID, 'user-a', NOW)).rejects.toThrow(NotFoundError);
    expect((await svc.today(a.id, NOW)).totalMl).toBe(250);
  });

  it('rejects a future consumedAt beyond the tolerance', async () => {
    await expect(
      service.add(patientId, { amountMl: 250, consumedAt: new Date('2026-11-30T10:06:00Z') }, NOW),
    ).rejects.toThrow(FutureConsumedAtError);
  });

  it('throws NotFoundError for an unknown patient', async () => {
    await expect(service.add(UNKNOWN_ID, { amountMl: 250 }, NOW)).rejects.toThrow(NotFoundError);
    await expect(service.today(UNKNOWN_ID, NOW)).rejects.toThrow(NotFoundError);
  });
});

describe('FluidsService.week', () => {
  it('sums the last 7 local (Baku) days, oldest first, empty days as 0', async () => {
    const patients = new PatientsService(new InMemoryPatientRepository());
    const p = await patients.register({ fullName: 'Week Test', birthDate: new Date('1970-01-01'), sex: 'female' });
    const service = new FluidsService(new InMemoryFluidIntakeRepository(), patients);
    const now = new Date('2026-12-03T10:00:00.000Z');
    await service.add(p.id, { amountMl: 250, consumedAt: new Date('2026-12-03T08:00:00.000Z') }, now);
    await service.add(p.id, { amountMl: 300, consumedAt: new Date('2026-12-02T21:00:00.000Z') }, now); // 01:00 on 12-03 in Baku
    await service.add(p.id, { amountMl: 200, consumedAt: new Date('2026-11-30T10:00:00.000Z') }, now);
    const week = await service.week(p.id, now);
    expect(week).toHaveLength(7);
    expect(week[0]?.date).toBe('2026-11-27');
    expect(week.at(-1)).toEqual({ date: '2026-12-03', totalMl: 550, foodWaterMl: null, allMl: 550 });
    expect(week.find((d) => d.date === '2026-11-30')?.totalMl).toBe(200);
    expect(week.find((d) => d.date === '2026-12-01')?.totalMl).toBe(0);
  });
});
