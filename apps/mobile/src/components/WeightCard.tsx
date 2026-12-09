import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { createWeightSchema } from '@clinic/domain';
import type { WeightHistory } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { parseNumber } from '../lib/questionnaire';
import { useTheme } from '../theme/useTheme';
import { AppText, Button, Card, ErrorBanner, TextField } from './ui';
import { useI18n } from '../i18n/I18nProvider';
import { txt } from '../i18n/translate';

const TREND_POINTS = 8;

function todayIso() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const shortDate = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}`;

/**
 * Body weight history (CLAUDE.md §6, §12): latest weight, trend of the last measurements and,
 * when `editable`, a form. One weight per day; a second entry for the same day is the correction.
 * On hemodialysis, session weights and the dry weight stay on the dialysis screen.
 */
export function WeightCard({ patientId, editable }: { patientId: string; editable: boolean }) {
  const { t } = useI18n();
  const { colors } = useTheme();
  const [data, setData] = useState<WeightHistory | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({ weight: '', date: todayIso() });
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.weights.history(patientId));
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

  const save = async () => {
    const parsed = createWeightSchema.safeParse({ weightKg: parseNumber(form.weight) ?? Number.NaN, measuredOn: form.date.trim() });
    if (!parsed.success) return setError(txt(parsed.error.issues[0]?.message ?? '') || t('weight.checkData'));
    setBusy(true);
    try {
      await api.weights.add(patientId, parsed.data);
      setForm({ weight: '', date: todayIso() });
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const points = data?.records.slice(-TREND_POINTS) ?? [];
  const min = Math.min(...points.map((p) => p.weightKg));
  const max = Math.max(...points.map((p) => p.weightKg));
  const H = 80;
  // Bars span the min–max range so small changes stay visible; a flat series gets mid height.
  const height = (kg: number) => (max === min ? H / 2 : 12 + ((kg - min) / (max - min)) * (H - 12));
  const prev = data && data.records.length >= 2 ? data.records[data.records.length - 2] : null;
  const diff = data?.latest && prev ? Math.round((data.latest.weightKg - prev.weightKg) * 10) / 10 : null;

  return (
    <Card className="gap-3">
      <AppText variant="heading">{t('weight.title')}</AppText>
      {error && <ErrorBanner message={error} />}
      {data && !data.latest && <AppText variant="caption">{t('weight.none')}</AppText>}
      {data?.latest && (
        <View className="flex-row items-end gap-3">
          <AppText variant="value">
            {data.latest.weightKg} <AppText variant="caption">{t('units.kg')}</AppText>
          </AppText>
          <AppText variant="caption" className="pb-1">
            {shortDate(data.latest.measuredOn)}
            {diff !== null ? t('weight.sincePrevious', { diff: `${diff > 0 ? '+' : ''}${diff}` }) : ''}
          </AppText>
        </View>
      )}
      {points.length >= 2 && (
        <View className="gap-1">
          <View style={{ height: H, flexDirection: 'row', alignItems: 'flex-end', gap: 6 }}>
            {points.map((p, i) => (
              <View
                key={p.measuredOn}
                style={{ flex: 1, height: height(p.weightKg), borderRadius: 6, backgroundColor: i === points.length - 1 ? colors.primary : colors.muted }}
              />
            ))}
          </View>
          <View className="flex-row" style={{ gap: 6 }}>
            {points.map((p) => (
              <AppText key={p.measuredOn} variant="caption" className="flex-1 text-center text-xs">
                {shortDate(p.measuredOn)}
              </AppText>
            ))}
          </View>
          <AppText variant="caption">
            {t('weight.range', { n: points.length, min, max })}
          </AppText>
        </View>
      )}
      {editable && (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <View className="flex-1">
              <TextField label={t('weight.weightKg')} value={form.weight} onChangeText={(weight) => setForm({ ...form, weight })} keyboardType="decimal-pad" />
            </View>
            <View className="flex-1">
              <TextField label={t('weight.date')} value={form.date} onChangeText={(date) => setForm({ ...form, date })} autoCapitalize="none" />
            </View>
          </View>
          <Button title={t('weight.save')} loading={busy} onPress={() => void save()} />
          <AppText variant="caption">{t('weight.hint')}</AppText>
        </View>
      )}
    </Card>
  );
}
