import { describe, expect, it } from 'vitest';
import type { AuthUser } from '../../../common/auth/decorators.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { InMemoryPatientRepository } from '../../patients/infrastructure/in-memory-patient.repository.js';
import type { PushMessage, PushSender } from '../domain/push.js';
import { DisabledPushSender, ExpoPushSender, InMemoryPushTokenRepository } from '../infrastructure/push.repositories.js';
import { NotificationsService } from './notifications.service.js';

const NOW = new Date('2026-12-19T10:00:00Z');
const T1 = 'ExponentPushToken[aaaaaaaaaaaaaaaaaaaaaa]';
const T2 = 'ExponentPushToken[bbbbbbbbbbbbbbbbbbbbbb]';
const DOCTOR = '00000000-0000-4000-8000-0000000000d1';
const OTHER_DOCTOR = '00000000-0000-4000-8000-0000000000d2';

async function setup(sender: PushSender = new DisabledPushSender()) {
  const patients = new PatientsService(new InMemoryPatientRepository());
  const p = await patients.register({ fullName: 'Test Xəstə', birthDate: new Date('1970-01-01'), sex: 'female' }, DOCTOR, NOW);
  const tokens = new InMemoryPushTokenRepository();
  const service = new NotificationsService(tokens, sender, patients);
  const patientUser: AuthUser = { userId: '00000000-0000-4000-8000-0000000000a1', role: 'patient', patientId: p.id, mustChangePassword: false };
  const doctorUser: AuthUser = { userId: DOCTOR, role: 'doctor', patientId: null, mustChangePassword: false };
  return { service, tokens, sender, patientId: p.id, patientUser, doctorUser };
}

describe('NotificationsService (CLAUDE.md §18)', () => {
  it('reaches the patient by patient id, in the device language, with a generic text and no health data', async () => {
    const s = await setup();
    await s.service.register(s.patientUser, { token: T1, platform: 'android', language: 'ru' }, NOW);
    await s.service.notifyPatient(s.patientId, 'plan_approved');
    const sent = (s.sender as DisabledPushSender).sent;
    expect(sent).toEqual([{ to: T1, title: 'NefroDoc', body: 'Врач утвердил новое меню.', data: { kind: 'plan_approved' } }]);
  });

  it('reaches only the doctors linked to the patient', async () => {
    const s = await setup();
    await s.service.register(s.doctorUser, { token: T1, platform: 'ios', language: 'az' }, NOW);
    await s.service.register({ ...s.doctorUser, userId: OTHER_DOCTOR }, { token: T2, platform: 'ios', language: 'az' }, NOW);
    await s.service.notifyDoctorsOf(s.patientId, 'plan_for_review');
    expect((s.sender as DisabledPushSender).sent.map((m) => m.to)).toEqual([T1]);
  });

  it('logout stops the device; a device moves to the account that signed in last', async () => {
    const s = await setup();
    await s.service.register(s.patientUser, { token: T1, platform: 'android', language: 'az' }, NOW);
    await s.service.register(s.doctorUser, { token: T1, platform: 'android', language: 'az' }, NOW);
    await s.service.notifyPatient(s.patientId, 'plan_approved');
    expect((s.sender as DisabledPushSender).sent).toHaveLength(0);
    await s.service.unregister(s.patientUser, T1, NOW); // not this user's device any more: no effect
    await s.service.notifyUser(DOCTOR, 'link_request');
    expect((s.sender as DisabledPushSender).sent).toHaveLength(1);
    await s.service.unregister(s.doctorUser, T1, NOW);
    await s.service.notifyUser(DOCTOR, 'link_request');
    expect((s.sender as DisabledPushSender).sent).toHaveLength(1);
  });

  it('a failing push service never throws; tokens it reports as unregistered are revoked', async () => {
    const failing: PushSender = { send: async () => { throw new Error('down'); } };
    const s = await setup(failing);
    await s.service.register(s.patientUser, { token: T1, platform: 'android', language: 'az' }, NOW);
    await expect(s.service.notifyPatient(s.patientId, 'plan_approved')).resolves.toBeUndefined();

    const gone: PushSender = { send: async (m: PushMessage[]) => ({ unregistered: m.map((x) => x.to) }) };
    const s2 = await setup(gone);
    await s2.service.register(s2.patientUser, { token: T1, platform: 'android', language: 'az' }, NOW);
    await s2.service.notifyPatient(s2.patientId, 'plan_approved');
    expect(await s2.tokens.activeForPatient(s2.patientId)).toEqual([]);
  });

  it('Expo sender: batches, sends only token/title/body/kind, reads DeviceNotRegistered', async () => {
    const calls: unknown[] = [];
    const fake = (async (_url: string, init: RequestInit) => {
      const body = JSON.parse(String(init.body)) as unknown[];
      calls.push(body);
      return new Response(JSON.stringify({ data: body.map((_, i) => (i === 0 ? { status: 'error', details: { error: 'DeviceNotRegistered' } } : { status: 'ok' })) }));
    }) as typeof fetch;
    const sender = new ExpoPushSender(undefined, fake);
    const r = await sender.send([
      { to: T1, title: 'NefroDoc', body: 'x', data: { kind: 'plan_approved' } },
      { to: T2, title: 'NefroDoc', body: 'x', data: { kind: 'plan_approved' } },
    ]);
    expect(r.unregistered).toEqual([T1]);
    expect(calls[0]).toEqual([
      { to: T1, title: 'NefroDoc', body: 'x', data: { kind: 'plan_approved' }, sound: 'default', priority: 'high' },
      { to: T2, title: 'NefroDoc', body: 'x', data: { kind: 'plan_approved' }, sound: 'default', priority: 'high' },
    ]);
  });
});
