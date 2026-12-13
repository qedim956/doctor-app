import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import { msg } from '@clinic/domain';
import type { Capability, UserRole } from '@clinic/domain';
import { UnauthorizedError } from '../errors.js';

// Every route requires a valid access token unless marked @Public() (secure by default).

export const IS_PUBLIC = 'auth:public';
export const ROLES = 'auth:roles';
export const CAPABILITIES = 'auth:capabilities';
export const OWN_PATIENT_PARAM = 'auth:ownPatientParam';
export const ALLOW_PENDING_PASSWORD_CHANGE = 'auth:allowPendingPasswordChange';

/** No access token needed (login, refresh, health check...). */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Only these roles may call the route. */
export const Roles = (...roles: UserRole[]) => SetMetadata(ROLES, roles);

/** Caller needs one of these capabilities (admin, clinical_reviewer), checked in the DB per request. */
export const RequireCapability = (...capabilities: Capability[]) => SetMetadata(CAPABILITIES, capabilities);

/**
 * The route's `param` is a patient id: doctors pass, a patient only for their own id.
 * Use on controllers like `patients/:patientId/labs`.
 */
export const OwnPatient = (param = 'patientId') => SetMetadata(OWN_PATIENT_PARAM, param);

/** Reachable while the temporary password has not been changed yet. */
export const AllowPendingPasswordChange = () => SetMetadata(ALLOW_PENDING_PASSWORD_CHANGE, true);

/** What the auth guard attaches to the request. Same shape as the access token claims. */
export type AuthUser = {
  userId: string;
  role: UserRole;
  patientId: string | null;
  mustChangePassword: boolean;
};

export type RequestWithUser = { user?: AuthUser; headers: Record<string, string | string[] | undefined>; params: Record<string, string> };

export const CurrentUser = createParamDecorator((_data: unknown, ctx: ExecutionContext): AuthUser => {
  const req = ctx.switchToHttp().getRequest<RequestWithUser>();
  if (!req.user) throw new UnauthorizedError(msg('unauthenticated'));
  return req.user;
});
