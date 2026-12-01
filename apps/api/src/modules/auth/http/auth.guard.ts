import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@clinic/domain';
import {
  ALLOW_PENDING_PASSWORD_CHANGE,
  type AuthUser,
  IS_PUBLIC,
  OWN_PATIENT_PARAM,
  type RequestWithUser,
  ROLES,
} from '../../../common/auth/decorators.js';
import { ForbiddenError, PasswordChangeRequiredError, UnauthorizedError } from '../../../common/errors.js';
import { AuditService } from '../../audit/application/audit.service.js';
import { type AuditRequest, routeOf, uuidOrNull } from '../../audit/http/audit.interceptor.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { AuthService } from '../application/auth.service.js';
import { canAccessPatient } from '../domain/access.js';

/**
 * Global guard, in order:
 * 1. @Public → allow.
 * 2. Bearer access token must verify → else 401.
 * 3. Temporary password still set → 403 PASSWORD_CHANGE_REQUIRED unless @AllowPendingPasswordChange.
 * 4. @Roles → role must match → else 403.
 * 5. @OwnPatient(param) → canAccessPatient (doctor: active link, patient: own id) → else 403.
 * Every 403 from 4 and 5 is written to the audit log as `access.denied`.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
    // Concrete classes: Nest DI resolves by the emitted constructor types.
    private readonly patients: PatientsService,
    private readonly audit: AuditService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<RequestWithUser & Partial<AuditRequest>>();
    const header = req.headers.authorization;
    const token = typeof header === 'string' && header.startsWith('Bearer ') ? header.slice(7) : null;
    const claims = token ? await this.auth.verifyAccessToken(token, new Date()) : null;
    if (!claims) throw new UnauthorizedError('Daxil olmamısınız və ya sessiya bitib');
    req.user = claims;

    if (
      claims.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(ALLOW_PENDING_PASSWORD_CHANGE, targets)
    ) {
      throw new PasswordChangeRequiredError();
    }

    const roles = this.reflector.getAllAndOverride<UserRole[] | undefined>(ROLES, targets);
    if (roles && !roles.includes(claims.role)) {
      await this.denied(claims, req, null);
      throw new ForbiddenError('Bu əməliyyat üçün icazəniz yoxdur');
    }

    const param = this.reflector.getAllAndOverride<string | undefined>(OWN_PATIENT_PARAM, targets);
    if (param !== undefined) {
      const target = req.params[param];
      const linked =
        target !== undefined && claims.role === 'doctor' && uuidOrNull(target) !== null
          ? await this.patients.doctorHasPatient(claims.userId, target)
          : false;
      if (!target || !canAccessPatient(claims, target, linked)) {
        await this.denied(claims, req, uuidOrNull(target));
        throw new ForbiddenError('Bu xəstənin məlumatına icazəniz yoxdur');
      }
    }
    return true;
  }

  private denied(user: AuthUser, req: RequestWithUser & Partial<AuditRequest>, patientId: string | null) {
    return this.audit.record(
      {
        actorUserId: user.userId,
        actorRole: user.role,
        action: 'access.denied',
        patientId,
        outcome: 'denied',
        statusCode: 403,
        route: routeOf({ method: req.method ?? '?', params: req.params, route: req.route }),
      },
      new Date(),
    );
  }
}
