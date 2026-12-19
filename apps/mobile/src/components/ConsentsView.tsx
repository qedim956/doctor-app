import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import type { ConsentsStatus } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { useI18n } from '../i18n/I18nProvider';
import { useTheme } from '../theme/useTheme';
import { AppText, Badge, Button, Card, ErrorBanner, NoticeBanner, Screen } from './ui';

/**
 * The patient's consents (CLAUDE.md §19): versioned texts from the server, every decision is a
 * new record. Used as the first screen when the required consent is missing, and from Profile.
 */
export function ConsentsView({ patientId, gate = false, onChanged }: { patientId: string; gate?: boolean; onChanged?: (s: ConsentsStatus) => void }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [data, setData] = useState<ConsentsStatus | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const s = await api.consents.get(patientId);
      setData(s);
      setError(null);
      onChanged?.(s);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [patientId, onChanged]);

  useEffect(() => {
    void load();
  }, [load]);

  const decide = async (kind: ConsentsStatus['documents'][number]['kind'], version: number, granted: boolean) => {
    setBusy(kind);
    setError(null);
    try {
      const s = await api.consents.decide(patientId, { kind, version, granted });
      setData(s);
      onChanged?.(s);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  // In the gate only the missing required texts are shown; everything else is in Profile.
  const docs = data?.documents.filter((d) => !gate || (d.required && !d.granted)) ?? [];
  return (
    <Screen>
      {gate && <AppText variant="heading">{t('consents.intro')}</AppText>}
      {data?.status === 'draft' && <NoticeBanner message={t('consents.draft')} />}
      {error && <ErrorBanner message={error} />}
      {!data && !error && <ActivityIndicator color={colors.primary} />}
      {docs.map((d) => (
        <Card key={d.kind} className="gap-3">
          <View className="flex-row items-start gap-2">
            <AppText variant="heading" className="flex-1">
              {d.title}
            </AppText>
            <Badge label={d.required ? t('consents.required') : t('consents.optional')} />
          </View>
          <AppText selectable>{d.body}</AppText>
          <AppText variant="caption">
            {d.granted ? t('consents.granted') : t('consents.notGranted')}
            {d.decidedAt ? ` · ${t('consents.decidedAt', { date: d.decidedAt.slice(0, 10) })}` : ''}
          </AppText>
          {!d.granted && <Button title={t('consents.accept')} loading={busy === d.kind} onPress={() => void decide(d.kind, d.version, true)} />}
          {d.granted && !d.required && (
            <Button variant="secondary" title={t('consents.withdraw')} loading={busy === d.kind} onPress={() => void decide(d.kind, d.version, false)} />
          )}
        </Card>
      ))}
    </Screen>
  );
}
