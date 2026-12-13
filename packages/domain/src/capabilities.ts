import { z } from 'zod';
import { emailSchema } from './auth.schema.js';
import { DOCTOR_APPROVAL_STATUSES } from './care-team.js';

// Permissions on top of the role (CLAUDE.md §5): granted to doctor accounts, never to patients.
// `admin` manages accounts and platform data; `clinical_reviewer` approves clinical rules.
// Admin does not imply clinical authority: the two are separate.
export const CAPABILITIES = ['admin', 'clinical_reviewer'] as const;
export type Capability = (typeof CAPABILITIES)[number];
export const capabilitySchema = z.enum(CAPABILITIES);

export const grantCapabilitySchema = z.object({ email: emailSchema, capability: capabilitySchema });
export type GrantCapabilityInput = z.infer<typeof grantCapabilitySchema>;

export const doctorApprovalDecisionSchema = z.object({
  status: z.enum(DOCTOR_APPROVAL_STATUSES).exclude(['pending']),
});
export type DoctorApprovalDecision = z.infer<typeof doctorApprovalDecisionSchema>;
