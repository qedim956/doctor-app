import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, RESET_CODE_LENGTH } from './auth.js';
import { msg } from './text.js';

/** Trimmed and lowercased so "Aysel@Mail.az " and "aysel@mail.az" are the same account. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: msg('email_invalid') }));

/** Policy for NEW passwords (set, change, reset). */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, msg('password_min', { min: PASSWORD_MIN_LENGTH }))
  .max(PASSWORD_MAX_LENGTH, msg('password_max', { max: PASSWORD_MAX_LENGTH }));

/** Login does not re-check the policy: it must not reveal password rules or lock out old passwords. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Parol daxil edin').max(PASSWORD_MAX_LENGTH),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, msg('current_password_required')).max(PASSWORD_MAX_LENGTH),
    newPassword: newPasswordSchema,
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    path: ['newPassword'],
    message: msg('password_same'),
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  email: emailSchema,
  code: z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${RESET_CODE_LENGTH}}$`), msg('reset_code_format', { n: RESET_CODE_LENGTH })),
  newPassword: newPasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(1) });
export type RefreshInput = z.infer<typeof refreshSchema>;

/** Doctor opens an app account for an existing patient. */
export const createPatientAccountSchema = z.object({ email: emailSchema });
export type CreatePatientAccountInput = z.infer<typeof createPatientAccountSchema>;
