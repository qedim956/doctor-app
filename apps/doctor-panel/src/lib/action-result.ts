import { redirect } from 'next/navigation';
import { ApiError, NetworkError } from '@clinic/api-client';
import type { T } from '@/i18n/messages';

export type ActionError = { ok: false; message: string; fieldErrors?: Record<string, string> };

/**
 * Turn an API failure into something the form can show. A dead session goes to /login.
 * API texts already come in the request's language (Accept-Language, CLAUDE.md §17).
 */
export function toActionError(e: unknown, t: T): ActionError {
  if (e instanceof ApiError) {
    if (e.status === 401) redirect('/login');
    const fieldErrors = Object.fromEntries(e.fieldErrors.map((f) => [f.field, f.message]));
    const message = e.fieldErrors.length > 0 ? t('common.checkData') : e.message;
    return { ok: false, message, fieldErrors };
  }
  if (e instanceof NetworkError) return { ok: false, message: t('common.networkError') };
  throw e;
}
