import { useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useLocalSearchParams } from 'expo-router';
import type { RecipeView } from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { errorMessage } from '../../src/lib/errors';
import { AppText, Card, ErrorBanner, NoticeBanner, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';
import { RecipePhoto } from '../../src/components/RecipePhoto';

const ROWS: Array<[keyof RecipeView['nutrition']['perServing'], string, string]> = [
  ['energy_kcal', 'Enerji', 'kkal'],
  ['protein_g', 'Zülal', 'q'],
  ['carbohydrate_g', 'Karbohidrat', 'q'],
  ['fat_g', 'Yağ', 'q'],
  ['fiber_g', 'Lif', 'q'],
  ['potassium_mg', 'Kalium', 'mq'],
  ['phosphorus_mg', 'Fosfor', 'mq'],
  ['sodium_mg', 'Natrium', 'mq'],
  ['calcium_mg', 'Kalsium', 'mq'],
  ['water_g', 'Su', 'q'],
];

const show = (v: number | null, unit: string) => (v === null ? 'bilinmir' : `${Math.round(v * 10) / 10} ${unit}`);

/** One dish: ingredients, preparation, nutrition per serving with what it does not include. */
export default function RecipeScreen() {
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
      <Stack.Screen options={{ title: recipe.names.az }} />
      <RecipePhoto recipeKey={recipe.key} height={220} />
      <Card className="gap-2">
        <AppText variant="heading">{recipe.names.az}</AppText>
        <AppText variant="caption">
          {recipe.servings} porsiya · bir porsiyanın dəyərləri:
        </AppText>
        {ROWS.map(([k, label, unit]) => (
          <View key={k} className="flex-row justify-between">
            <AppText>{label}</AppText>
            <AppText className="font-semibold">{show(s[k], unit)}</AppText>
          </View>
        ))}
      </Card>

      <NoticeBanner message="Əlavə duz bu hesablamaya daxil deyil: duz natriumu artırır. Dəyərlər çiy tərkibdən hesablanıb; bişmə zamanı bəzi minerallar (məs. kalium) bir qədər azala bilər." />
      {recipe.status === 'draft' && (
        <AppText variant="caption">Resept hələ həkim tərəfindən yoxlanılmayıb.</AppText>
      )}

      <Card className="gap-1">
        <AppText variant="heading">Tərkib</AppText>
        {recipe.ingredients.map((i) => (
          <View key={i.position} className="flex-row justify-between gap-3">
            <AppText className="flex-1">{i.names?.az ?? i.foodKey ?? '—'}</AppText>
            <AppText variant="caption">{i.grams} q</AppText>
          </View>
        ))}
        {recipe.waterMl ? <AppText variant="caption">+ {recipe.waterMl} ml su</AppText> : null}
      </Card>

      <Card className="gap-1">
        <AppText variant="heading">Hazırlanması</AppText>
        <AppText>{recipe.preparation}</AppText>
        {recipe.note && <AppText variant="caption">{recipe.note}</AppText>}
      </Card>
      <AppText variant="caption">Qida dəyərlərinin mənbəyi: USDA FoodData Central (SR Legacy).</AppText>
    </Screen>
  );
}
