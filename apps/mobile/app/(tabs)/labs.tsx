import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { LAB_UNITS, createLabSchema, type LabType } from '@clinic/domain';
import type { LabResult, LabsSummary } from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { usePatientId } from '../../src/lib/auth/AuthProvider';
import { LAB_LABELS } from '../../src/lib/labs';
import { EgfrCard } from '../../src/components/EgfrCard';
import {
  AppText,
  Button,
  Card,
  Chip,
  ErrorBanner,
  Screen,
  TextField,
} from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';

const LAB_TYPE_LIST = Object.keys(LAB_LABELS) as LabType[];

type FormValues = { type: LabType; value: string; unit: string; takenAt: string };

function today() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function LabsScreen() {
  const patientId = usePatientId();
  const { colors } = useTheme();
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [summary, setSummary] = useState<LabsSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([
        api.labs.list(patientId),
        api.labs.summary(patientId),
      ]);
      setResults(list);
      setSummary(sum);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, [patientId]);

  useEffect(() => {
    load();
  }, [load]);

  const { control, handleSubmit, setValue, watch, reset } = useForm<FormValues>({
    defaultValues: {
      type: 'creatinine',
      value: '',
      unit: LAB_UNITS.creatinine.canonical,
      takenAt: today(),
    },
  });

  const type = watch('type');
  const unit = watch('unit');
  const unitOptions = Object.keys(LAB_UNITS[type].factors);

  const onSubmit = handleSubmit(async (values) => {
    setSubmitError(null);

    // forma modeli (mətn) → API modeli (rəqəm): vergülü nöqtəyə çevir
    const parsed = createLabSchema.safeParse({
      type: values.type,
      value: Number(values.value.replace(',', '.')),
      unit: values.unit,
      takenAt: values.takenAt,
    });
    if (!parsed.success) {
      setSubmitError(parsed.error.issues.map((i) => i.message).join('\n'));
      return;
    }

    setSubmitting(true);
    try {
      await api.labs.create(patientId, parsed.data);
      reset({ type: values.type, value: '', unit: values.unit, takenAt: values.takenAt });
      await load(); // siyahı və eGFR kartı yenilənir
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <Screen>
      {loadError && <ErrorBanner message={loadError} />}

      {summary ? (
        <EgfrCard egfr={summary.egfr} />
      ) : (
        !loadError && <ActivityIndicator color={colors.primary} />
      )}

      {/* Forma */}
      <Card className="gap-4">
        <AppText variant="heading">Yeni analiz</AppText>

        <View className="gap-1.5">
          <AppText variant="label">Növ</AppText>
          <View className="flex-row flex-wrap gap-2">
            {LAB_TYPE_LIST.map((t) => (
              <Chip
                key={t}
                label={LAB_LABELS[t]}
                selected={type === t}
                onPress={() => {
                  setValue('type', t);
                  setValue('unit', LAB_UNITS[t].canonical);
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
              label="Dəyər"
              value={value}
              onChangeText={onChange}
              keyboardType="decimal-pad"
              placeholder="məs. 1,8"
            />
          )}
        />

        <View className="gap-1.5">
          <AppText variant="label">Vahid</AppText>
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
              label="Analiz tarixi"
              value={value}
              onChangeText={onChange}
              placeholder="2026-10-01"
              autoCapitalize="none"
            />
          )}
        />

        {submitError && <ErrorBanner message={submitError} />}

        <Button
          title={submitting ? 'Göndərilir...' : 'Əlavə et'}
          loading={submitting}
          onPress={() => void onSubmit()}
        />
      </Card>

      {/* Siyahı */}
      <AppText variant="heading" className="mt-2">
        Analizlər
      </AppText>
      {results && results.length === 0 && (
        <AppText variant="caption">Hələ analiz yoxdur</AppText>
      )}
      {results?.map((r) => (
        <Card key={r.id} className="flex-row items-center justify-between">
          <View className="gap-0.5">
            <AppText className="font-semibold">{LAB_LABELS[r.type]}</AppText>
            <AppText variant="caption">{r.takenAt.slice(0, 10)}</AppText>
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
    </Screen>
  );
}
