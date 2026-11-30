import { redirect } from 'next/navigation';
import { ApiError, NetworkError } from '@clinic/api-client';

export type ActionError = { ok: false; message: string; fieldErrors?: Record<string, string> };

/** Turn an API failure into something the form can show. A dead session goes to /login. */
export function toActionError(e: unknown): ActionError {
  if (e instanceof ApiError) {
    if (e.status === 401) redirect('/login');
    const fieldErrors = Object.fromEntries(e.fieldErrors.map((f) => [f.field, f.message]));
    const message = e.fieldErrors.length > 0 ? 'Məlumatları yoxlayın' : e.message;
    return { ok: false, message, fieldErrors };
  }
  if (e instanceof NetworkError) return { ok: false, message: 'Serverə qoşulmaq olmadı' };
  throw e;
}
