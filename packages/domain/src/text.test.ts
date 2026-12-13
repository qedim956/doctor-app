import { describe, expect, it } from 'vitest';
import { localize, msg, parseMsg } from './text.js';
import { TEXTS } from './texts.js';

describe('msg / localize (CLAUDE.md §17)', () => {
  it('fills params in each language', () => {
    const m = msg('password_min', { min: 8 });
    expect(m).toBe('@password_min?min=8');
    expect(localize(m, 'az')).toBe('Parol ən azı 8 simvol olmalıdır');
    expect(localize(m, 'ru')).toBe('Пароль должен быть не короче 8 символов');
    expect(localize(m, 'en')).toBe('Password must be at least 8 characters');
  });

  it('params with separators survive the round trip', () => {
    expect(localize(msg('lab_unit', { units: 'mg/dL, µmol/L' }), 'en')).toBe('Units for this test: mg/dL, µmol/L');
  });

  it('a token inside params is localized too', () => {
    const basis = msg('basis_g_per_kg', { range: '0.55–0.6', kg: 70, weight: msg('weight_actual') });
    expect(localize(basis, 'ru')).toBe('0.55–0.6 г/кг × 70 кг (фактический вес)');
  });

  it('plain text and unknown codes pass through unchanged', () => {
    expect(localize('Some text', 'ru')).toBe('Some text');
    expect(localize('@no_such_code', 'en')).toBe('@no_such_code');
    expect(parseMsg('@no_such_code')).toBeNull();
  });

  it('every text has the same placeholders in all languages', () => {
    const names = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
    for (const [code, t] of Object.entries(TEXTS)) {
      expect(names(t.ru), `${code} ru`).toEqual(names(t.az));
      expect(names(t.en), `${code} en`).toEqual(names(t.az));
    }
  });
});
