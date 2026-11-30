import { z } from 'zod';
import { FLUID_AMOUNT_MAX_ML, FLUID_AMOUNT_MIN_ML } from './fluids.js';

export const createFluidIntakeSchema = z.object({
  amountMl: z
    .number()
    .int('Miqdar tam ədəd olmalıdır (ml)')
    .min(FLUID_AMOUNT_MIN_ML, `Miqdar ən azı ${FLUID_AMOUNT_MIN_ML} ml olmalıdır`)
    .max(FLUID_AMOUNT_MAX_ML, `Miqdar ən çox ${FLUID_AMOUNT_MAX_ML} ml ola bilər`),
  // Optional: when omitted the server uses its own "now" (phone clock is not trusted).
  consumedAt: z.iso.datetime({ offset: true }).optional(),
});

export type CreateFluidIntakeInput = z.infer<typeof createFluidIntakeSchema>;
