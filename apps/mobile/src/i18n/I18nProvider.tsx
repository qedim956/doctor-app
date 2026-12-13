import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { DEFAULT_LOCALE, type Locale, localeSchema } from '@clinic/domain';
import { api } from '../lib/api';
import { useAuth } from '../lib/auth/AuthProvider';
import { type MessageKey, type Params, setActiveLocale, translate } from './translate';

const KEY = 'language';

type I18n = {
  locale: Locale;
  setLocale: (l: Locale) => Promise<void>;
  t: (key: MessageKey, params?: Params) => string;
};

const I18nContext = createContext<I18n | null>(null);

/**
 * UI language (CLAUDE.md §17): the signed-in user's stored preference wins; before sign-in the
 * device keeps the last choice. Changing it never touches patient data.
 */
export function I18nProvider({ children }: { children: ReactNode }) {
  const { user } = useAuth();
  const [locale, setLocaleState] = useState<Locale>(DEFAULT_LOCALE);

  useEffect(() => {
    void SecureStore.getItemAsync(KEY)
      .then((v) => {
        const parsed = localeSchema.safeParse(v);
        if (parsed.success) setLocaleState(parsed.data);
      })
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (user?.language) setLocaleState(user.language);
  }, [user?.language]);

  const setLocale = useCallback(
    async (l: Locale) => {
      setLocaleState(l);
      await SecureStore.setItemAsync(KEY, l).catch(() => undefined);
      if (user) await api.auth.setLanguage(l);
    },
    [user],
  );

  setActiveLocale(locale);
  const value = useMemo<I18n>(() => ({ locale, setLocale, t: (key, params) => translate(locale, key, params) }), [locale, setLocale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  const ctx = useContext(I18nContext);
  if (!ctx) throw new Error('useI18n outside I18nProvider');
  return ctx;
}
