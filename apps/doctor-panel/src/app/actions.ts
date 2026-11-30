'use server';

import { refresh } from 'next/cache';
import { z } from 'zod';
import { createPatientAccountSchema, createPatientSchema } from '@clinic/domain';
import { type ActionError, toActionError } from '@/lib/action-result';
import { actionApi } from '@/lib/server-api';

// Server Actions are public HTTP endpoints: validate every argument, and let the API
// (which checks the doctor's token) be the authority on permissions.

const idSchema = z.uuid();

export async function createPatientAction(input: unknown): Promise<{ ok: true } | ActionError> {
  const parsed = createPatientSchema.safeParse(input);
  if (!parsed.success) return { ok: false, message: 'Məlumatları yoxlayın' };
  try {
    await actionApi().patients.create(parsed.data);
  } catch (e) {
    return toActionError(e);
  }
  refresh();
  return { ok: true };
}

export async function deletePatientAction(id: unknown): Promise<{ ok: true } | ActionError> {
  const parsed = idSchema.safeParse(id);
  if (!parsed.success) return { ok: false, message: 'Xəstə tapılmadı' };
  try {
    await actionApi().patients.remove(parsed.data);
  } catch (e) {
    return toActionError(e);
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
  const id = idSchema.safeParse(patientId);
  const body = createPatientAccountSchema.safeParse(input);
  if (!id.success) return { ok: false, message: 'Xəstə tapılmadı' };
  if (!body.success) return { ok: false, message: body.error.issues[0]?.message ?? 'Email düzgün deyil' };
  try {
    const { user, temporaryPassword } = await actionApi().patients.openAccount(id.data, body.data);
    return { ok: true, email: user.email, temporaryPassword };
  } catch (e) {
    return toActionError(e);
  }
}
