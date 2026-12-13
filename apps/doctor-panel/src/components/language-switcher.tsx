'use client';

import { useTransition } from 'react';
import { LOCALES, type Locale } from '@clinic/domain';
import { useI18n } from '@/i18n/client';
import { setLanguageAction } from '@/app/language-actions';

const NAMES: Record<Locale, string> = { az: 'Azərbaycanca', ru: 'Русский', en: 'English' };

export function LanguageSwitcher() {
  const { locale, t } = useI18n();
  const [pending, startTransition] = useTransition();
  return (
    <select
      aria-label={t('common.language')}
      value={locale}
      disabled={pending}
      onChange={(e) => {
        const next = e.target.value;
        startTransition(() => setLanguageAction(next));
      }}
      className="rounded-md border bg-transparent px-2 py-1 text-sm"
    >
      {LOCALES.map((l) => (
        <option key={l} value={l}>
          {NAMES[l]}
        </option>
      ))}
    </select>
  );
}
