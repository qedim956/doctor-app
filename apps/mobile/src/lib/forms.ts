import { txt } from '../i18n/translate';

/** Shape of a Zod error, without importing zod (not a direct mobile dependency). */
type IssueList = { issues: ReadonlyArray<{ path: ReadonlyArray<PropertyKey>; message: string }> };

/** First message per field from a failed safeParse, for showing under inputs. */
export function fieldErrors(error: IssueList): Record<string, string> {
  const out: Record<string, string> = {};
  for (const issue of error.issues) {
    const key = issue.path.map(String).join('.');
    out[key] ??= txt(issue.message);
  }
  return out;
}
