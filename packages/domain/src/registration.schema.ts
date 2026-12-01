import { z } from 'zod';
import { emailSchema, newPasswordSchema } from './auth.schema.js';
import { doctorProfileSchema } from './care-team.js';
import { createPatientSchema } from './patient.schema.js';

// Self-registration from the app: the user first chooses "patient" or "doctor".

const account = { email: emailSchema, password: newPasswordSchema };

export const registerPatientSchema = createPatientSchema.extend(account);
export type RegisterPatientInput = z.input<typeof registerPatientSchema>;

/** A registered doctor stays `pending` until an administrator approves (CLAUDE.md §14). */
export const registerDoctorSchema = doctorProfileSchema.extend(account);
export type RegisterDoctorInput = z.input<typeof registerDoctorSchema>;
export type RegisterDoctorData = z.output<typeof registerDoctorSchema>;
