import { ApiError, NetworkError } from '@clinic/api-client';
import { tr, txt } from '../i18n/translate';

/** User-facing message: prefers the API's per-field messages over the generic one. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError && e.fieldErrors.length > 0) {
    return e.fieldErrors.map((f) => txt(f.message)).join('\n');
  }
  if (e instanceof NetworkError) return tr('common.networkError');
  if (e instanceof Error) return txt(e.message);
  return String(e);
}
