import { useState } from 'react';
import { View } from 'react-native';
import { individualTargetSchema, transplantPhaseSchema } from '@clinic/domain';
import type { NutrientTargets } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { parseNumber } from '../lib/questionnaire';
import { AppText, Button, Card, Chip, ErrorBanner, TextField } from './ui';
import { tr } from '../i18n/translate';

const PHASES = ['early', 'stable', 'dysfunction', 'unknown'] as const;
type Phase = (typeof PHASES)[number];
const NUTRIENTS = ['protein', 'energy'] as const;

/**
 * Doctor view: the kidney transplant phase (set only by the doctor, owner decision 2026-12-14)
 * and the doctor's individual protein / energy target per kg, which comes before every rule.
 */
export function DoctorPlanCard({ patientId, data, onChanged }: { patientId: string; data: NutrientTargets; onChanged: () => Promise<void> }) {
  const [phase, setPhase] = useState<Phase | null>(data.transplant?.phase ?? null);
  const [note, setNote] = useState('');
  const [nutrient, setNutrient] = useState<(typeof NUTRIENTS)[number]>('protein');
  const [range, setRange] = useState({ min: '', max: '' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [keto, setKeto] = useState(false);

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
      setError(null);
      await onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const savePhase = () => {
    const parsed = transplantPhaseSchema.safeParse({ phase, note: note.trim() || undefined });
    if (!parsed.success) return setError(tr('plan.txNote'));
    void run(async () => {
      await api.nutrition.setTransplantPhase(patientId, parsed.data);
      setNote('');
    });
  };

  const saveTarget = () => {
    const parsed = individualTargetSchema.safeParse({ nutrient, minPerKg: parseNumber(range.min) ?? Number.NaN, maxPerKg: parseNumber(range.max) ?? Number.NaN });
    if (!parsed.success) return setError(tr('plan.check'));
    void run(async () => {
      await api.nutrition.setIndividualTarget(patientId, parsed.data);
      setRange({ min: '', max: '' });
    });
  };

  const tx = data.transplant;
  const current = data.individualTargets[nutrient];
  // Prescription-only protein ranges of the approved reference (owner 2026-12-20): prescribed as they are.
  const rxOptions = data.targets.find((t) => t.nutrient === 'protein')?.alternatives.filter((a) => a.kind === 'prescription_only' && a.ruleId && a.perKg) ?? [];
  const rxCurrent = data.individualTargets.protein?.ruleId ? data.individualTargets.protein : null;
  const prescribe = (o: (typeof rxOptions)[number]) =>
    void run(() =>
      api.nutrition.setIndividualTarget(patientId, {
        nutrient: 'protein',
        minPerKg: o.perKg!.min,
        maxPerKg: o.perKg!.max,
        ruleId: o.ruleId!,
        ...(o.requiresKetoAnalogues ? { ketoAnalogues: keto } : {}),
      }),
    );
  return (
    <Card className="gap-3">
      {error && <ErrorBanner message={error} />}
      {tx && (
        <View className="gap-2">
          <AppText variant="label">{tr('plan.txTitle')}</AppText>
          <AppText variant="caption">{tr('plan.txHint')}</AppText>
          <AppText>{tx.phase ? tr('plan.txCurrent', { phase: tr(`plan.${tx.phase}`) }) : tr('plan.txNone')}</AppText>
          {tx.note && <AppText variant="caption">{tx.note}</AppText>}
          {tx.reconfirmDue && <AppText className="text-danger">{tr('plan.txReconfirm')}</AppText>}
          <View className="flex-row flex-wrap gap-2">
            {PHASES.map((p) => (
              <Chip key={p} label={tr(`plan.${p}`)} selected={phase === p} onPress={() => setPhase(p)} />
            ))}
          </View>
          <TextField label={tr('plan.txNote')} value={note} onChangeText={setNote} multiline />
          <Button title={tr('plan.txSave')} loading={busy} disabled={!phase} onPress={savePhase} />
        </View>
      )}
      {(rxOptions.length > 0 || rxCurrent) && (
        <View className="gap-2">
          <AppText variant="label">{tr('plan.rxTitle')}</AppText>
          <AppText variant="caption">{tr('plan.rxHint')}</AppText>
          {rxCurrent && <AppText>{tr('plan.rxCurrent', { min: rxCurrent.min, max: rxCurrent.max })}</AppText>}
          {rxOptions.some((o) => o.requiresKetoAnalogues) && <Chip label={tr('plan.rxKeto')} selected={keto} onPress={() => setKeto(!keto)} />}
          {rxOptions.map((o) => (
            <Button
              key={o.ruleId}
              variant="secondary"
              title={tr('plan.rxPick', { min: o.perKg!.min, max: o.perKg!.max })}
              disabled={busy || (o.requiresKetoAnalogues === true && !keto)}
              onPress={() => prescribe(o)}
            />
          ))}
        </View>
      )}
      <View className="gap-2">
        <AppText variant="label">{tr('plan.individualTitle')}</AppText>
        <AppText variant="caption">{tr('plan.individualHint')}</AppText>
        <View className="flex-row gap-2">
          {NUTRIENTS.map((n) => (
            <Chip key={n} label={tr(`plan.${n}`)} selected={nutrient === n} onPress={() => setNutrient(n)} />
          ))}
        </View>
        {current && <AppText>{tr('plan.current', { min: current.min, max: current.max })}</AppText>}
        <View className="flex-row gap-2">
          <View className="flex-1">
            <TextField label={tr('plan.minPerKg')} value={range.min} onChangeText={(min) => setRange({ ...range, min })} keyboardType="decimal-pad" />
          </View>
          <View className="flex-1">
            <TextField label={tr('plan.maxPerKg')} value={range.max} onChangeText={(max) => setRange({ ...range, max })} keyboardType="decimal-pad" />
          </View>
        </View>
        <Button title={tr('plan.save')} loading={busy} onPress={saveTarget} />
        {current && <Button title={tr('plan.clear')} variant="secondary" disabled={busy} onPress={() => void run(() => api.nutrition.clearIndividualTarget(patientId, nutrient))} />}
      </View>
    </Card>
  );
}
