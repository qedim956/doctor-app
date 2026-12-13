// Illustrative photos for the dish kinds the menu composer picks (Unsplash License; credit shown).
// Each page was checked to be free (not Unsplash+). Decoration only: nutrition never comes from a photo.
// No "dairy" photo: the free candidates showed honey and banana, wrong for diabetes / hemodialysis menus.
import type { MealPhoto } from '@clinic/domain';
import type { RecipeImage } from './recipe-images';

const u = (id: string) => `https://images.unsplash.com/photo-${id}?w=900&q=70&fit=crop`;
const UTM = '?utm_source=clinic_nutrition_app&utm_medium=referral';
const img = (id: string, author: string, user: string, page: string): RecipeImage => ({
  uri: u(id),
  author,
  authorUrl: `https://unsplash.com/@${user}${UTM}`,
  pageUrl: `https://unsplash.com/photos/${page}${UTM}`,
});

export const MEAL_PHOTO_IMAGES: Partial<Record<MealPhoto, RecipeImage>> = {
  soup: img('1741796105489-33ea406ac1b7', 'Elena Leya', 'foodistika', 'sIKxa702NbA'),
  stew: img('1689860892307-7db54ab276ba', 'nilufar nattaq', 'nillufar', 'WgrOML7JhSU'),
  grilled_meat: img('1796227507586-091da84c3e5d', 'Hakan Çınar', 'altimod', 'TV-Ulxiwvu4'),
  chicken: img('1756652242315-a700af040e0e', 'Joceline Painho', 'jpainho', 'YBoZUbc3Uj4'),
  fish: img('1700760933848-194ad3408fc4', 'Farhad Ibrahimzade', 'ferhadd', 'asQ6VI-pL2k'),
  dolma: img('1786174045070-be6a0da3a39d', 'Chez Le Libanais', 'chezlelibanais', '3j7eDmat57U'),
  porridge: img('1654171569419-68baf12fc6cd', 'Chris Curry', 'chriscurry92', '03XDFVtBgfk'),
  eggs: img('1574179048386-51307266fe7e', 'Haoward Nguyen', 'photos_by_me', 'KOTPFoCxbs0'),
  salad: img('1605291535126-2d71fea483c1', 'logan jeffrey', 'foodjetsexpress', 'yiGU1vhY3l4'),
  vegetables: img('1761315414257-e402bedaa43e', 'Diego Arenas de Rodrigo', 'diegoarenasderodrigo', '5F_LLhyz23o'),
  fruit: img('1641642399576-487909d0ddbc', 'VD Photography', 'vdphotography', 'sEK8OMsJJ08'),
};
