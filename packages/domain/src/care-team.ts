import { z } from 'zod';
import { msg } from './text.js';

// Patient ↔ doctor connection (CLAUDE.md §5): the patient picks a doctor and sends a
// request (this is the patient's consent to share data); the doctor accepts or declines.
// Only after acceptance can the doctor see the patient's data.

export const LINK_REQUEST_STATUSES = ['pending', 'accepted', 'declined', 'cancelled'] as const;
export type LinkRequestStatus = (typeof LINK_REQUEST_STATUSES)[number];

/** What the patient sees next to each doctor. */
export type CareTeamStatus = 'linked' | 'pending' | 'available';

/**
 * CLAUDE.md §14: an administrator approves doctor accounts. A self-registered doctor is
 * `pending`: can sign in, but is not listed for patients and cannot receive requests.
 */
export const DOCTOR_APPROVAL_STATUSES = ['pending', 'approved', 'rejected'] as const;
export type DoctorApprovalStatus = (typeof DOCTOR_APPROVAL_STATUSES)[number];

/** Technical limit on the number of workplaces, not a rule about doctors. */
export const MAX_WORKPLACES = 5;

export const workplaceSchema = z.object({
  clinicName: z.string().trim().min(2, msg('clinic_name_required')).max(200),
  /** Free text, e.g. "B.e.–Cümə 09:00–13:00". Optional. */
  receptionHours: z
    .string()
    .trim()
    .max(200)
    .optional()
    .transform((v) => (v === '' ? undefined : v)),
});
export type WorkplaceInput = z.input<typeof workplaceSchema>;

export const doctorProfileSchema = z.object({
  fullName: z.string().trim().min(2, msg('name_min', { min: 2 })).max(200),
  /** Specialization degree / category, e.g. "Ali kateqoriyalı həkim". */
  degree: z.string().trim().min(2, msg('degree_required')).max(100),
  specialty: z.string().trim().min(2, msg('specialty_required')).max(100),
  /** First one is the main workplace; the rest are optional extra workplaces. */
  workplaces: z
    .array(workplaceSchema)
    .min(1, msg('workplace_required'))
    .max(MAX_WORKPLACES, msg('workplaces_max', { max: MAX_WORKPLACES })),
});
export type DoctorProfileInput = z.input<typeof doctorProfileSchema>;
export type DoctorProfileData = z.output<typeof doctorProfileSchema>;

export const createLinkRequestSchema = z.object({
  doctorUserId: z.uuid(msg('doctor_required')),
});
export type CreateLinkRequestInput = z.infer<typeof createLinkRequestSchema>;
