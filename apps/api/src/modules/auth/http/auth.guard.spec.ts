import type { ExecutionContext } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import {
  AllowPendingPasswordChange,
  type AuthUser,
  OwnPatient,
  Public,
  type RequestWithUser,
  Roles,
} from '../../../common/auth/decorators.js';
import {
  ForbiddenError,
  PasswordChangeRequiredError,
  UnauthorizedError,
} from '../../../common/errors.js';
import type { AuthService } from '../application/auth.service.js';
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
}

function ctx(handler: keyof TestController, token?: string, params: Record<string, string> = {}) {
  const req: RequestWithUser = {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    params,
  };
  const context = {
    getHandler: () => TestController.prototype[handler],
    getClass: () => TestController,
    switchToHttp: () => ({ getRequest: () => req }),
  };
  // Minimal stand-in: the guard only uses the three methods above.
  return { context: context as unknown as ExecutionContext, req };
}

// The guard only calls verifyAccessToken, so the narrow fake is enough.
const guard = new AuthGuard(new Reflector(), fakeAuth as unknown as AuthService);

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

  it('@OwnPatient: patient only for their own id, doctor for any', async () => {
    await expect(guard.canActivate(ctx('patientData', 't:patient', { patientId: ME }).context)).resolves.toBe(true);
    await expect(
      guard.canActivate(ctx('patientData', 't:patient', { patientId: OTHER }).context),
    ).rejects.toThrow(ForbiddenError);
    await expect(guard.canActivate(ctx('patientData', 't:doctor', { patientId: OTHER }).context)).resolves.toBe(true);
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
});
