// Illustrative dish photos from Unsplash (Unsplash License, free to use; credit shown anyway).
// Only photos checked on their Unsplash page; dishes without a good match keep the illustration.
// The photo is decoration: nutrition always comes from the food database, never from the image.

export type RecipeImage = { uri: string; author: string; authorUrl: string; pageUrl: string };

const u = (id: string) => `https://images.unsplash.com/photo-${id}?w=900&q=70&fit=crop`;
const UTM = '?utm_source=clinic_nutrition_app&utm_medium=referral';

export const RECIPE_IMAGES: Record<string, RecipeImage> = {
  plov_lamb: { uri: u('1785571903557-dce44dcf3eab'), author: 'Zulfugar Karimov', authorUrl: `https://unsplash.com/@zulfugarkarimov${UTM}`, pageUrl: `https://unsplash.com/photos/zQFV2SW0FVI${UTM}` },
  yarpaq_dolmasi: { uri: u('1759679134771-835a874351fe'), author: 'Nellie Adamyan', authorUrl: `https://unsplash.com/@nellie_adamyan${UTM}`, pageUrl: `https://unsplash.com/photos/J7pCrGWuXgg${UTM}` },
  dusbere: { uri: u('1708782340699-599c20fa5eec'), author: 'Rimsha Noor', authorUrl: `https://unsplash.com/@rimshaj123${UTM}`, pageUrl: `https://unsplash.com/photos/DTEQBnJwq7A${UTM}` },
  piti: { uri: u('1775229910950-0b7a99bf8674'), author: 'tommao wang', authorUrl: `https://unsplash.com/@tommaomaoer${UTM}`, pageUrl: `https://unsplash.com/photos/icRCFbPR0_0${UTM}` },
  qutab_etli: { uri: u('1767974916988-5b63acdbcaa8'), author: 'tommao wang', authorUrl: `https://unsplash.com/@tommaomaoer${UTM}`, pageUrl: `https://unsplash.com/photos/y_lgy-26sZA${UTM}` },
  coban_salati: { uri: u('1762361572897-3debc28f6e84'), author: 'Edward Lawrence', authorUrl: `https://unsplash.com/@edw_lawr${UTM}`, pageUrl: `https://unsplash.com/photos/RhSuirhXLSI${UTM}` },
};
