import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import { AppText, Button, Card, Screen } from '../src/components/ui';
import { weightLabel } from '../src/components/MealPlanView';
import { type Cart, loadCart, saveCart } from '../src/lib/shopping-cart';
import { localName } from '../src/i18n/translate';
import { useI18n } from '../src/i18n/I18nProvider';

/** Shopping list built from menu days: tick items while shopping; kept on the phone. */
export default function ShoppingScreen() {
  const { t } = useI18n();
  const [cart, setCart] = useState<Cart | null>(null);

  useEffect(() => {
    void loadCart().then(setCart);
  }, []);

  const update = useCallback((next: Cart) => {
    setCart(next);
    void saveCart(next);
  }, []);

  if (!cart) return <Screen />;
  const days = cart.days.map((k) => t('diaryAdd.day', { n: k.split(':').pop() ?? '' })).join(', ');
  const left = cart.lines.filter((l) => !l.bought);
  const bought = cart.lines.filter((l) => l.bought);

  return (
    <Screen>
      <View className="gap-3">
        <AppText variant="heading">{t('mealPlan.cartTitle')}</AppText>
        {cart.lines.length === 0 ? (
          <Card>
            <AppText>{t('mealPlan.cartEmpty')}</AppText>
          </Card>
        ) : (
          <>
            <AppText variant="caption">{t('mealPlan.cartDays', { days })}</AppText>
            <AppText variant="caption">{t('mealPlan.cartHint')}</AppText>
            <Card className="gap-1">
              {[...left, ...bought].map((l) => (
                <Pressable
                  key={l.key}
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: l.bought }}
                  onPress={() => update({ ...cart, lines: cart.lines.map((x) => (x.key === l.key ? { ...x, bought: !x.bought } : x)) })}
                  className="flex-row items-center justify-between gap-3 py-2"
                >
                  <AppText className={`flex-1 ${l.bought ? 'line-through opacity-50' : ''}`}>
                    {l.bought ? '☑' : '☐'} {localName(l.names)}
                  </AppText>
                  <AppText className={`font-semibold ${l.bought ? 'opacity-50' : ''}`}>{weightLabel(l.grams)}</AppText>
                </Pressable>
              ))}
            </Card>
            {bought.length > 0 && <Button title={t('mealPlan.cartClearBought')} variant="secondary" onPress={() => update({ ...cart, lines: left })} />}
            <Button title={t('mealPlan.cartClearAll')} variant="secondary" onPress={() => update({ lines: [], days: [] })} />
          </>
        )}
      </View>
    </Screen>
  );
}
