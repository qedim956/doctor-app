import { ArgumentsHost, Catch, ExceptionFilter } from '@nestjs/common';
import type { Request, Response } from 'express';
import { localize, parseMsg } from '@clinic/domain';
import { localeFromHeader } from './locale.js';
import {
  ConflictError,
  DomainError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from './errors.js';

export function statusOf(error: DomainError): number {
  if (error instanceof NotFoundError) return 404;
  if (error instanceof UnauthorizedError) return 401;
  if (error instanceof ForbiddenError) return 403;
  if (error instanceof ConflictError) return 409;
  return 400;
}

@Catch(DomainError)
export class DomainErrorFilter implements ExceptionFilter {
  catch(error: DomainError, host: ArgumentsHost) {
    const http = host.switchToHttp();
    const res = http.getResponse<Response>();
    // Messages are tokens: text in the caller's language, plus the stable code (CLAUDE.md §16, §17).
    const locale = localeFromHeader(http.getRequest<Request>().headers['accept-language']);
    const status = statusOf(error);
    const code = error.code ?? parseMsg(error.message)?.code;
    res.status(status).json({
      statusCode: status,
      message: localize(error.message, locale),
      ...(code ? { code } : {}),
      ...(error.errors
        ? {
            errors: error.errors.map((e) => {
              const fieldCode = parseMsg(e.message)?.code;
              return { field: e.field, message: localize(e.message, locale), ...(fieldCode ? { code: fieldCode } : {}) };
            }),
          }
        : {}),
    });
  }
}
