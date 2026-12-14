import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { createStoneUrinePanelSchema, STONE_FINDINGS, type StoneFinding, STONE_URINE_PARAMETERS, type StoneUrineParameter } from '@clinic/domain';
import type { StonesState } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { parseNumber } from '../lib/questionnaire';
import { AppText, Button, Card, Chip, ErrorBanner, TextField } from './ui';
import { type MessageKey, tr, txt } from '../i18n/translate';

const FINDING_LABEL = {
  hypercalciuria: 'stones.hypercalciuria',
  hyperoxaluria: 'stones.hyperoxaluria',
  hyperuricosuria: 'stones.hyperuricosuria',
  hypocitraturia: 'stones.hypocitraturia',
  hypomagnesiuria: 'stones.hypomagnesiuria',
  high_urine_sodium: 'stones.high_urine_sodium',
  enteric_hyperoxaluria: 'stones.enteric_hyperoxaluria',
  primary_hyperoxaluria: 'stones.primary_hyperoxaluria',
  hyperparathyroidism: 'stones.hyperparathyroidism',
  renal_tubular_acidosis: 'stones.renal_tubular_acidosis',
  urinary_infection: 'stones.urinary_infection',
} as const satisfies Record<StoneFinding, MessageKey>;

const PARAM_LABEL = {
  volumeMl: 'stones.volumeMl',
  calciumMmol: 'stones.calciumMmol',
  oxalateMmol: 'stones.oxalateMmol',
  uricAcidMmol: 'stones.uricAcidMmol',
  citrateMmol: 'stones.citrateMmol',
  magnesiumMmol: 'stones.magnesiumMmol',
  sodiumMmol: 'stones.sodiumMmol',
  phosphateMmol: 'stones.phosphateMmol',
  cystineMmol: 'stones.cystineMmol',
  ph: 'stones.ph',
} as const satisfies Record<StoneUrineParameter, MessageKey>;

const emptyForm = () => ({ collectedOn: '', ...Object.fromEntries(STONE_URINE_PARAMETERS.map((p) => [p, ''])) }) as Record<'collectedOn' | StoneUrineParameter, string>;

/**
 * Doctor view (CLAUDE.md §6 kidney stone profile): 24-h urine panel entry, the app's suggestions
 * (EAU limits from the approved reference) and the findings the doctor confirms. Only confirmed
 * findings turn on stone nutrition rules; `onChanged` reloads the targets.
 */
export function DoctorStonesCard({ patientId, onChanged }: { patientId: string; onChanged?: () => Promise<void> }) {
  const [data, setData] = useState<StonesState | null>(null);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setData(await api.stones.state(patientId));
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

  const run = async (action: () => Promise<StonesState>, reset = false) => {
    setBusy(true);
    setError(null);
    try {
      setData(await action());
      if (reset) setForm(emptyForm());
      await onChanged?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const savePanel = () => {
    const values = Object.fromEntries(STONE_URINE_PARAMETERS.map((p) => [p, form[p].trim() === '' ? null : (parseNumber(form[p]) ?? Number.NaN)]));
    const parsed = createStoneUrinePanelSchema.safeParse({ collectedOn: form.collectedOn.trim(), ...values });
    if (!parsed.success) return setError(txt(parsed.error.issues[0]?.message ?? '') || tr('stones.checkData'));
    void run(() => api.stones.addPanel(patientId, parsed.data), true);
  };

  const setFinding = (finding: StoneFinding, present: boolean) => void run(() => api.stones.setFinding(patientId, { finding, present }));
  const confirmed = new Set(data?.confirmed ?? []);

  return (
    <Card className="gap-3">
      <AppText variant="heading">{tr('stones.title')}</AppText>
      <AppText variant="caption">{tr('stones.hint')}</AppText>
      {error && <ErrorBanner message={error} />}

      {data && !data.latest && <AppText variant="caption">{tr('stones.noPanel')}</AppText>}
      {data?.latest && (
        <View className="gap-0.5">
          <AppText variant="label">{tr('stones.latest', { date: data.latest.collectedOn })}</AppText>
          {STONE_URINE_PARAMETERS.filter((p) => data.latest?.[p] !== null).map((p) => (
            <AppText key={p} variant="caption">
              {tr(PARAM_LABEL[p])}: {data.latest?.[p]}
            </AppText>
          ))}
        </View>
      )}

      {data?.suggestions.map((s) => (
        <View key={s.finding} className="flex-row items-center justify-between gap-2">
          <AppText className="flex-1">{tr('stones.suggested', { finding: tr(FINDING_LABEL[s.finding]), value: s.value, limit: s.limit })}</AppText>
          <Button title={tr('stones.confirm')} disabled={busy} onPress={() => setFinding(s.finding, true)} />
        </View>
      ))}

      <AppText variant="label">{tr('stones.findings')}</AppText>
      {confirmed.size === 0 && <AppText variant="caption">{tr('stones.noFindings')}</AppText>}
      <View className="flex-row flex-wrap gap-2">
        {STONE_FINDINGS.map((f) => (
          <Chip key={f} label={tr(FINDING_LABEL[f])} selected={confirmed.has(f)} onPress={() => !busy && setFinding(f, !confirmed.has(f))} />
        ))}
      </View>

      <TextField label={tr('stones.collectedOn')} value={form.collectedOn} onChangeText={(collectedOn) => setForm({ ...form, collectedOn })} />
      <View className="flex-row flex-wrap gap-2">
        {STONE_URINE_PARAMETERS.map((p) => (
          <View key={p} style={{ width: '48%' }}>
            <TextField label={tr(PARAM_LABEL[p])} value={form[p]} onChangeText={(v) => setForm({ ...form, [p]: v })} keyboardType="decimal-pad" />
          </View>
        ))}
      </View>
      <Button title={tr('stones.savePanel')} loading={busy} onPress={savePanel} />
    </Card>
  );
}
