import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { UserRole } from '@clinic/domain';
import {
  ALLOW_PENDING_PASSWORD_CHANGE,
  IS_PUBLIC,
  OWN_PATIENT_PARAM,
  type RequestWithUser,
  ROLES,
} from '../../../common/auth/decorators.js';
import {
  ForbiddenError,
  PasswordChangeRequiredError,
  UnauthorizedError,
} from '../../../common/errors.js';
import { AuthService } from '../application/auth.service.js';
import { canAccessPatient } from '../domain/access.js';

/**
 * Global guard, in order:
 * 1. @Public → allow.
 * 2. Bearer access token must verify → else 401.
 * 3. Temporary password still set → 403 PASSWORD_CHANGE_REQUIRED unless @AllowPendingPasswordChange.
 * 4. @Roles → role must match → else 403.
 * 5. @OwnPatient(param) → canAccessPatient → else 403.
 */
@Injectable()
export class AuthGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly auth: AuthService,
  ) {}

  async canActivate(ctx: ExecutionContext): Promise<boolean> {
    const targets = [ctx.getHandler(), ctx.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC, targets)) return true;

    const req = ctx.switchToHttp().getRequest<RequestWithUser>();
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
      throw new ForbiddenError('Bu əməliyyat üçün icazəniz yoxdur');
    }

    const param = this.reflector.getAllAndOverride<string | undefined>(OWN_PATIENT_PARAM, targets);
    if (param !== undefined) {
      const target = req.params[param];
      if (!target || !canAccessPatient(claims, target)) {
        throw new ForbiddenError('Bu xəstənin məlumatına icazəniz yoxdur');
      }
    }
    return true;
  }
}
