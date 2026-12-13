import { describe, expect, it } from 'vitest';
import { shoppingList } from './meal-plans.js';

const names = (az: string) => ({ az, ru: az, en: az });

describe('shoppingList', () => {
  it('sums the same food across items, rounds up and sorts heaviest first', () => {
    const list = shoppingList([
      { buy: [{ key: 'bulgur_dry', names: names('Bulqur'), grams: 60 }] },
      { buy: [{ key: 'onion_raw', names: names('Soğan'), grams: 12.4 }, { key: 'bulgur_dry', names: names('Bulqur'), grams: 30 }] },
      {},
    ]);
    expect(list.map((l) => [l.key, l.grams])).toEqual([['bulgur_dry', 90], ['onion_raw', 13]]);
  });
});
