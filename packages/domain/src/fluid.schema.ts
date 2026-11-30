import { z } from 'zod';
import { FLUID_AMOUNT_MAX_ML, FLUID_AMOUNT_MIN_ML, FLUID_SOURCES } from './fluids.js';

export const createFluidIntakeSchema = z.object({
  amountMl: z
    .number()
    .int('Miqdar tam ədəd olmalıdır (ml)')
    .min(FLUID_AMOUNT_MIN_ML, `Miqdar ən azı ${FLUID_AMOUNT_MIN_ML} ml olmalıdır`)
    .max(FLUID_AMOUNT_MAX_ML, `Miqdar ən çox ${FLUID_AMOUNT_MAX_ML} ml ola bilər`),
  // Optional: when omitted the server uses its own "now" (phone clock is not trusted).
  consumedAt: z.iso
    .datetime({ offset: true, error: 'İçmə vaxtı tam tarix və saat olmalıdır (ISO 8601, saat qurşağı ilə)' })
    .optional(),
  source: z.enum(FLUID_SOURCES, { error: 'Mənbə: içki və ya qida' }).default('drink'),
});

/** Request body as sent: `source` may be omitted (defaults to "drink"). */
export type CreateFluidIntakeInput = z.input<typeof createFluidIntakeSchema>;
/** After validation: `source` is always set. */
export type ParsedFluidIntakeInput = z.output<typeof createFluidIntakeSchema>;
