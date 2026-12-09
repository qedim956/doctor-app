import { describe, expect, it } from 'vitest';
import { localeFromHeader } from './locale.js';

describe('localeFromHeader (CLAUDE.md §17)', () => {
  it('picks the best supported language by q-weight, else az', () => {
    expect(localeFromHeader(undefined)).toBe('az');
    expect(localeFromHeader('ru')).toBe('ru');
    expect(localeFromHeader('en-GB,en;q=0.9')).toBe('en');
    expect(localeFromHeader('de-DE,de;q=0.9,ru;q=0.5,en;q=0.7')).toBe('en');
    expect(localeFromHeader('fr, de')).toBe('az');
  });
});
