import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import type { RecipeView } from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { AppText, Card, ErrorBanner, NoticeBanner, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';
import { RecipePhoto } from '../../src/components/RecipePhoto';
import { MessageKey, localName, tr } from '../../src/i18n/translate';
import { useI18n } from '../../src/i18n/I18nProvider';

const ROWS = [
  ['energy_kcal', 'nutrient.energy', 'kcal'],
  ['protein_g', 'nutrient.protein', 'g'],
  ['carbohydrate_g', 'nutrient.carbohydrate', 'g'],
  ['fat_g', 'nutrient.fat', 'g'],
  ['fiber_g', 'nutrient.fiber', 'g'],
  ['potassium_mg', 'nutrient.potassium', 'mg'],
  ['phosphorus_mg', 'nutrient.phosphorus', 'mg'],
  ['sodium_mg', 'nutrient.sodium', 'mg'],
  ['calcium_mg', 'nutrient.calcium', 'mg'],
  ['water_g', 'nutrient.water', 'g'],
] as const satisfies ReadonlyArray<readonly [keyof RecipeView['nutrition']['perServing'], MessageKey, 'kcal' | 'g' | 'mg']>;

const show = (v: number | null, unit: 'kcal' | 'g' | 'mg') => (v === null ? tr('meals.unknownValue') : `${Math.round(v * 10) / 10} ${tr(`units.${unit}`)}`);

/** One dish: ingredients, preparation, nutrition per serving with what it does not include. */
export default function RecipeScreen() {
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { colors } = useTheme();
  const [recipe, setRecipe] = useState<RecipeView | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.recipes
      .get(id)
      .then(setRecipe)
      .catch((e: unknown) => setError(errorMessage(e)));
  }, [id]);

  if (!recipe) {
    return <Screen>{error ? <ErrorBanner message={error} /> : <ActivityIndicator color={colors.primary} />}</Screen>;
  }

  const s = recipe.nutrition.perServing;
  return (
    <Screen>
      <Stack.Screen options={{ title: localName(recipe.names) }} />
      <RecipePhoto recipeKey={recipe.key} height={220} />
      <Card className="gap-2">
        <AppText variant="heading">{localName(recipe.names)}</AppText>
        <AppText variant="caption">
          {t('recipe.perServing', { n: recipe.servings })}
        </AppText>
        {ROWS.map(([k, label, unit]) => (
          <View key={k} className="flex-row justify-between">
            <AppText>{t(label)}</AppText>
            <AppText className="font-semibold">{show(s[k], unit)}</AppText>
          </View>
        ))}
      </Card>

      <NoticeBanner message={t('recipe.saltNote')} />
      {recipe.status === 'draft' && (
        <AppText variant="caption">{t('recipe.draft')}</AppText>
      )}

      <Card className="gap-1">
        <AppText variant="heading">{t('recipe.ingredients')}</AppText>
        {recipe.ingredients.map((i) => (
          <View key={i.position} className="flex-row justify-between gap-3">
            <AppText className="flex-1">{i.names ? localName(i.names) : (i.foodKey ?? '—')}</AppText>
            <AppText variant="caption">{i.grams} {t('units.g')}</AppText>
          </View>
        ))}
        {recipe.waterMl ? <AppText variant="caption">{t('recipe.water', { ml: recipe.waterMl })}</AppText> : null}
      </Card>

      <Card className="gap-1">
        <AppText variant="heading">{t('recipe.preparation')}</AppText>
        <AppText>{recipe.preparation}</AppText>
        {recipe.note && <AppText variant="caption">{recipe.note}</AppText>}
      </Card>
      <AppText variant="caption">{t('recipe.source')}</AppText>
    </Screen>
  );
}
