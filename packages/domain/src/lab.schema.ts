import { z } from 'zod';
import { LAB_TYPES, LAB_UNITS } from './labs.js';
import { msg } from './text.js';

export const createLabSchema = z
  .object({
    type: z.enum(LAB_TYPES),
    value: z.number().positive(msg('value_positive')),
    unit: z.string().trim().min(1, msg('unit_required')),
    takenAt: z.iso.date(),
    /** Reference range printed on the lab report, in the same unit as `value`. Optional. */
    referenceLow: z.number().nonnegative(msg('reference_negative')).optional(),
    referenceHigh: z.number().positive(msg('reference_positive')).optional(),
  })
  .superRefine((data, ctx) => {
    if (data.referenceLow !== undefined && data.referenceHigh !== undefined && data.referenceLow > data.referenceHigh) {
      ctx.addIssue({
        code: 'custom',
        path: ['referenceHigh'],
        message: msg('reference_order'),
      });
    }
    const allowed = Object.keys(LAB_UNITS[data.type].factors);
    if (!allowed.includes(data.unit)) {
      ctx.addIssue({
        code: 'custom',
        path: ['unit'],
        message: msg('lab_unit', { units: allowed.join(', ') }),
      });
    }
  });

export type CreateLabInput = z.infer<typeof createLabSchema>;