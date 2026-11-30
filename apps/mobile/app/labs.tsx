import { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { Controller, useForm } from 'react-hook-form';
import { LAB_UNITS, createLabSchema, type LabType } from '@clinic/domain';
import type { LabResult, LabsSummary } from '@clinic/api-client';
import { api } from '../src/lib/api';
import { EgfrCard } from '../src/components/EgfrCard';

// MÜVƏQQƏTİ: auth gələnə qədər
const PATIENT_ID = process.env.EXPO_PUBLIC_DEV_PATIENT_ID!;

const LAB_LABELS: Record<LabType, string> = {
  creatinine: 'Kreatinin',
  potassium: 'Kalium',
  phosphorus: 'Fosfor',
  albumin: 'Albumin',
};

const LAB_TYPE_LIST = Object.keys(LAB_LABELS) as LabType[];

type FormValues = { type: LabType; value: string; unit: string; takenAt: string };

function today() {
  const d = new Date();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export default function LabsScreen() {
  const [results, setResults] = useState<LabResult[] | null>(null);
  const [summary, setSummary] = useState<LabsSummary | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const load = useCallback(async () => {
    try {
      const [list, sum] = await Promise.all([
        api.labs.list(PATIENT_ID),
        api.labs.summary(PATIENT_ID),
      ]);
      setResults(list);
      setSummary(sum);
      setLoadError(null);
    } catch (e) {
      setLoadError(e instanceof Error ? e.message : String(e));
    }
  }, []);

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
      await api.labs.create(PATIENT_ID, parsed.data);
      reset({ type: values.type, value: '', unit: values.unit, takenAt: values.takenAt });
      await load(); // siyahı və eGFR kartı yenilənir
    } catch (e) {
      setSubmitError(e instanceof Error ? e.message : String(e));
    } finally {
      setSubmitting(false);
    }
  });

  return (
    <ScrollView contentContainerStyle={styles.container} keyboardShouldPersistTaps="handled">
      {loadError && <Text style={styles.error}>{loadError}</Text>}

      {summary ? <EgfrCard egfr={summary.egfr} /> : !loadError && <ActivityIndicator />}

      {/* Forma */}
      <View style={styles.form}>
        <Text style={styles.sectionTitle}>Yeni analiz</Text>

        <Text style={styles.label}>Növ</Text>
        <View style={styles.chips}>
          {LAB_TYPE_LIST.map((t) => (
            <Pressable
              key={t}
              style={[styles.chip, type === t && styles.chipActive]}
              onPress={() => {
                setValue('type', t);
                setValue('unit', LAB_UNITS[t].canonical);
              }}
            >
              <Text style={[styles.chipText, type === t && styles.chipTextActive]}>
                {LAB_LABELS[t]}
              </Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Dəyər</Text>
        <Controller
          control={control}
          name="value"
          render={({ field: { value, onChange } }) => (
            <TextInput
              style={styles.input}
              value={value}
              onChangeText={onChange}
              keyboardType="decimal-pad"
              placeholder="məs. 1,8"
            />
          )}
        />

        <Text style={styles.label}>Vahid</Text>
        <View style={styles.chips}>
          {unitOptions.map((u) => (
            <Pressable
              key={u}
              style={[styles.chip, unit === u && styles.chipActive]}
              onPress={() => setValue('unit', u)}
            >
              <Text style={[styles.chipText, unit === u && styles.chipTextActive]}>{u}</Text>
            </Pressable>
          ))}
        </View>

        <Text style={styles.label}>Analiz tarixi</Text>
        <Controller
          control={control}
          name="takenAt"
          render={({ field: { value, onChange } }) => (
            <TextInput
              style={styles.input}
              value={value}
              onChangeText={onChange}
              placeholder="2026-10-01"
              autoCapitalize="none"
            />
          )}
        />

        {submitError && <Text style={styles.error}>{submitError}</Text>}

        <Pressable
          style={[styles.button, submitting && styles.buttonDisabled]}
          onPress={() => void onSubmit()}
          disabled={submitting}
        >
          <Text style={styles.buttonText}>{submitting ? 'Göndərilir...' : 'Əlavə et'}</Text>
        </Pressable>
      </View>

      {/* Siyahı */}
      <Text style={styles.sectionTitle}>Analizlər</Text>
      {results && results.length === 0 && <Text style={styles.muted}>Hələ analiz yoxdur</Text>}
      {results?.map((r) => (
        <View key={r.id} style={styles.row}>
          <Text style={styles.rowTitle}>{LAB_LABELS[r.type]}</Text>
          <Text style={styles.rowValue}>
            {r.value} {r.unit}
            {r.unit !== r.canonicalUnit
              ? `  (${Number(r.canonicalValue.toFixed(1))} ${r.canonicalUnit})`
              : ''}
          </Text>
          <Text style={styles.muted}>{r.takenAt.slice(0, 10)}</Text>
        </View>
      ))}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { padding: 16, gap: 12, paddingBottom: 48 },
  form: { gap: 8 },
  sectionTitle: { fontSize: 18, fontWeight: '700', marginTop: 8 },
  label: { fontSize: 13, color: '#4A5A54', fontWeight: '600' },
  input: {
    borderWidth: 1,
    borderColor: '#C9D3CE',
    borderRadius: 10,
    padding: 12,
    fontSize: 16,
    backgroundColor: '#fff',
  },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: '#F1F4F2',
  },
  chipActive: { backgroundColor: '#0F5C55' },
  chipText: { color: '#1F2D28' },
  chipTextActive: { color: '#fff', fontWeight: '600' },
  button: {
    marginTop: 8,
    padding: 14,
    borderRadius: 10,
    backgroundColor: '#0F5C55',
    alignItems: 'center',
  },
  buttonDisabled: { opacity: 0.6 },
  buttonText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  error: { color: '#B42318' },
  muted: { color: '#4A5A54' },
  row: { padding: 14, borderRadius: 12, backgroundColor: '#F1F4F2', gap: 2 },
  rowTitle: { fontSize: 16, fontWeight: '600' },
  rowValue: { fontSize: 15 },
});