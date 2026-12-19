import type { Locale } from '@clinic/domain';

export type PushPlatform = 'ios' | 'android';

/** A device that can receive push notifications (CLAUDE.md §18). Not a medical fact: rows are updated. */
export type PushToken = {
  token: string;
  userId: string;
  /** Set for patient accounts, so a patient can be reached by patient id. */
  patientId: string | null;
  platform: PushPlatform;
  language: Locale;
  createdAt: Date;
  updatedAt: Date;
  revokedAt: Date | null;
};

export const PUSH_TOKEN_REPOSITORY = Symbol('PUSH_TOKEN_REPOSITORY');
export interface PushTokenRepository {
  /** Registers the device for this user (a device moves to the account that signed in last). */
  upsert(token: PushToken): Promise<void>;
  revoke(token: string, now: Date, userId?: string): Promise<void>;
  activeForUsers(userIds: string[]): Promise<PushToken[]>;
  activeForPatient(patientId: string): Promise<PushToken[]>;
}

export type PushMessage = { to: string; title: string; body: string; data: Record<string, string> };

export const PUSH_SENDER = Symbol('PUSH_SENDER');
export interface PushSender {
  /** Returns the tokens the push service reported as no longer registered. */
  send(messages: PushMessage[]): Promise<{ unregistered: string[] }>;
}
