import { ApiError, NetworkError } from '@clinic/api-client';

/** User-facing message: prefers the API's per-field (Azerbaijani) messages over the generic one. */
export function errorMessage(e: unknown): string {
  if (e instanceof ApiError && e.fieldErrors.length > 0) {
    return e.fieldErrors.map((f) => f.message).join('\n');
  }
  if (e instanceof NetworkError) return 'Serverə qoşulmaq olmadı. İnterneti yoxlayıb yenidən cəhd et.';
  if (e instanceof Error) return e.message;
  return String(e);
}
