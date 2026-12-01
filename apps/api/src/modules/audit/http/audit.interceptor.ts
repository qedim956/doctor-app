import {
  type CallHandler,
  type ExecutionContext,
  HttpException,
  Injectable,
  type NestInterceptor,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { from, mergeMap, type Observable, throwError, catchError } from 'rxjs';
import { AUDIT, type AuditMetadata } from '../../../common/audit/audit.decorator.js';
import type { AuthUser } from '../../../common/auth/decorators.js';
import { statusOf } from '../../../common/domain-error.filter.js';
import { DomainError } from '../../../common/errors.js';
import { AuditService } from '../application/audit.service.js';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type AuditRequest = {
  user?: AuthUser;
  method: string;
  params: Record<string, string | undefined>;
  route?: { path?: string };
};

/** `GET /patients/:patientId/labs`: the route pattern, so no ids end up in the text. */
export function routeOf(req: AuditRequest): string {
  return `${req.method} ${req.route?.path ?? '(unknown)'}`;
}

export function uuidOrNull(value: unknown): string | null {
  return typeof value === 'string' && UUID.test(value) ? value : null;
}

function statusOfError(e: unknown): number {
  if (e instanceof DomainError) return statusOf(e);
  if (e instanceof HttpException) return e.getStatus();
  return 500;
}

/** Writes one audit event per call of an @Audit route, after it succeeds or fails. */
@Injectable()
export class AuditInterceptor implements NestInterceptor {
  constructor(
    private readonly reflector: Reflector,
    private readonly audit: AuditService,
  ) {}

  intercept(ctx: ExecutionContext, next: CallHandler): Observable<unknown> {
    const meta = this.reflector.getAllAndOverride<AuditMetadata | undefined>(AUDIT, [ctx.getHandler(), ctx.getClass()]);
    if (!meta) return next.handle();

    const req = ctx.switchToHttp().getRequest<AuditRequest>();
    const base = {
      actorUserId: req.user?.userId ?? null,
      actorRole: req.user?.role ?? null,
      action: meta.action,
      route: routeOf(req),
    };
    const paramPatient = uuidOrNull(req.params[meta.patientParam ?? 'patientId']);

    return next.handle().pipe(
      mergeMap(async (result: unknown) => {
        const fromResult =
          meta.patientFromResult && typeof result === 'object' && result !== null && meta.patientFromResult in result
            ? uuidOrNull((result as Record<string, unknown>)[meta.patientFromResult])
            : null;
        await this.audit.record(
          { ...base, patientId: fromResult ?? paramPatient, outcome: 'success', statusCode: null },
          new Date(),
        );
        return result;
      }),
      catchError((e: unknown) =>
        from(
          this.audit.record(
            { ...base, patientId: paramPatient, outcome: 'failure', statusCode: statusOfError(e) },
            new Date(),
          ),
        ).pipe(mergeMap(() => throwError(() => e))),
      ),
    );
  }
}
