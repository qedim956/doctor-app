import { z } from 'zod';
import { FLUID_AMOUNT_MAX_ML, FLUID_AMOUNT_MIN_ML, FLUID_SOURCES } from './fluids.js';
import { msg } from './text.js';

export const createFluidIntakeSchema = z.object({
  amountMl: z
    .number()
    .int(msg('amount_int_ml'))
    .min(FLUID_AMOUNT_MIN_ML, msg('amount_min_ml', { min: FLUID_AMOUNT_MIN_ML }))
    .max(FLUID_AMOUNT_MAX_ML, msg('amount_max_ml', { max: FLUID_AMOUNT_MAX_ML })),
  // Optional: when omitted the server uses its own "now" (phone clock is not trusted).
  consumedAt: z.iso
    .datetime({ offset: true, error: msg('intake_time_format') })
    .optional(),
  source: z.enum(FLUID_SOURCES, { error: msg('fluid_source') }).default('drink'),
});

/** Request body as sent: `source` may be omitted (defaults to "drink"). */
export type CreateFluidIntakeInput = z.input<typeof createFluidIntakeSchema>;
/** After validation: `source` is always set. */
export type ParsedFluidIntakeInput = z.output<typeof createFluidIntakeSchema>;
