import { z } from 'zod';
import { localeSchema } from './locale.js';

/** Expo push token as the device reports it (CLAUDE.md §18, server push). */
export const pushTokenSchema = z.string().regex(/^Expo(nent)?PushToken\[[A-Za-z0-9_-]{10,100}\]$/);

export const registerPushTokenSchema = z.strictObject({
  token: pushTokenSchema,
  platform: z.enum(['ios', 'android']),
  /** Language of the texts on this device (§17); notifications carry no health data (§18). */
  language: localeSchema,
});
export type RegisterPushTokenInput = z.infer<typeof registerPushTokenSchema>;

export const unregisterPushTokenSchema = z.strictObject({ token: pushTokenSchema });
export type UnregisterPushTokenInput = z.infer<typeof unregisterPushTokenSchema>;

/** What a push says. Generic texts only: no diagnoses, lab values or names on the lock screen (§18). */
export const PUSH_KINDS = ['plan_approved', 'plan_for_review', 'link_request'] as const;
export type PushKind = (typeof PUSH_KINDS)[number];
