import type { CallHandler, ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { firstValueFrom, of, throwError } from 'rxjs';
import { Audit } from '../../../common/audit/audit.decorator.js';
import type { AuthUser } from '../../../common/auth/decorators.js';
import { ForbiddenError, NotFoundError } from '../../../common/errors.js';
import { AuditService } from '../application/audit.service.js';
import type { AuditRepository } from '../domain/audit-event.js';
import { InMemoryAuditRepository } from '../infrastructure/drizzle-audit.repository.js';
import { type AuditRequest, AuditInterceptor } from './audit.interceptor.js';

const PATIENT = '737a2711-a82e-4414-ae6c-abfcc1f95d44';
const doctor: AuthUser = { userId: 'd1', role: 'doctor', patientId: null, mustChangePassword: false };

class TestController {
  @Audit('labs.read') read() {}
  @Audit('patient.create', { patientFromResult: 'id' }) create() {}
  @Audit('patient.read', { patientParam: 'id' }) byId() {}
  notAudited() {}
}

function setup(repo: AuditRepository = new InMemoryAuditRepository()) {
  const interceptor = new AuditInterceptor(new Reflector(), new AuditService(repo));
  const run = (handler: keyof TestController, req: Partial<AuditRequest>, result: CallHandler) => {
    const context = {
      getHandler: () => TestController.prototype[handler],
      getClass: () => TestController,
      switchToHttp: () => ({ getRequest: () => ({ method: 'GET', params: {}, user: doctor, ...req }) }),
    } as unknown as ExecutionContext;
    return firstValueFrom(interceptor.intercept(context, result));
  };
  return { run, repo };
}

const ok = (value: unknown): CallHandler => ({ handle: () => of(value) });
const fail = (e: unknown): CallHandler => ({ handle: () => throwError(() => e) });

describe('AuditInterceptor (CLAUDE.md §19)', () => {
  it('records a success with actor, action, patient and the route pattern only', async () => {
    const repo = new InMemoryAuditRepository();
    const { run } = setup(repo);
    await run('read', { params: { patientId: PATIENT }, route: { path: '/patients/:patientId/labs' } }, ok([{ value: 987.654 }]));
    expect(repo.events).toEqual([
      expect.objectContaining({
        actorUserId: 'd1',
        actorRole: 'doctor',
        action: 'labs.read',
        patientId: PATIENT,
        outcome: 'success',
        route: 'GET /patients/:patientId/labs',
      }),
    ]);
    expect(JSON.stringify(repo.events)).not.toContain('987.654'); // no medical values (a value that can't appear in a timestamp)
  });

  it('takes the patient id from the result for creates, or from a custom param', async () => {
    const repo = new InMemoryAuditRepository();
    const { run } = setup(repo);
    await run('create', {}, ok({ id: PATIENT, fullName: 'X' }));
    await run('byId', { params: { id: PATIENT } }, ok({}));
    expect(repo.events.map((e) => e.patientId)).toEqual([PATIENT, PATIENT]);
  });

  it('records a failure with its status and re-throws the original error', async () => {
    const repo = new InMemoryAuditRepository();
    const { run } = setup(repo);
    const error = new NotFoundError('Xəstə tapılmadı');
    await expect(run('read', { params: { patientId: PATIENT } }, fail(error))).rejects.toBe(error);
    await expect(run('read', {}, fail(new ForbiddenError('x')))).rejects.toThrow(ForbiddenError);
    expect(repo.events.map((e) => [e.outcome, e.statusCode])).toEqual([
      ['failure', 404],
      ['failure', 403],
    ]);
  });

  it('ignores a malformed patient id and routes without @Audit', async () => {
    const repo = new InMemoryAuditRepository();
    const { run } = setup(repo);
    await run('read', { params: { patientId: 'not-a-uuid' } }, ok(null));
    await run('notAudited', {}, ok(null));
    expect(repo.events).toHaveLength(1);
    expect(repo.events[0]?.patientId).toBeNull();
  });

  it('a failing audit write does not fail the request', async () => {
    const broken: AuditRepository = { insert: async () => Promise.reject(new Error('db down')) };
    const { run } = setup(broken);
    await expect(run('read', {}, ok('result'))).resolves.toBe('result');
  });
});
