import { z } from 'zod';
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH, RESET_CODE_LENGTH } from './auth.js';

/** Trimmed and lowercased so "Aysel@Mail.az " and "aysel@mail.az" are the same account. */
export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email({ error: 'Email düzgün deyil' }));

/** Policy for NEW passwords (set, change, reset). */
export const newPasswordSchema = z
  .string()
  .min(PASSWORD_MIN_LENGTH, `Parol ən azı ${PASSWORD_MIN_LENGTH} simvol olmalıdır`)
  .max(PASSWORD_MAX_LENGTH, `Parol ən çox ${PASSWORD_MAX_LENGTH} simvol ola bilər`);

/** Login does not re-check the policy: it must not reveal password rules or lock out old passwords. */
export const loginSchema = z.object({
  email: emailSchema,
  password: z.string().min(1, 'Parol daxil edin').max(PASSWORD_MAX_LENGTH),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, 'Hazırkı parolu daxil edin').max(PASSWORD_MAX_LENGTH),
    newPassword: newPasswordSchema,
  })
  .refine((d) => d.newPassword !== d.currentPassword, {
    path: ['newPassword'],
    message: 'Yeni parol köhnəsindən fərqli olmalıdır',
  });
export type ChangePasswordInput = z.infer<typeof changePasswordSchema>;

export const forgotPasswordSchema = z.object({ email: emailSchema });
export type ForgotPasswordInput = z.infer<typeof forgotPasswordSchema>;

export const resetPasswordSchema = z.object({
  email: emailSchema,
  code: z
    .string()
    .trim()
    .regex(new RegExp(`^\\d{${RESET_CODE_LENGTH}}$`), `Kod ${RESET_CODE_LENGTH} rəqəmdən ibarət olmalıdır`),
  newPassword: newPasswordSchema,
});
export type ResetPasswordInput = z.infer<typeof resetPasswordSchema>;

export const refreshSchema = z.object({ refreshToken: z.string().min(1) });
export type RefreshInput = z.infer<typeof refreshSchema>;

/** Doctor opens an app account for an existing patient. */
export const createPatientAccountSchema = z.object({ email: emailSchema });
export type CreatePatientAccountInput = z.infer<typeof createPatientAccountSchema>;
