import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AllowPendingPasswordChange,
  type AuthUser,
  OwnPatient,
  Public,
  type RequestWithUser,
  RequireCapability,
  Roles,
} from '../../../common/auth/decorators.js';
import {
  ForbiddenError,
  PasswordChangeRequiredError,
  UnauthorizedError,
} from '../../../common/errors.js';
import type { AuditService } from '../../audit/application/audit.service.js';
import type { PatientsService } from '../../patients/application/patients.service.js';
import type { AuthService } from '../application/auth.service.js';
import type { CapabilitiesService } from '../application/capabilities.service.js';
import { AuthGuard } from './auth.guard.js';

const ME = '737a2711-a82e-4414-ae6c-abfcc1f95d44';
const OTHER = '11111111-1111-1111-1111-111111111111';

const patient: AuthUser = { userId: 'u1', role: 'patient', patientId: ME, mustChangePassword: false };
const doctor: AuthUser = { userId: 'd1', role: 'doctor', patientId: null, mustChangePassword: false };
const pending: AuthUser = { ...patient, mustChangePassword: true };

/** Token "t:<name>" → those claims; anything else → invalid. */
const TOKENS: Record<string, AuthUser> = { 't:patient': patient, 't:doctor': doctor, 't:pending': pending };
const fakeAuth = {
  verifyAccessToken: async (token: string) => TOKENS[token] ?? null,
} satisfies Pick<AuthService, 'verifyAccessToken'>;

class TestController {
  @Public() open() {}
  anyUser() {}
  @AllowPendingPasswordChange() me() {}
  @Roles('doctor') doctorOnly() {}
  @OwnPatient() patientData() {}
  @Roles('doctor', 'patient') @OwnPatient('id') patientById() {}
  @Roles('doctor') @RequireCapability('admin') adminOnly() {}
}

function ctx(handler: keyof TestController, token?: string, params: Record<string, string> = {}) {
  const req: RequestWithUser & { method: string; route: { path: string } } = {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    params,
    method: 'GET',
    route: { path: '/patients/:patientId/labs' },
  };
  const context = {
    getHandler: () => TestController.prototype[handler],
    getClass: () => TestController,
    switchToHttp: () => ({ getRequest: () => req }),
  };
  // Minimal stand-in: the guard only uses the three methods above.
  return { context: context as unknown as ExecutionContext, req };
}

/** The doctor "d1" is linked to OTHER only. */
const fakePatients = {
  doctorHasPatient: async (doctorUserId: string, patientId: string) => doctorUserId === 'd1' && patientId === OTHER,
} satisfies Pick<PatientsService, 'doctorHasPatient'>;

const audited: Array<Parameters<AuditService['record']>[0]> = [];
const fakeAudit = {
  record: async (event: Parameters<AuditService['record']>[0]) => {
    audited.push(event);
  },
} satisfies Pick<AuditService, 'record'>;

/** Only "d1" holds admin. */
const fakeCapabilities = {
  of: async (userId: string) => (userId === 'd1' ? (['admin'] as const).slice() : []),
} satisfies Pick<CapabilitiesService, 'of'>;

// The guard only calls the methods above, so the narrow fakes are enough.
const guard = new AuthGuard(
  new Reflector(),
  fakeAuth as unknown as AuthService,
  fakePatients as unknown as PatientsService,
  fakeAudit as unknown as AuditService,
  fakeCapabilities as unknown as CapabilitiesService,
);

beforeEach(() => {
  audited.length = 0;
});

describe('AuthGuard', () => {
  it('lets @Public routes through without a token', async () => {
    await expect(guard.canActivate(ctx('open').context)).resolves.toBe(true);
  });

  it.each([undefined, 'garbage'])('401 without a valid token (%s)', async (token) => {
    await expect(guard.canActivate(ctx('anyUser', token).context)).rejects.toThrow(UnauthorizedError);
  });

  it('attaches the claims to the request', async () => {
    const { context, req } = ctx('anyUser', 't:patient');
    await guard.canActivate(context);
    expect(req.user).toEqual(patient);
  });

  it('temporary password: blocked everywhere except @AllowPendingPasswordChange', async () => {
    await expect(guard.canActivate(ctx('anyUser', 't:pending').context)).rejects.toThrow(
      PasswordChangeRequiredError,
    );
    await expect(guard.canActivate(ctx('me', 't:pending').context)).resolves.toBe(true);
  });

  it('@Roles: doctor allowed, patient forbidden', async () => {
    await expect(guard.canActivate(ctx('doctorOnly', 't:doctor').context)).resolves.toBe(true);
    await expect(guard.canActivate(ctx('doctorOnly', 't:patient').context)).rejects.toThrow(ForbiddenError);
  });

  it('@OwnPatient: patient only for their own id, doctor only for linked patients (CLAUDE.md §5)', async () => {
    await expect(guard.canActivate(ctx('patientData', 't:patient', { patientId: ME }).context)).resolves.toBe(true);
    await expect(
      guard.canActivate(ctx('patientData', 't:patient', { patientId: OTHER }).context),
    ).rejects.toThrow(ForbiddenError);
    await expect(guard.canActivate(ctx('patientData', 't:doctor', { patientId: OTHER }).context)).resolves.toBe(true);
    await expect(guard.canActivate(ctx('patientData', 't:doctor', { patientId: ME }).context)).rejects.toThrow(
      ForbiddenError,
    );
  });

  it('writes every 403 to the audit log, without ids in the route', async () => {
    await expect(guard.canActivate(ctx('patientData', 't:doctor', { patientId: ME }).context)).rejects.toThrow();
    await expect(guard.canActivate(ctx('doctorOnly', 't:patient').context)).rejects.toThrow();
    expect(audited).toEqual([
      expect.objectContaining({ actorUserId: 'd1', action: 'access.denied', outcome: 'denied', patientId: ME, statusCode: 403, route: 'GET /patients/:patientId/labs' }),
      expect.objectContaining({ actorUserId: 'u1', action: 'access.denied', outcome: 'denied', patientId: null }),
    ]);
  });

  it('allowed calls are not logged by the guard', async () => {
    await guard.canActivate(ctx('patientData', 't:patient', { patientId: ME }).context);
    expect(audited).toEqual([]);
  });

  it('@OwnPatient with a custom param name', async () => {
    await expect(guard.canActivate(ctx('patientById', 't:patient', { id: ME }).context)).resolves.toBe(true);
    await expect(guard.canActivate(ctx('patientById', 't:patient', { id: OTHER }).context)).rejects.toThrow(
      ForbiddenError,
    );
  });

  it('@OwnPatient fails closed when the param is missing', async () => {
    await expect(guard.canActivate(ctx('patientData', 't:doctor').context)).rejects.toThrow(ForbiddenError);
  });

  it('@RequireCapability: only holders pass; others get 403 and an audit entry', async () => {
    await expect(guard.canActivate(ctx('adminOnly', 't:doctor').context)).resolves.toBe(true);
    const other: AuthUser = { ...doctor, userId: 'd2' };
    TOKENS['t:d2'] = other;
    await expect(guard.canActivate(ctx('adminOnly', 't:d2').context)).rejects.toThrow(ForbiddenError);
    expect(audited.at(-1)).toMatchObject({ actorUserId: 'd2', action: 'access.denied', outcome: 'denied' });
    await expect(guard.canActivate(ctx('adminOnly', 't:patient').context)).rejects.toThrow(ForbiddenError);
  });
});
