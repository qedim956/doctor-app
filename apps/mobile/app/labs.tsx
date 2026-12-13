import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { LAB_UNITS, createLabSchema, type LabType } from '@clinic/domain';
import type { LabResult } from '@clinic/api-client';
import { api } from '../src/lib/api';
import { usePatientId } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { LAB_TYPE_LIST, labLabel } from '../src/lib/labs';
import {
  AppText,
  Badge,
  Button,
  Card,
  Chip,
  ErrorBanner,
  NoticeBanner,
  Screen,
  TextField,
} from '../src/components/ui';
import { useTheme } from '../src/theme/useTheme';
import { useI18n } from '../src/i18n/I18nProvider';
import { txt } from '../src/i18n/translate';



type FormValues = { type: LabType; value: string; unit: string; takenAt: string; referenceLow: string; referenceHigh: string };

function today() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function LabsScreen() {
  const { t } = useI18n();
  const patientId = usePatientId();
  const { colors } = useTheme();
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [nextCursor, setNextCursor] = useState<string | null>(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await api.labs.list(patientId);
      setResults(page.items);
      setNextCursor(page.nextCursor);
      setLoadError(null);
    } catch (e) {
      setLoadError(errorMessage(e));
    }
  }, [patientId]);

  useEffect(() => {
    load();
  }, [load]);

  const loadMore = async () => {
    if (!nextCursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const page = await api.labs.list(patientId, undefined, { cursor: nextCursor });
      setResults((prev) => [...(prev ?? []), ...page.items]);
      setNextCursor(page.nextCursor);
    } catch (e) {
      setLoadError(errorMessage(e));
    } finally {
      setLoadingMore(false);
    }
  };

  const { control, handleSubmit, setValue, watch, reset } = useForm<FormValues>({
    defaultValues: {
      type: 'creatinine',
      value: '',
      unit: LAB_UNITS.creatinine.canonical,
      takenAt: today(),
      referenceLow: '',
      referenceHigh: '',
    },
  });

  const type = watch('type');
  const unit = watch('unit');
  const unitOptions = Object.keys(LAB_UNITS[type].factors);

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);
    setNotice(null);

    // forma modeli (mətn) → API modeli (rəqəm): vergülü nöqtəyə çevir
    const parsed = createLabSchema.safeParse({
      type: values.type,
      value: Number(values.value.replace(',', '.')),
      unit: values.unit,
      takenAt: values.takenAt,
      // Optional: empty → not supplied (never 0)
      referenceLow: values.referenceLow.trim() === '' ? undefined : Number(values.referenceLow.replace(',', '.')),
      referenceHigh: values.referenceHigh.trim() === '' ? undefined : Number(values.referenceHigh.replace(',', '.')),
    });
    if (!parsed.success) {
      setSubmitError(parsed.error.issues.map((i) => txt(i.message)).join('\n'));
      return;
    }

    setSubmitting(true);
    try {
      const created = await api.labs.create(patientId, parsed.data);
      if (created.freshness === 'stale') {
        setNotice(t('labs.savedStale'));
      }
      reset({ type: values.type, value: '', unit: values.unit, takenAt: values.takenAt, referenceLow: '', referenceHigh: '' });
      await load();
    } catch (e) {
      setSubmitError(errorMessage(e));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <Screen>
      {loadError && <ErrorBanner message={loadError} />}

      {!results && !loadError && <ActivityIndicator color={colors.primary} />}

      {/* Forma */}
      <Card className="gap-4">
        <AppText variant="heading">{t('labs.newLab')}</AppText>

        <View className="gap-1.5">
          <AppText variant="label">{t('labs.type')}</AppText>
          <View className="flex-row flex-wrap gap-2">
            {LAB_TYPE_LIST.map((lt) => (
              <Chip
                key={lt}
                label={labLabel(lt)}
                selected={type === lt}
                onPress={() => {
                  setValue('type', lt);
                  setValue('unit', LAB_UNITS[lt].canonical);
                }}
              />
            ))}
          </View>
        </View>

        <Controller
          control={control}
          name="value"
          render={({ field: { value, onChange } }) => (
            <TextField
              label={t('labs.value')}
              value={value}
              onChangeText={onChange}
              keyboardType="decimal-pad"
              placeholder={t('labs.valuePlaceholder')}
            />
          )}
        />

        <View className="gap-1.5">
          <AppText variant="label">{t('labs.unit')}</AppText>
          <View className="flex-row flex-wrap gap-2">
            {unitOptions.map((u) => (
              <Chip key={u} label={u} selected={unit === u} onPress={() => setValue('unit', u)} />
            ))}
          </View>
        </View>

        <Controller
          control={control}
          name="takenAt"
          render={({ field: { value, onChange } }) => (
            <TextField
              label={t('labs.takenAt')}
              value={value}
              onChangeText={onChange}
              placeholder="2026-10-01"
              autoCapitalize="none"
            />
          )}
        />

        <View className="gap-1.5">
          <AppText variant="label">{t('labs.reference')}</AppText>
          <View className="flex-row gap-3">
            <View className="flex-1">
              <Controller
                control={control}
                name="referenceLow"
                render={({ field: { value, onChange } }) => (
                  <TextField label={t('labs.low')} value={value} onChangeText={onChange} keyboardType="decimal-pad" />
                )}
              />
            </View>
            <View className="flex-1">
              <Controller
                control={control}
                name="referenceHigh"
                render={({ field: { value, onChange } }) => (
                  <TextField label={t('labs.high')} value={value} onChangeText={onChange} keyboardType="decimal-pad" />
                )}
              />
            </View>
          </View>
        </View>

        {submitError && <ErrorBanner message={submitError} />}
        {notice && <NoticeBanner message={notice} />}

        <Button
          title={submitting ? t('labs.sending') : t('labs.add')}
          loading={submitting}
          onPress={() => void onSubmit()}
        />
      </Card>

      {/* Siyahı */}
      <AppText variant="heading" className="mt-2">
        {t('labs.list')}
      </AppText>
      {results && results.length === 0 && (
        <AppText variant="caption">{t('labs.none')}</AppText>
      )}
      {results?.map((r) => (
        <Card key={r.id} className="flex-row items-center justify-between">
          <View className="gap-0.5">
            <AppText className="font-semibold">{labLabel(r.type)}</AppText>
            <AppText variant="caption">{r.takenAt.slice(0, 10)}</AppText>
            {(r.referenceLow !== null || r.referenceHigh !== null) && (
              <AppText variant="caption">
                {t('labs.normRange', { low: r.referenceLow ?? '…', high: r.referenceHigh ?? '…', unit: r.unit })}
              </AppText>
            )}
            {r.verificationStatus === 'verified' && <AppText variant="caption">{t('labs.verified')}</AppText>}
            {r.freshness === 'stale' && <Badge label={t('common.stale')} />}
          </View>
          <View className="items-end">
            <AppText className="font-semibold">
              {r.value} {r.unit}
            </AppText>
            {r.unit !== r.canonicalUnit && (
              <AppText variant="caption">
                {Number(r.canonicalValue.toFixed(1))} {r.canonicalUnit}
              </AppText>
            )}
          </View>
        </Card>
      ))}
      {nextCursor && <Button title={t('labs.more')} variant="secondary" loading={loadingMore} onPress={() => void loadMore()} />}
    </Screen>
  );
}
