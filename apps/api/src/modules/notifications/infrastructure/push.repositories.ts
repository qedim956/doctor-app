import { Inject, Injectable, Logger } from '@nestjs/common';
import { and, eq, inArray, isNull } from 'drizzle-orm';
import { type Db, DB } from '../../../db/db.module.js';
import type { PushMessage, PushSender, PushToken, PushTokenRepository } from '../domain/push.js';
import { pushTokensTable } from './push-tokens.table.js';

@Injectable()
export class DrizzlePushTokenRepository implements PushTokenRepository {
  constructor(@Inject(DB) private readonly db: Db) {}

  async upsert(token: PushToken) {
    const { token: key, createdAt: _c, ...rest } = token;
    await this.db.insert(pushTokensTable).values(token).onConflictDoUpdate({ target: pushTokensTable.token, set: { ...rest } });
    void key;
  }
  async revoke(token: string, now: Date, userId?: string) {
    const t = pushTokensTable;
    await this.db
      .update(t)
      .set({ revokedAt: now, updatedAt: now })
      .where(and(eq(t.token, token), isNull(t.revokedAt), ...(userId ? [eq(t.userId, userId)] : [])));
  }
  async activeForUsers(userIds: string[]) {
    if (userIds.length === 0) return [];
    const t = pushTokensTable;
    return this.db.select().from(t).where(and(inArray(t.userId, userIds), isNull(t.revokedAt)));
  }
  async activeForPatient(patientId: string) {
    const t = pushTokensTable;
    return this.db.select().from(t).where(and(eq(t.patientId, patientId), isNull(t.revokedAt)));
  }
}

export class InMemoryPushTokenRepository implements PushTokenRepository {
  readonly tokens = new Map<string, PushToken>();
  async upsert(token: PushToken) {
    const old = this.tokens.get(token.token);
    this.tokens.set(token.token, { ...token, createdAt: old?.createdAt ?? token.createdAt });
  }
  async revoke(token: string, now: Date, userId?: string) {
    const t = this.tokens.get(token);
    if (t && !t.revokedAt && (!userId || t.userId === userId)) this.tokens.set(token, { ...t, revokedAt: now, updatedAt: now });
  }
  async activeForUsers(userIds: string[]) {
    return [...this.tokens.values()].filter((t) => !t.revokedAt && userIds.includes(t.userId));
  }
  async activeForPatient(patientId: string) {
    return [...this.tokens.values()].filter((t) => !t.revokedAt && t.patientId === patientId);
  }
}

export const EXPO_PUSH_URL = 'https://exp.host/--/api/v2/push/send';
const EXPO_BATCH = 100;

/**
 * Expo push service (sends to FCM / APNs). Only the device token and a generic text leave the
 * server: no names, diagnoses or values (CLAUDE.md §18, §19). Off unless PUSH_ENABLED=true.
 */
export class ExpoPushSender implements PushSender {
  private readonly log = new Logger('ExpoPushSender');
  constructor(
    private readonly accessToken = process.env.EXPO_ACCESS_TOKEN,
    private readonly fetchFn: typeof fetch = fetch,
  ) {}

  async send(messages: PushMessage[]) {
    const unregistered: string[] = [];
    for (let i = 0; i < messages.length; i += EXPO_BATCH) {
      const batch = messages.slice(i, i + EXPO_BATCH);
      const res = await this.fetchFn(EXPO_PUSH_URL, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          accept: 'application/json',
          ...(this.accessToken ? { authorization: `Bearer ${this.accessToken}` } : {}),
        },
        body: JSON.stringify(batch.map((m) => ({ ...m, sound: 'default', priority: 'high' }))),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        this.log.warn(`push service answered ${res.status}`);
        continue;
      }
      const body = (await res.json()) as { data?: Array<{ status: string; details?: { error?: string } }> };
      body.data?.forEach((ticket, j) => {
        if (ticket.status === 'error' && ticket.details?.error === 'DeviceNotRegistered') unregistered.push(batch[j]!.to);
      });
    }
    return { unregistered };
  }
}

/** Used when PUSH_ENABLED is not set (development, tests): nothing leaves the server. */
export class DisabledPushSender implements PushSender {
  readonly sent: PushMessage[] = [];
  async send(messages: PushMessage[]) {
    this.sent.push(...messages);
    return { unregistered: [] };
  }
}
