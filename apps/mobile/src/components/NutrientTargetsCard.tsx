import { useState } from 'react';
import { View } from 'react-native';
import { nutrientPrescriptionSchema, type NutrientTarget } from '@clinic/domain';
import type { NutrientTargets } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { parseNumber } from '../lib/questionnaire';
import { Disclaimer, RuleInfo } from './RuleInfo';
import { AppText, Button, Card, Chip, ErrorBanner, TextField } from './ui';
import { type MessageKey, tr, txt } from '../i18n/translate';

const LABEL = {
  sodium: 'nutrient.sodium',
  protein: 'nutrient.protein',
  animal_protein: 'targets.animalProtein',
  energy: 'nutrient.energy',
  calcium: 'nutrient.calcium',
  potassium: 'nutrient.potassium',
  phosphorus: 'nutrient.phosphorus',
  carbohydrate: 'nutrient.carbohydrate',
  fiber: 'nutrient.fiber',
} as const satisfies Record<NutrientTarget['nutrient'], MessageKey>;
const label = (n: NutrientTarget['nutrient']) => tr(LABEL[n]);
const unitText = (u: NutrientTarget['unit']) => tr(`units.${u}`);

function value(t: NutrientTarget): string {
  const u = unitText(t.unit);
  // K/P without the clinician's limit: tracked, never shown as a limit.
  if (t.status === 'monitoring') return tr('targets.monitoring');
  if (t.min !== null && t.max !== null) return t.min === t.max ? `${t.min} ${u}` : `${t.min}–${t.max} ${u}`;
  if (t.max !== null) return tr('targets.atMost', { value: `${t.max} ${u}` });
  if (t.min !== null) return tr('targets.atLeast', { value: `${t.min} ${u}` });
  if (t.status === 'requires_clinician_review') return tr('targets.doctorWillSet');
  if (t.status === 'incomplete_data') return tr('targets.missingData');
  return '—';
}

const STATUS_TEXT: Record<string, MessageKey> = {
  incomplete_data: 'targets.incomplete',
  out_of_scope: 'targets.outOfScope',
  requires_clinician_review: 'targets.review',
  blocked: 'targets.blocked',
};

/**
 * Daily nutrient targets. Patient view: what to aim for and why. Doctor view (`patientId`
 * for actions): also sources and the potassium/phosphorus prescription.
 */
export function NutrientTargetsCard({
  data,
  doctor,
  onChanged,
}: {
  data: NutrientTargets;
  doctor?: { patientId: string };
  onChanged?: () => Promise<void>;
}) {
  const [nutrient, setNutrient] = useState<'potassium' | 'phosphorus'>('potassium');
  const [mg, setMg] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (data.status !== 'ready') {
    return (
      <Card>
        <AppText variant="label">{tr('targets.title')}</AppText>
        <AppText>{tr(STATUS_TEXT[data.status] ?? 'targets.blocked')}</AppText>
        <Disclaimer />
      </Card>
    );
  }

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      setMg('');
      await onChanged?.();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const prescribe = () => {
    const parsed = nutrientPrescriptionSchema.safeParse({ nutrient, maxMg: parseNumber(mg) ?? Number.NaN });
    if (!parsed.success) return setError(txt(parsed.error.issues[0]?.message ?? '') || tr('targets.checkAmount'));
    if (doctor) void run(() => api.nutrition.prescribeNutrient(doctor.patientId, parsed.data));
  };

  return (
    <Card className="gap-3">
      <AppText variant="label">{tr(doctor ? 'targets.title' : 'targets.titleYours')}</AppText>
      {data.targets.map((t) => (
        <View key={t.nutrient} className="gap-0.5">
          <View className="flex-row items-start justify-between gap-2">
            <AppText className="flex-1">
              {label(t.nutrient)}
              {t.status === 'info' ? tr('targets.infoOnly') : ''}
            </AppText>
            <AppText className="font-semibold">{value(t)}</AppText>
            <RuleInfo sources={t.sources} />
          </View>
          {t.basis && <AppText variant="caption">{txt(t.basis)}</AppText>}
          {t.reason && <AppText variant="caption">{txt(t.reason)}</AppText>}
          {doctor &&
            t.alternatives.map((a) => (
              <AppText key={a.kind} variant="caption">
                {tr(a.kind === 'alternative' ? 'targets.alternative' : a.kind === 'reference' ? 'plan.reference' : 'targets.prescriptionOnly')}: {a.min}–{a.max} {unitText(t.unit)} ({txt(a.basis)}, {a.source.guideline})
              </AppText>
            ))}
        </View>
      ))}
      {data.stoneGuidance.length > 0 && (
        <View className="gap-1">
          <AppText variant="label">{tr('targets.stones')}</AppText>
          {data.stoneGuidance.map((g) => (
            <View key={g.ruleId} className="flex-row items-start gap-2">
              <AppText variant="caption" className="flex-1">
                {g.audience === 'doctor' ? `${tr('targets.stonesDoctor')}: ` : '• '}
                {g.text}
              </AppText>
              <RuleInfo sources={[g.source]} />
            </View>
          ))}
        </View>
      )}
      {data.guidance.length > 0 && (
        <View className="gap-1">
          <AppText variant="label">{tr('plan.guidance')}</AppText>
          {data.guidance.map((g) => (
            <View key={g.ruleId} className="flex-row items-start gap-2">
              <AppText variant="caption" className="flex-1">
                {g.audience === 'doctor' ? `${tr('targets.stonesDoctor')}: ` : '• '}
                {g.text}
              </AppText>
              <RuleInfo sources={[g.source]} />
            </View>
          ))}
        </View>
      )}
      {data.weight && (
        <View className="flex-row items-start gap-2">
          <AppText variant="caption" className="flex-1">
            {tr('targets.weightBasis', { kg: data.weight.kg, label: data.weight.label })}
          </AppText>
          <RuleInfo sources={[data.weight.source]} />
        </View>
      )}
      <AppText variant="caption">
        {tr('targets.ruleset', { version: data.ruleset.version })}
        {data.ruleset.approvedBy ? tr('targets.approvedBy', { name: data.ruleset.approvedBy }) : ''}
      </AppText>
      <Disclaimer />

      {doctor && (
        <View className="gap-2">
          <AppText variant="label">{tr('targets.kpLimit')}</AppText>
          <View className="flex-row gap-2">
            <Chip label={tr('nutrient.potassium')} selected={nutrient === 'potassium'} onPress={() => setNutrient('potassium')} />
            <Chip label={tr('nutrient.phosphorus')} selected={nutrient === 'phosphorus'} onPress={() => setNutrient('phosphorus')} />
          </View>
          <TextField label={tr('targets.maxMgDay')} value={mg} onChangeText={setMg} keyboardType="number-pad" />
          {error && <ErrorBanner message={error} />}
          <Button title={tr('targets.prescribe')} loading={busy} onPress={prescribe} />
          {data.targets
            .filter((t) => t.status === 'prescribed' && (t.nutrient === 'potassium' || t.nutrient === 'phosphorus'))
            .map((t) => (
              <Button
                key={t.nutrient}
                title={tr('targets.clear', { nutrient: label(t.nutrient) })}
                variant="secondary"
                disabled={busy}
                onPress={() => {
                  if (t.nutrient === 'potassium' || t.nutrient === 'phosphorus') {
                    const n = t.nutrient;
                    void run(() => api.nutrition.clearNutrient(doctor.patientId, n));
                  }
                }}
              />
            ))}
        </View>
      )}
    </Card>
  );
}
