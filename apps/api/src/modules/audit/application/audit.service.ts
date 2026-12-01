import { Inject, Injectable, Logger } from '@nestjs/common';
import { AUDIT_REPOSITORY, type AuditEvent, type AuditRepository, newAuditEvent } from '../domain/audit-event.js';

@Injectable()
export class AuditService {
  private readonly logger = new Logger('Audit');

  constructor(@Inject(AUDIT_REPOSITORY) private readonly repo: AuditRepository) {}

  /**
   * Store one event. A failed write is logged (without the event's ids) and does not
   * fail the request: the change it describes has already happened.
   * TODO(CLAUDE.md §19): alerting on audit write failures before production.
   */
  async record(input: Omit<AuditEvent, 'id' | 'at'>, now: Date): Promise<void> {
    try {
      await this.repo.insert(newAuditEvent(input, now));
    } catch (e) {
      this.logger.error(`audit write failed for action ${input.action}: ${e instanceof Error ? e.message : String(e)}`);
    }
  }
}
