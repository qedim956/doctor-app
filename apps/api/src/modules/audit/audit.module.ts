import { Global, Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditService } from './application/audit.service.js';
import { AUDIT_REPOSITORY } from './domain/audit-event.js';
import { AuditInterceptor } from './http/audit.interceptor.js';
import { DrizzleAuditRepository } from './infrastructure/drizzle-audit.repository.js';

/** Global: the auth guard records denied access, the interceptor every @Audit route. */
@Global()
@Module({
  providers: [
    AuditService,
    { provide: AUDIT_REPOSITORY, useClass: DrizzleAuditRepository },
    { provide: APP_INTERCEPTOR, useClass: AuditInterceptor },
  ],
  exports: [AuditService],
})
export class AuditModule {}
