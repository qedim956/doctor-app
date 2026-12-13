'use client';

import { createContext, useContext, useEffect, useMemo } from 'react';
import { DEFAULT_LOCALE, type Locale } from '@clinic/domain';
import { i18nFor, type I18n } from './messages';

const Ctx = createContext<I18n>(i18nFor(DEFAULT_LOCALE));

export function I18nProvider({ locale, children }: { locale: Locale; children: React.ReactNode }) {
  const value = useMemo(() => i18nFor(locale), [locale]);
  // <html lang> is static under cacheComponents; keep it in step here.
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export const useI18n = () => useContext(Ctx);
