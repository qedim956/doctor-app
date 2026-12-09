import { useState } from 'react';
import { View } from 'react-native';
import { fluidPrescriptionSchema } from '@clinic/domain';
import type { FluidTarget } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { parseNumber } from '../lib/questionnaire';
import { AppText, Button, Card, Chip, ErrorBanner, NoticeBanner, TextField } from './ui';
import { tr, txt } from '../i18n/translate';

/**
 * Doctor's fluid controls (owner rules 2026-12-02): see the per-disease recommendations
 * and any min/max conflict, and set or withdraw the individual daily prescription, which
 * overrides every calculated value.
 */
export function DoctorFluidPanel({
  patientId,
  target,
  onChanged,
}: {
  patientId: string;
  target: FluidTarget;
  onChanged: () => Promise<void>;
}) {
  const [kind, setKind] = useState<'minimum' | 'maximum'>('maximum');
  const [ml, setMl] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const r = target.resolution;
  const prescription = r.status === 'prescribed' ? r.prescription : null;
  const conflict = r.status === 'requires_clinician_review' || (r.status === 'prescribed' && r.conflict);
  const recs = 'recommendations' in r ? r.recommendations : [];

  const save = async () => {
    const parsed = fluidPrescriptionSchema.safeParse({ kind, ml: parseNumber(ml) ?? Number.NaN });
    if (!parsed.success) {
      setError(txt(parsed.error.issues[0]?.message ?? '') || tr('doctor.checkAmount'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await api.nutrition.prescribe(patientId, parsed.data);
      setMl('');
      await onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const clear = async () => {
    setBusy(true);
    try {
      await api.nutrition.clearPrescription(patientId);
      await onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="gap-3">
      <AppText variant="label">{tr('doctor.fluidTitle')}</AppText>
      {conflict && (
        <NoticeBanner message={tr('doctor.fluidConflict')} />
      )}
      {recs.length > 0 && (
        <View className="gap-1">
          <AppText variant="caption">{tr('doctor.guidelineRecs')}</AppText>
          {recs.map((x) => (
            <AppText key={x.ruleId} variant="caption">
              • {tr(x.kind === 'minimum' ? 'doctor.atLeast' : 'doctor.atMost')} {x.ml}
              {x.upperMl ? `–${x.upperMl}` : ''} {tr('units.ml')} {tr(x.parameter === 'urine_volume' ? 'doctor.urine' : 'doctor.fluid')} · {x.source.guideline} {x.source.version}
            </AppText>
          ))}
        </View>
      )}
      {target.inputs.residualUrine && (
        <AppText variant="caption">
          {tr('doctor.residualUrine', {
            ml: target.inputs.residualUrine.volumeMl,
            date: target.inputs.residualUrine.measuredOn,
            stale: target.inputs.residualUrine.fresh ? '' : tr('doctor.stale'),
          })}
        </AppText>
      )}
      {prescription ? (
        <>
          <AppText className="font-semibold">
            {tr('doctor.currentPrescription', { kind: tr(prescription.kind === 'minimum' ? 'doctor.atLeast' : 'doctor.atMost'), ml: prescription.ml })}
          </AppText>
          <Button title={tr('doctor.clearPrescription')} variant="secondary" loading={busy} onPress={() => void clear()} />
        </>
      ) : (
        <AppText variant="caption">{tr('doctor.noPrescription')}</AppText>
      )}
      <View className="flex-row gap-2">
        <Chip label={tr('doctor.maxLimit')} selected={kind === 'maximum'} onPress={() => setKind('maximum')} />
        <Chip label={tr('doctor.minLabel')} selected={kind === 'minimum'} onPress={() => setKind('minimum')} />
      </View>
      <TextField label={tr('doctor.dailyMl')} value={ml} onChangeText={setMl} keyboardType="number-pad" placeholder={tr('doctor.mlPlaceholder')} />
      {error && <ErrorBanner message={error} />}
      <Button title={tr(prescription ? 'doctor.changePrescription' : 'doctor.prescribe')} loading={busy} onPress={() => void save()} />
      <AppText variant="caption">
        {tr('doctor.fluidCaution')}
      </AppText>
    </Card>
  );
}
