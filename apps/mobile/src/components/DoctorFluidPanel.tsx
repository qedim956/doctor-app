import { useState } from 'react';
import { View } from 'react-native';
import { fluidPrescriptionSchema } from '@clinic/domain';
import type { FluidTarget } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { parseNumber } from '../lib/questionnaire';
import { AppText, Button, Card, Chip, ErrorBanner, NoticeBanner, TextField } from './ui';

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
      setError(parsed.error.issues[0]?.message ?? 'Miqdarı yoxlayın');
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
      <AppText variant="label">Maye: həkim təyinatı</AppText>
      {conflict && (
        <NoticeBanner message='Konflikt: bu pasiyentin xəstəliklərindən biri "ən azı", digəri "ən çox" maye tələb edir. Sistem rəqəm vermir, gündəlik miqdarı siz təyin etməlisiniz.' />
      )}
      {recs.length > 0 && (
        <View className="gap-1">
          <AppText variant="caption">Guideline tövsiyələri (xəstəlik üzrə):</AppText>
          {recs.map((x) => (
            <AppText key={x.ruleId} variant="caption">
              • {x.profile}: {x.kind === 'minimum' ? 'ən azı' : 'ən çox'} {x.ml}
              {x.upperMl ? `–${x.upperMl}` : ''} ml {x.parameter === 'urine_volume' ? 'sidik' : 'maye'}
              {x.basis ? ` (${x.basis})` : ''} · {x.source.guideline} {x.source.version}
            </AppText>
          ))}
        </View>
      )}
      {target.inputs.residualUrine && (
        <AppText variant="caption">
          Qalıq sidik: {target.inputs.residualUrine.volumeMl} ml / 24 saat ({target.inputs.residualUrine.measuredOn}
          {target.inputs.residualUrine.fresh ? '' : ', köhnədir'})
        </AppText>
      )}
      {prescription ? (
        <>
          <AppText className="font-semibold">
            Cari təyinat: {prescription.kind === 'minimum' ? 'ən azı' : 'ən çox'} {prescription.ml} ml/gün
          </AppText>
          <Button title="Təyinatı ləğv et (guideline-a qayıt)" variant="secondary" loading={busy} onPress={() => void clear()} />
        </>
      ) : (
        <AppText variant="caption">Fərdi təyinat yoxdur.</AppText>
      )}
      <View className="flex-row gap-2">
        <Chip label="Ən çox (məhdudiyyət)" selected={kind === 'maximum'} onPress={() => setKind('maximum')} />
        <Chip label="Ən azı" selected={kind === 'minimum'} onPress={() => setKind('minimum')} />
      </View>
      <TextField label="Gündəlik miqdar (ml)" value={ml} onChangeText={setMl} keyboardType="number-pad" placeholder="məs. 1000" />
      {error && <ErrorBanner message={error} />}
      <Button title={prescription ? 'Təyinatı dəyiş' : 'Təyin et'} loading={busy} onPress={() => void save()} />
      <AppText variant="caption">
        Qızdırma, ishal, ödem, ürək çatışmazlığı kimi hallarda fərdi qiymətləndirmə lazımdır. Təyinat hesablanmış bütün dəyərlərdən üstündür.
      </AppText>
    </Card>
  );
}
