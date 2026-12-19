import { AssistantEntry } from '../../src/components/AssistantEntry';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, View } from 'react-native';
import { router, useFocusEffect } from 'expo-router';
import type { NutrientTargets, RecipeView } from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { usePatientId } from '../../src/lib/auth/AuthProvider';
import { NutrientTargetsCard } from '../../src/components/NutrientTargetsCard';
import { PatientMealPlanCard } from '../../src/components/PatientMealPlanCard';
import { type IconName, IconBubble } from '../../src/components/charts';
import { RecipePhoto } from '../../src/components/RecipePhoto';
import { errorMessage } from '../../src/lib/errors';
import { AppText, Card, ErrorBanner, NoticeBanner, Screen } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';
import { localName, tr } from '../../src/i18n/translate';
import { useI18n } from '../../src/i18n/I18nProvider';

const CATEGORY = {
  main: 'meals.catMain',
  soup: 'meals.catSoup',
  salad: 'meals.catSalad',
  pastry: 'meals.catPastry',
  dessert: 'meals.catDessert',
  side: 'meals.catSide',
  breakfast: 'meals.catBreakfast',
} as const;
const categoryLabel = (c: string) => (c in CATEGORY ? tr(CATEGORY[c as keyof typeof CATEGORY]) : c);

const CATEGORY_ICON: Record<string, { icon: IconName; tone: 'primary' | 'accent' | 'success' | 'info' }> = {
  main: { icon: 'pot-steam-outline', tone: 'primary' },
  soup: { icon: 'bowl-mix-outline', tone: 'accent' },
  salad: { icon: 'leaf', tone: 'success' },
  pastry: { icon: 'bread-slice-outline', tone: 'accent' },
  dessert: { icon: 'cupcake', tone: 'primary' },
  side: { icon: 'rice', tone: 'info' },
  breakfast: { icon: 'egg-fried', tone: 'accent' },
};

const fmt = (v: number | null, unit: 'kcal' | 'g' | 'mg') => (v === null ? tr('meals.unknownValue') : `${Math.round(v)} ${tr(`units.${unit}`)}`);

/** Azerbaijani dishes with nutrition per serving (from the verified-source food database). */
export default function MealsScreen() {
  const { t } = useI18n();
  const { colors } = useTheme();
  const patientId = usePatientId();
  const [recipes, setRecipes] = useState<RecipeView[] | null>(null);
  const [targets, setTargets] = useState<NutrientTargets | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [r, t] = await Promise.all([api.recipes.list(), api.nutrition.targets(patientId)]);
      setRecipes(r);
      setTargets(t);
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [patientId]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  return (
    <Screen>
      {error && <ErrorBanner message={error} />}
      <PatientMealPlanCard patientId={patientId} canGenerate={targets?.status === 'ready'} />
      <AssistantEntry />
      {targets && <NutrientTargetsCard data={targets} />}
      <AppText variant="heading">{t('meals.national')}</AppText>
      {!recipes && !error && <ActivityIndicator color={colors.primary} />}
      {recipes?.some((r) => r.status === 'draft') && (
        <NoticeBanner message={t('meals.unreviewed')} />
      )}
      {recipes?.length === 0 && <AppText variant="caption">{t('meals.none')}</AppText>}
      {recipes?.map((r) => {
        const s = r.nutrition.perServing;
        return (
          <Pressable
            key={r.id}
            accessibilityRole="button"
            onPress={() => router.push({ pathname: '/recipe/[id]', params: { id: r.id } })}
            className="active:opacity-80"
          >
            <Card className="gap-3">
              <RecipePhoto recipeKey={r.key} height={160} />
              <View className="flex-row items-center gap-3">
                <IconBubble name={CATEGORY_ICON[r.category]?.icon ?? 'food'} tone={CATEGORY_ICON[r.category]?.tone ?? 'primary'} size={56} />
                <View className="flex-1">
                  <AppText variant="heading">{localName(r.names)}</AppText>
                  <AppText variant="caption">{categoryLabel(r.category)}</AppText>
                </View>
              </View>
              <AppText variant="caption">
                {t('meals.perServing', {
                  energy: fmt(s.energy_kcal, 'kcal'),
                  protein: fmt(s.protein_g, 'g'),
                  potassium: fmt(s.potassium_mg, 'mg'),
                  phosphorus: fmt(s.phosphorus_mg, 'mg'),
                  sodium: fmt(s.sodium_mg, 'mg'),
                })}
              </AppText>
            </Card>
          </Pressable>
        );
      })}
    </Screen>
  );
}
