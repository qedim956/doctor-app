'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { createPatientAccountSchema, createPatientSchema, doctorProfileSchema } from '@clinic/domain';
import { getI18n } from '@/i18n/server';
import { type ActionError, toActionError } from '@/lib/action-result';
import { actionApi } from '@/lib/server-api';

// Server Actions are public HTTP endpoints: validate every argument, and let the API
// (which checks the doctor's token) be the authority on permissions.

const idSchema = z.uuid();

export async function createPatientAction(input: unknown): Promise<{ ok: true } | ActionError> {
  const { t } = await getI18n();
  const parsed = createPatientSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: t('common.checkData') };
  try {
    await actionApi().patients.create(parsed.data);
  } catch (e) {
    return toActionError(e, t);
  }
  refresh();
  return { ok: true };
}

export async function deletePatientAction(id: unknown): Promise<{ ok: true } | ActionError> {
  const { t } = await getI18n();
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, message: t('common.patientNotFound') };
  try {
    await actionApi().patients.remove(parsed.data);
  } catch (e) {
    return toActionError(e, t);
  }
  refresh();
  return { ok: true };
}

export type OpenAccountResult = { ok: true; email: string; temporaryPassword: string } | ActionError;

/** The temporary password is returned to this one response only; it is never stored. */
export async function openPatientAccountAction(
  patientId: unknown,
  input: unknown,
): Promise<OpenAccountResult> {
  const { t, txt } = await getI18n();
  const id = idSchema.safeParse(patientId);
  const body = createPatientAccountSchema.safeParse(input);
  if (!id.success) return { ok: false, message: t('common.patientNotFound') };
  if (!body.success) return { ok: false, message: txt(body.error.issues[0]?.message ?? '') || t('account.emailInvalid') };
  try {
    const { user, temporaryPassword } = await actionApi().patients.openAccount(id.data, body.data);
    return { ok: true, email: user.email, temporaryPassword };
  } catch (e) {
    return toActionError(e, t);
  }
}

/** Accept or decline a patient's request. The API checks it is addressed to this doctor. */
export async function decideRequestAction(
  requestId: unknown,
  decision: unknown,
): Promise<{ ok: true } | ActionError> {
  const { t } = await getI18n();
  const id = idSchema.safeParse(requestId);
  const choice = z.enum(['accept', 'decline']).safeParse(decision);
  if (!id.success || !choice.success) return { ok: false, message: t('common.requestNotFound') };
  try {
    const api = actionApi();
    if (choice.data === 'accept') await api.doctorRequests.accept(id.data);
    else await api.doctorRequests.decline(id.data);
  } catch (e) {
    return toActionError(e, t);
  }
  refresh();
  return { ok: true };
}

/** The doctor's public profile: what patients see when choosing a doctor. */
export async function saveProfileAction(input: unknown): Promise<{ ok: true } | ActionError> {
  const { t, txt } = await getI18n();
  const parsed = doctorProfileSchema.safeParse(input);
  if (!parsed.success) {
    return {
      ok: false,
      message: t('common.checkData'),
      fieldErrors: Object.fromEntries(parsed.error.issues.map((i) => [i.path.map(String).join('.'), txt(i.message)])),
    };
  }
  try {
    await actionApi().doctors.setMyProfile(parsed.data);
  } catch (e) {
    return toActionError(e, t);
  }
  refresh();
  return { ok: true };
}
