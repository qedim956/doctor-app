import { Image, Linking, Pressable, View } from 'react-native';
import { RECIPE_IMAGES, type RecipeImage } from '../lib/recipe-images';
import { AppText } from './ui';
import { tr } from '../i18n/translate';

/** Dish photo with the Unsplash credit, or nothing when the dish has no checked photo. */
export function RecipePhoto({ recipeKey, height = 180 }: { recipeKey: string; height?: number }) {
  const img = RECIPE_IMAGES[recipeKey];
  return img ? <Photo img={img} height={height} /> : null;
}

/** A checked photo with its Unsplash credit. */
export function Photo({ img, height = 180 }: { img: RecipeImage; height?: number }) {
  return (
    <View className="gap-1">
      <Image source={{ uri: img.uri }} style={{ width: '100%', height, borderRadius: 20 }} resizeMode="cover" accessibilityIgnoresInvertColors />
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(img.authorUrl)}>
        <AppText variant="caption" className="text-xs">
          {tr('common.photoCredit', { author: img.author })}
        </AppText>
      </Pressable>
    </View>
  );
}
