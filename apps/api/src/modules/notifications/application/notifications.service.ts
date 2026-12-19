import { Inject, Injectable, Logger } from '@nestjs/common';
import { localize, msg, type PushKind, type RegisterPushTokenInput, type TextCode } from '@clinic/domain';
import type { AuthUser } from '../../../common/auth/decorators.js';
import { PatientsService } from '../../patients/application/patients.service.js';
import { PUSH_SENDER, PUSH_TOKEN_REPOSITORY, type PushSender, type PushToken, type PushTokenRepository } from '../domain/push.js';

const BODY: Record<PushKind, TextCode> = {
  plan_approved: 'push_plan_approved',
  plan_for_review: 'push_plan_for_review',
  link_request: 'push_link_request',
};

/**
 * Server push (CLAUDE.md §18): reminders and review requests with generic texts only; nothing
 * clinical on the lock screen. Sending never blocks or fails the action that caused it.
 */
@Injectable()
export class NotificationsService {
  private readonly log = new Logger('NotificationsService');
  constructor(
    @Inject(PUSH_TOKEN_REPOSITORY) private readonly tokens: PushTokenRepository,
    @Inject(PUSH_SENDER) private readonly sender: PushSender,
    private readonly patients: PatientsService,
  ) {}

  async register(user: AuthUser, input: RegisterPushTokenInput, now: Date) {
    await this.tokens.upsert({
      token: input.token,
      userId: user.userId,
      patientId: user.role === 'patient' ? user.patientId : null,
      platform: input.platform,
      language: input.language,
      createdAt: now,
      updatedAt: now,
      revokedAt: null,
    });
  }

  /** Logout: this device stops receiving this account's notifications. */
  async unregister(user: AuthUser, token: string, now: Date) {
    await this.tokens.revoke(token, now, user.userId);
  }

  /** Fire and forget: a push failure is logged (no health data), never thrown. */
  notifyPatient(patientId: string, kind: PushKind) {
    return this.deliver(() => this.tokens.activeForPatient(patientId), kind);
  }

  notifyDoctorsOf(patientId: string, kind: PushKind) {
    return this.deliver(async () => this.tokens.activeForUsers(await this.patients.linkedDoctorIds(patientId)), kind);
  }

  notifyUser(userId: string, kind: PushKind) {
    return this.deliver(() => this.tokens.activeForUsers([userId]), kind);
  }

  private async deliver(targets: () => Promise<PushToken[]>, kind: PushKind) {
    try {
      const list = await targets();
      if (list.length === 0) return;
      const { unregistered } = await this.sender.send(
        list.map((t) => ({ to: t.token, title: localize(msg('push_title'), t.language), body: localize(msg(BODY[kind]), t.language), data: { kind } })),
      );
      const now = new Date();
      for (const token of unregistered) await this.tokens.revoke(token, now);
    } catch (e) {
      this.log.warn(`push ${kind} not sent: ${e instanceof Error ? e.name : 'error'}`);
    }
  }
}
