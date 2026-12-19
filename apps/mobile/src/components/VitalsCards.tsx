import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import {
  createBloodPressureSchema,
  createGlucoseSchema,
  createUrinePhSchema,
  GLUCOSE_CONTEXTS,
  GLUCOSE_UNITS,
  type GlucoseContext,
  type GlucoseUnit,
} from '@clinic/domain';
import type { BloodPressureView, GlucoseView, UrinePhView } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import {
  type MeasureKind,
  measureReminderSlots,
  REMINDER_SLOTS,
  slotLabel,
  type ReminderSlot,
  setMeasureReminderSlots,
} from '../lib/measure-reminders';
import { parseNumber } from '../lib/questionnaire';
import { AppText, Button, Card, Chip, ErrorBanner, TextField } from './ui';
import { tr, txt } from '../i18n/translate';

// Blood pressure and glucose self-monitoring (CLAUDE.md §6, §12). Values only: no judgement,
// no colours for "high" or "low" until an approved rule exists.

const SHOWN = 7;

const contextLabel = (c: GlucoseContext) => tr(`vitals.${c}`);

const pad = (n: number) => String(n).padStart(2, '0');
const when = (iso: string) => {
  const d = new Date(iso);
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

function useList<T>(load: () => Promise<T[]>) {
  const [items, setItems] = useState<T[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const reload = useCallback(async () => {
    try {
      setItems(await load());
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [load]);
  useFocusEffect(
    useCallback(() => {
      void reload();
    }, [reload]),
  );
  return { items, error, setError, reload };
}

/** Daily reminder times for one measurement kind (local notifications). */
function ReminderRow({ kind }: { kind: MeasureKind }) {
  const [slots, setSlots] = useState<ReminderSlot[]>([]);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    void measureReminderSlots(kind).then(setSlots);
  }, [kind]);
  const toggle = async (key: ReminderSlot) => {
    const next = slots.includes(key) ? slots.filter((k) => k !== key) : [...slots, key];
    setSlots(next);
    const r = await setMeasureReminderSlots(kind, next).catch(() => 'unavailable' as const);
    setNote(r === 'permission_denied' ? tr('diary.permissionDenied') : r === 'unavailable' ? tr('diary.unavailable') : null);
  };
  return (
    <View className="gap-1">
      <AppText variant="label">{tr('vitals.remindDaily')}</AppText>
      <View className="flex-row flex-wrap gap-2">
        {REMINDER_SLOTS.map((s) => (
          <Chip key={s.key} label={slotLabel(s)} selected={slots.includes(s.key)} onPress={() => void toggle(s.key)} />
        ))}
      </View>
      {note && <AppText variant="caption">{note}</AppText>}
    </View>
  );
}

/** Blood pressure: "120 / 80", optional pulse, measured now. */
export function BloodPressureCard({ patientId, editable }: { patientId: string; editable: boolean }) {
  const load = useCallback(async () => (await api.vitals.bloodPressure(patientId, { limit: SHOWN })).items, [patientId]);
  const { items, error, setError, reload } = useList<BloodPressureView>(load);
  const [form, setForm] = useState({ sys: '', dia: '', pulse: '' });
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const pulse = parseNumber(form.pulse);
    const parsed = createBloodPressureSchema.safeParse({
      systolic: parseNumber(form.sys) ?? Number.NaN,
      diastolic: parseNumber(form.dia) ?? Number.NaN,
      pulse: pulse === null ? undefined : pulse,
      measuredAt: new Date().toISOString(),
    });
    if (!parsed.success) return setError(txt(parsed.error.issues[0]?.message ?? '') || tr('vitals.checkData'));
    setBusy(true);
    try {
      await api.vitals.addBloodPressure(patientId, parsed.data);
      setForm({ sys: '', dia: '', pulse: '' });
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const latest = items?.[0];
  return (
    <Card className="gap-3">
      <AppText variant="heading">{tr('vitals.bp')}</AppText>
      {error && <ErrorBanner message={error} />}
      {items && !latest && <AppText variant="caption">{tr('vitals.noMeasurement')}</AppText>}
      {latest && (
        <View className="flex-row items-end gap-3">
          <AppText variant="value">
            {latest.systolic}/{latest.diastolic} <AppText variant="caption">mmHg</AppText>
          </AppText>
          <AppText variant="caption" className="pb-1">
            {when(latest.measuredAt)}
            {latest.pulse !== null ? tr('vitals.pulseValue', { pulse: latest.pulse }) : ''}
          </AppText>
        </View>
      )}
      {items && items.length > 1 && (
        <View className="gap-1">
          {items.slice(1, SHOWN).map((r) => (
            <View key={r.id} className="flex-row justify-between">
              <AppText variant="caption">{when(r.measuredAt)}</AppText>
              <AppText>
                {r.systolic}/{r.diastolic}
                {r.pulse !== null ? ` · ${r.pulse}` : ''}
              </AppText>
            </View>
          ))}
        </View>
      )}
      {editable && (
        <View className="gap-2">
          <View className="flex-row gap-2">
            <View className="flex-1">
              <TextField label={tr('vitals.systolic')} value={form.sys} onChangeText={(sys) => setForm({ ...form, sys })} keyboardType="number-pad" placeholder="120" />
            </View>
            <View className="flex-1">
              <TextField label={tr('vitals.diastolic')} value={form.dia} onChangeText={(dia) => setForm({ ...form, dia })} keyboardType="number-pad" placeholder="80" />
            </View>
            <View className="flex-1">
              <TextField label={tr('vitals.pulse')} value={form.pulse} onChangeText={(p) => setForm({ ...form, pulse: p })} keyboardType="number-pad" placeholder="—" />
            </View>
          </View>
          <Button title={tr('vitals.save')} loading={busy} onPress={() => void save()} />
          <AppText variant="caption">{tr('vitals.bpHint')}</AppText>
          <ReminderRow kind="bp" />
        </View>
      )}
    </Card>
  );
}

/** Blood glucose with its unit and context; shown in the unit it was entered in. */
export function GlucoseCard({ patientId, editable }: { patientId: string; editable: boolean }) {
  const load = useCallback(async () => (await api.vitals.glucose(patientId, { limit: SHOWN })).items, [patientId]);
  const { items, error, setError, reload } = useList<GlucoseView>(load);
  const [value, setValue] = useState('');
  const [unit, setUnit] = useState<GlucoseUnit | null>(null);
  const [context, setContext] = useState<GlucoseContext>('fasting');
  const [busy, setBusy] = useState(false);
  // Default unit: the one of the last entry, else mmol/L.
  const activeUnit: GlucoseUnit = unit ?? items?.[0]?.unit ?? 'mmol/L';

  const save = async () => {
    const parsed = createGlucoseSchema.safeParse({ value: parseNumber(value) ?? Number.NaN, unit: activeUnit, context, measuredAt: new Date().toISOString() });
    if (!parsed.success) return setError(txt(parsed.error.issues[0]?.message ?? '') || tr('vitals.checkData'));
    setBusy(true);
    try {
      await api.vitals.addGlucose(patientId, parsed.data);
      setValue('');
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const latest = items?.[0];
  return (
    <Card className="gap-3">
      <AppText variant="heading">{tr('vitals.glucose')}</AppText>
      {error && <ErrorBanner message={error} />}
      {items && !latest && <AppText variant="caption">{tr('vitals.noMeasurement')}</AppText>}
      {latest && (
        <View className="flex-row items-end gap-3">
          <AppText variant="value">
            {latest.value} <AppText variant="caption">{latest.unit}</AppText>
          </AppText>
          <AppText variant="caption" className="pb-1">
            {contextLabel(latest.context)} · {when(latest.measuredAt)}
          </AppText>
        </View>
      )}
      {items && items.length > 1 && (
        <View className="gap-1">
          {items.slice(1, SHOWN).map((r) => (
            <View key={r.id} className="flex-row justify-between gap-2">
              <AppText variant="caption">
                {when(r.measuredAt)} · {contextLabel(r.context)}
              </AppText>
              <AppText>
                {r.value} {r.unit}
              </AppText>
            </View>
          ))}
        </View>
      )}
      {editable && (
        <View className="gap-2">
          <View className="flex-row flex-wrap gap-2">
            {GLUCOSE_CONTEXTS.map((c) => (
              <Chip key={c} label={contextLabel(c)} selected={context === c} onPress={() => setContext(c)} />
            ))}
          </View>
          <View className="flex-row items-end gap-2">
            <View className="flex-1">
              <TextField label={tr('vitals.value')} value={value} onChangeText={setValue} keyboardType="decimal-pad" placeholder={activeUnit === 'mmol/L' ? '5,6' : '100'} />
            </View>
            {GLUCOSE_UNITS.map((u) => (
              <Chip key={u} label={u} selected={activeUnit === u} onPress={() => setUnit(u)} />
            ))}
          </View>
          <Button title={tr('vitals.save')} loading={busy} onPress={() => void save()} />
          <ReminderRow kind="glucose" />
        </View>
      )}
    </Card>
  );
}

/**
 * Home urine pH from a test strip (kidney stones, owner decision 2026-12-20). Values only:
 * no thresholds or colours until an approved rule exists; the doctor sees the list.
 */
export function UrinePhCard({ patientId, editable }: { patientId: string; editable: boolean }) {
  const load = useCallback(async () => (await api.vitals.urinePh(patientId, { limit: SHOWN })).items, [patientId]);
  const { items, error, setError, reload } = useList<UrinePhView>(load);
  const [value, setValue] = useState('');
  const [busy, setBusy] = useState(false);

  const save = async () => {
    const parsed = createUrinePhSchema.safeParse({ value: parseNumber(value) ?? Number.NaN, measuredAt: new Date().toISOString() });
    if (!parsed.success) return setError(txt(parsed.error.issues[0]?.message ?? '') || tr('vitals.checkData'));
    setBusy(true);
    try {
      await api.vitals.addUrinePh(patientId, parsed.data);
      setValue('');
      await reload();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const latest = items?.[0];
  return (
    <Card className="gap-3">
      <AppText variant="heading">{tr('vitals.urinePh')}</AppText>
      {editable && <AppText variant="caption">{tr('vitals.urinePhHint')}</AppText>}
      {error && <ErrorBanner message={error} />}
      {items && !latest && <AppText variant="caption">{tr('vitals.noMeasurement')}</AppText>}
      {latest && (
        <View className="flex-row items-end gap-3">
          <AppText variant="value">{latest.value.toFixed(1)}</AppText>
          <AppText variant="caption" className="pb-1">
            {when(latest.measuredAt)}
          </AppText>
        </View>
      )}
      {items && items.length > 1 && (
        <View className="gap-1">
          {items.slice(1, SHOWN).map((r) => (
            <View key={r.id} className="flex-row justify-between">
              <AppText variant="caption">{when(r.measuredAt)}</AppText>
              <AppText>{r.value.toFixed(1)}</AppText>
            </View>
          ))}
        </View>
      )}
      {editable && (
        <View className="gap-2">
          <TextField label={tr('vitals.urinePhField')} value={value} onChangeText={setValue} keyboardType="decimal-pad" placeholder="6.5" />
          <Button title={tr('vitals.save')} loading={busy} onPress={() => void save()} />
        </View>
      )}
    </Card>
  );
}
