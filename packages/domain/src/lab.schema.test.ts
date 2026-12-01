import { describe, expect, it } from 'vitest';
import { createLabSchema } from './lab.schema.js';

const base = { type: 'potassium', value: 4.5, unit: 'mmol/L', takenAt: '2026-11-28' } as const;

describe('createLabSchema: reference range (CLAUDE.md §6)', () => {
  it('is optional', () => {
    expect(createLabSchema.safeParse(base).success).toBe(true);
  });

  it('accepts one or both limits as printed on the report', () => {
    expect(createLabSchema.safeParse({ ...base, referenceLow: 3.5, referenceHigh: 5.1 }).success).toBe(true);
    expect(createLabSchema.safeParse({ ...base, referenceHigh: 5.1 }).success).toBe(true);
    expect(createLabSchema.safeParse({ ...base, referenceLow: 0 }).success).toBe(true);
  });

  it('rejects low > high and negative limits', () => {
    const swapped = createLabSchema.safeParse({ ...base, referenceLow: 5.1, referenceHigh: 3.5 });
    expect(swapped.success).toBe(false);
    expect(swapped.error?.issues[0]?.path).toEqual(['referenceHigh']);
    expect(createLabSchema.safeParse({ ...base, referenceLow: -1 }).success).toBe(false);
  });

  it('has no way for the client to set the source (the server decides)', () => {
    const parsed = createLabSchema.parse({ ...base, source: 'clinician_entry' });
    expect(parsed).not.toHaveProperty('source');
  });
});
