import { useState } from 'react';
import { View } from 'react-native';
import { nutrientPrescriptionSchema, type NutrientTarget } from '@clinic/domain';
import type { NutrientTargets } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { parseNumber } from '../lib/questionnaire';
import { Disclaimer, RuleInfo } from './RuleInfo';
import { AppText, Button, Card, Chip, ErrorBanner, TextField } from './ui';

const LABEL: Record<NutrientTarget['nutrient'], string> = {
  sodium: 'Natrium',
  protein: 'Zülal',
  animal_protein: 'Heyvan mənşəli zülal',
  energy: 'Enerji',
  calcium: 'Kalsium',
  potassium: 'Kalium',
  phosphorus: 'Fosfor',
  carbohydrate: 'Karbohidrat',
  fiber: 'Lif',
};
const UNIT = { mg: 'mq', g: 'q', kcal: 'kkal' } as const;

function value(t: NutrientTarget): string {
  const u = UNIT[t.unit];
  // K/P without the clinician's limit: tracked, never shown as a limit.
  if (t.status === 'monitoring') return 'İzləmə';
  if (t.min !== null && t.max !== null) return t.min === t.max ? `${t.min} ${u}` : `${t.min}–${t.max} ${u}`;
  if (t.max !== null) return `ən çox ${t.max} ${u}`;
  if (t.min !== null) return `ən azı ${t.min} ${u}`;
  if (t.status === 'requires_clinician_review') return 'həkim təyin edəcək';
  if (t.status === 'incomplete_data') return 'məlumat çatışmır';
  return '—';
}

const STATUS_TEXT: Record<string, string> = {
  incomplete_data: 'Hədəfləri hesablamaq üçün anketdə diaqnozlarınızı, mərhələni, boyunuzu və çəkinizi qeyd edin.',
  out_of_scope: 'Sizin vəziyyətiniz üçün tətbiq qida hədəfləri hesablamır. Həkiminizə müraciət edin.',
  requires_clinician_review: 'Qida hədəflərinizi həkim müəyyən etməlidir.',
  blocked: 'Qida hədəfləri hələ aktiv deyil.',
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
        <AppText variant="label">Gündəlik qida hədəfləri</AppText>
        <AppText>{STATUS_TEXT[data.status] ?? STATUS_TEXT.blocked}</AppText>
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
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Miqdarı yoxlayın');
    if (doctor) void run(() => api.nutrition.prescribeNutrient(doctor.patientId, parsed.data));
  };

  return (
    <Card className="gap-3">
      <AppText variant="label">{doctor ? 'Gündəlik qida hədəfləri' : 'Gündəlik qida hədəfləriniz'}</AppText>
      {data.targets.map((t) => (
        <View key={t.nutrient} className="gap-0.5">
          <View className="flex-row items-start justify-between gap-2">
            <AppText className="flex-1">
              {LABEL[t.nutrient]}
              {t.status === 'info' ? ' (məlumat üçün)' : ''}
            </AppText>
            <AppText className="font-semibold">{value(t)}</AppText>
            <RuleInfo sources={t.sources} />
          </View>
          {t.basis && <AppText variant="caption">{t.basis}</AppText>}
          {t.reason && <AppText variant="caption">{t.reason}</AppText>}
          {doctor &&
            t.alternatives.map((a) => (
              <AppText key={a.kind} variant="caption">
                {a.kind === 'alternative' ? 'Alternativ' : 'Yalnız təyinatla'}: {a.min}–{a.max} {UNIT[t.unit]} ({a.basis}, {a.source.guideline})
              </AppText>
            ))}
        </View>
      ))}
      {data.weight && (
        <View className="flex-row items-start gap-2">
          <AppText variant="caption" className="flex-1">
            Hesablama çəkisi: {data.weight.kg} kq ({data.weight.label})
          </AppText>
          <RuleInfo sources={[data.weight.source]} />
        </View>
      )}
      <AppText variant="caption">
        Qaydalar: v{data.ruleset.version}
        {data.ruleset.approvedBy ? `, təsdiq: ${data.ruleset.approvedBy}` : ''}
      </AppText>
      <Disclaimer />

      {doctor && (
        <View className="gap-2">
          <AppText variant="label">Kalium / fosfor üçün gündəlik hədd</AppText>
          <View className="flex-row gap-2">
            <Chip label="Kalium" selected={nutrient === 'potassium'} onPress={() => setNutrient('potassium')} />
            <Chip label="Fosfor" selected={nutrient === 'phosphorus'} onPress={() => setNutrient('phosphorus')} />
          </View>
          <TextField label="Ən çox (mq/gün)" value={mg} onChangeText={setMg} keyboardType="number-pad" />
          {error && <ErrorBanner message={error} />}
          <Button title="Təyin et" loading={busy} onPress={prescribe} />
          {data.targets
            .filter((t) => t.status === 'prescribed' && (t.nutrient === 'potassium' || t.nutrient === 'phosphorus'))
            .map((t) => (
              <Button
                key={t.nutrient}
                title={`${LABEL[t.nutrient]} təyinatını ləğv et`}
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
