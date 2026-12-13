'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { capabilitySchema, doctorApprovalDecisionSchema, grantCapabilitySchema } from '@clinic/domain';
import { getI18n } from '@/i18n/server';
import { type ActionError, toActionError } from '@/lib/action-result';
import { actionApi } from '@/lib/server-api';

// Public HTTP endpoints like every Server Action: validate the arguments; the API checks
// the admin capability on each call (CLAUDE.md §5: hiding a button is not authorization).

type Result = { ok: true } | ActionError;
const idSchema = z.uuid();

export async function setDoctorApprovalAction(userId: unknown, status: unknown): Promise<Result> {
  const { t } = await getI18n();
  const id = idSchema.safeParse(userId);
  const decision = doctorApprovalDecisionSchema.safeParse({ status });
  if (!id.success || !decision.success) return { ok: false, message: t('common.checkData') };
  try {
    await actionApi().admin.setDoctorApproval(id.data, decision.data.status);
  } catch (e) {
    return toActionError(e, t);
  }
  refresh();
  return { ok: true };
}

export async function grantCapabilityAction(input: unknown): Promise<Result> {
  const { t, txt } = await getI18n();
  const parsed = grantCapabilitySchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: txt(parsed.error.issues[0]?.message ?? '') || t('common.checkData') };
  try {
    await actionApi().admin.grant(parsed.data.email, parsed.data.capability);
  } catch (e) {
    return toActionError(e, t);
  }
  refresh();
  return { ok: true };
}

export async function revokeCapabilityAction(userId: unknown, capability: unknown): Promise<Result> {
  const { t } = await getI18n();
  const id = idSchema.safeParse(userId);
  const cap = capabilitySchema.safeParse(capability);
  if (!id.success || !cap.success) return { ok: false, message: t('common.checkData') };
  try {
    await actionApi().admin.revoke(id.data, cap.data);
  } catch (e) {
    return toActionError(e, t);
  }
  refresh();
  return { ok: true };
}
