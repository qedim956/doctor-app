import AsyncStorage from '@react-native-async-storage/async-storage';
import { shoppingList, type ShoppingLine } from '@clinic/domain';

/** The patient's shopping list, kept on the phone only (no health data, just foods and grams). */
export type CartLine = ShoppingLine & { bought: boolean };
export type Cart = { lines: CartLine[]; days: string[] };

const KEY = 'clinic.shopping-cart.v1';
const EMPTY: Cart = { lines: [], days: [] };

export async function loadCart(): Promise<Cart> {
  try {
    const raw = await AsyncStorage.getItem(KEY);
    return raw ? (JSON.parse(raw) as Cart) : EMPTY;
  } catch {
    return EMPTY;
  }
}

export async function saveCart(cart: Cart): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(cart));
}

/** Add one menu day; a day already in the cart is not added twice. `dayKey` = planId + day. */
export async function addDayToCart(dayKey: string, lines: ShoppingLine[]): Promise<Cart> {
  const cart = await loadCart();
  if (cart.days.includes(dayKey)) return cart;
  const merged = shoppingList([{ buy: cart.lines }, { buy: lines }]);
  const bought = new Set(cart.lines.filter((l) => l.bought).map((l) => l.key));
  const next: Cart = { days: [...cart.days, dayKey], lines: merged.map((l) => ({ ...l, bought: bought.has(l.key) && !lines.some((x) => x.key === l.key) })) };
  await saveCart(next);
  return next;
}
