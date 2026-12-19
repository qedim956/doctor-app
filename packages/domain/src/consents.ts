import { z } from 'zod';

// Patient consents (CLAUDE.md §5, §6, §15 `patient_consents`, §19). Sharing with a doctor has its
// own consent flow (care team). The documents' texts are versioned content on the server.
export const CONSENT_KINDS = ['health_data', 'ai_processing'] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number];

const localized = z.strictObject({ az: z.string().min(1), ru: z.string().min(1), en: z.string().min(1) });

export const consentDocumentsSchema = z.strictObject({
  key: z.literal('consents'),
  version: z.number().int().min(1),
  /** draft: awaiting legal review; the app says so next to the text. */
  status: z.enum(['draft', 'approved']),
  documents: z
    .array(
      z.strictObject({
        kind: z.enum(CONSENT_KINDS),
        /** Changing a text needs a new version: earlier consents then no longer count. */
        version: z.number().int().min(1),
        /** Required: the app cannot be used without it. */
        required: z.boolean(),
        title: localized,
        body: localized,
      }),
    )
    .min(1),
});
export type ConsentDocuments = z.infer<typeof consentDocumentsSchema>;

export const consentDecisionSchema = z.strictObject({
  kind: z.enum(CONSENT_KINDS),
  /** The document version the patient read. */
  version: z.number().int().min(1),
  granted: z.boolean(),
});
export type ConsentDecisionInput = z.infer<typeof consentDecisionSchema>;
