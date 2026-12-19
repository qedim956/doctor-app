import type { Locale } from '@clinic/domain';
import { dialysis, questionnaire } from './forms';
import { auth, doctorProfile, screens } from './auth';
import { bmi, fluidTarget, idwg, plan, rule, targets, weight } from './clinical';
import { assistant } from './assistant';
import { common } from './common';
import { consents } from './consents';
import { doctor } from './doctor';
import { labType, reminders } from './labs';
import { diagnosis, profile, tabs } from './profile';
import { diaryAdd, doctors, labs, nutrient, recipe } from './screens';
import { foodDiary, mealPlan, monitoring, stones, vitals } from './tracking';
import { diary, fluids, home, meals, units } from './tabs';

const NAMESPACES = { common, auth, screens, doctorProfile, tabs, diagnosis, profile, labType, reminders, home, meals, units, diary, fluids, nutrient, labs, doctors, diaryAdd, recipe, questionnaire, dialysis, targets, plan, fluidTarget, bmi, rule, weight, idwg, vitals, monitoring, foodDiary, mealPlan, stones, doctor, assistant, consents };

type Namespaces = typeof NAMESPACES;
export type Messages = { [K in keyof Namespaces]: Namespaces[K]['az'] };

function forLocale(l: Locale): Messages {
  return Object.fromEntries(Object.entries(NAMESPACES).map(([k, v]) => [k, v[l]])) as Messages;
}

export const MESSAGES: Record<Locale, Messages> = { az: forLocale('az'), ru: forLocale('ru'), en: forLocale('en') };
