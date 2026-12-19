import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { type AssessmentKind, createAssessmentSchema, type DiaryGroup, SGA_RATINGS, type SgaRating } from '@clinic/domain';
import type { MonitoringOverview } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { Disclaimer, RuleInfo } from './RuleInfo';
import { AppText, Badge, Button, Card, Chip, ErrorBanner, NoticeBanner, TextField } from './ui';
import { type MessageKey, tr, txt } from '../i18n/translate';

const GROUP = { dialysis: 'monitoring.dialysisDays', non_dialysis: 'monitoring.nonDialysisDays', all: 'monitoring.averageDaily' } as const satisfies Record<DiaryGroup['kind'], MessageKey>;
const KIND = {
  sga: 'monitoring.sga',
  fluid_assessment: 'monitoring.fluidAssessment',
  nutrition_screening: 'monitoring.nutritionScreening',
} as const satisfies Record<AssessmentKind, MessageKey>;
const r = (v: number | null, unit: 'kcal' | 'g' | 'mg') => (v === null ? tr('monitoring.unknown') : `${Math.round(v)} ${tr(`units.${unit}`)}`);

export function useMonitoring(patientId: string) {
  const [data, setData] = useState<MonitoringOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(async () => {
    try {
      setData(await api.monitoring.overview(patientId));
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
  return { data, error, load };
}

/** 3-day food record: progress, then means by dialysis / non-dialysis day (never blended). */
export function DiaryAssessmentCard({ data }: { data: MonitoringOverview }) {
  const d = data.diary;
  if (d.status !== 'complete' && d.status !== 'incomplete') return null;
  const todo = [
    d.missing.days > 0 ? tr('monitoring.moreDays', { n: d.missing.days }) : null,
    d.missing.dialysisDay ? tr('monitoring.oneDialysisDay') : null,
    d.missing.nonDialysisDay ? tr('monitoring.oneNonDialysisDay') : null,
  ].filter(Boolean);
  return (
    <Card className="gap-2">
      <View className="flex-row items-start gap-2">
        <AppText variant="heading" className="flex-1">
          {tr('monitoring.record', { n: d.requiredDays })}
        </AppText>
        <RuleInfo sources={[d.source]} />
      </View>
      <AppText variant="caption">
        {tr('monitoring.logged', { lookback: d.lookbackDays, logged: d.loggedDays })}
        {d.split ? tr('monitoring.split') : ''}
      </AppText>
      {d.status === 'incomplete' && <AppText>{tr('monitoring.todo', { items: todo.join(', ') })}</AppText>}
      {d.groups.map((g) => (
        <View key={g.kind} className="gap-0.5 rounded-lg bg-primary-soft p-2">
          <AppText className="font-semibold">
            {tr(GROUP[g.kind])} ({g.dates.length})
          </AppText>
          <AppText variant="caption">
            {tr('monitoring.energyProtein', { energy: r(g.average.energy_kcal, 'kcal'), protein: r(g.average.protein_g, 'g') })}
            {g.perKg.proteinG !== null ? tr('monitoring.perKg', { value: g.perKg.proteinG }) : ''}
          </AppText>
          <AppText variant="caption">
            {tr('monitoring.minerals', { sodium: r(g.average.sodium_mg, 'mg'), potassium: r(g.average.potassium_mg, 'mg'), phosphorus: r(g.average.phosphorus_mg, 'mg') })}
          </AppText>
        </View>
      ))}
      {data.pew.status === 'evaluated' && data.pew.message && <NoticeBanner message={txt(data.pew.message)} />}
      <Disclaimer />
    </Card>
  );
}

/** Doctor: due assessments, latest SGA and a form to record one (SGA is entered, never calculated). */
export function DoctorAssessmentsPanel({ patientId, data, onChanged }: { patientId: string; data: MonitoringOverview; onChanged: () => Promise<void> }) {
  const [kind, setKind] = useState<AssessmentKind>('nutrition_screening');
  const [date, setDate] = useState(data.today);
  const [rating, setRating] = useState<SgaRating | null>(null);
  const [stable, setStable] = useState(false);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async () => {
    const parsed = createAssessmentSchema.safeParse({
      kind,
      assessedOn: date.trim(),
      sgaRating: kind === 'sga' ? (rating ?? undefined) : undefined,
      stable: kind === 'fluid_assessment' ? stable : undefined,
      note: note.trim() || undefined,
    });
    if (!parsed.success) return setError(txt(parsed.error.issues[0]?.message ?? '') || tr('vitals.checkData'));
    setBusy(true);
    setError(null);
    try {
      await api.monitoring.addAssessment(patientId, parsed.data);
      setNote('');
      setRating(null);
      await onChanged();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const pew = data.pew;
  return (
    <Card className="gap-3">
      <AppText variant="heading">{tr('monitoring.assessments')}</AppText>
      {data.reminders.map((x) => (
        <View key={x.kind} className="flex-row items-start gap-2">
          <View className="flex-1">
            <AppText>{tr(KIND[x.kind])}</AppText>
            <AppText variant="caption">
              {x.lastOn ? tr('monitoring.lastNext', { last: x.lastOn, next: x.dueOn ?? '—' }) : tr('monitoring.notYet')}
              {tr('monitoring.every', { n: x.intervalMonths })}
            </AppText>
          </View>
          {x.overdue && <Badge label={tr('monitoring.due')} />}
          <RuleInfo sources={[x.source]} />
        </View>
      ))}
      <AppText variant="caption">
        {tr('monitoring.lastSga', {
          value: data.lastSga ? `${data.lastSga.rating} (${data.lastSga.assessedOn})${data.lastSga.note ? ` · ${data.lastSga.note}` : ''}` : tr('monitoring.none'),
        })}
      </AppText>
      {pew.status === 'evaluated' &&
        pew.signals.map((s) => (
          <View key={s.kind} className="flex-row items-start gap-2">
            <AppText variant="caption" className="flex-1">
              {tr('monitoring.signal', { text: s.source.statement })}
            </AppText>
            <RuleInfo sources={[s.source]} />
          </View>
        ))}

      <View className="flex-row flex-wrap gap-2">
        {(Object.keys(KIND) as AssessmentKind[]).map((k) => (
          <Chip key={k} label={tr(KIND[k])} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>
      <TextField label={tr('monitoring.date')} value={date} onChangeText={setDate} autoCapitalize="none" />
      {kind === 'sga' && (
        <View className="flex-row gap-2">
          {SGA_RATINGS.map((x) => (
            <Chip key={x} label={x} selected={rating === x} onPress={() => setRating(x)} />
          ))}
        </View>
      )}
      {kind === 'fluid_assessment' && <Chip label={tr(stable ? 'monitoring.stableYes' : 'monitoring.stableNo')} selected={stable} onPress={() => setStable((v) => !v)} />}
      <TextField label={tr('monitoring.note')} value={note} onChangeText={setNote} />
      {error && <ErrorBanner message={error} />}
      <Button title={tr('monitoring.save')} loading={busy} onPress={() => void save()} />
    </Card>
  );
}

const TX_KIND: Record<string, MessageKey> = {
  creatinine: 'monitoring.txKind_creatinine',
  urine_protein: 'monitoring.txKind_urine_protein',
  calcium_phosphorus: 'monitoring.txKind_calcium_phosphorus',
  pth: 'monitoring.txKind_pth',
  nodat_screening: 'monitoring.txKind_nodat_screening',
  lipids: 'monitoring.txKind_lipids',
};
const RISK: Record<string, MessageKey> = {
  'tx.edema': 'monitoring.txRisk_edema',
  'tx.urine_decreased': 'monitoring.txRisk_urine',
  blood_pressure_high: 'monitoring.txRisk_bp',
};

const TX_SIGNAL: Record<string, MessageKey> = {
  triglycerides_high: 'monitoring.txSignal_triglycerides_high',
  blood_pressure_high: 'monitoring.txSignal_blood_pressure_high',
  weight_gain_fast: 'monitoring.txSignal_weight_gain_fast',
};
/** A kind added to the content before its text shows its key rather than nothing. */
const labelOf = (map: Record<string, MessageKey>, kind: string) => {
  const key = map[kind];
  return key ? tr(key) : kind;
};

/** Kidney transplant: which labs are due (KDIGO KTR 2009). Reminders only, never a diagnosis; signals go to the doctor, the patient sees "talk to your doctor". */
export function TransplantLabsCard({ data, viewer }: { data: MonitoringOverview; viewer: 'patient' | 'doctor' }) {
  const tx = data.transplant;
  if (tx.status === 'not_applicable') return null;
  return (
    <Card className="gap-2">
      <AppText variant="heading">{tr('monitoring.txLabs')}</AppText>
      {tx.status === 'no_transplant_date' ? (
        <AppText variant="caption">{tr('monitoring.txNoDate')}</AppText>
      ) : (
        <>
          {tx.reminders.map((x) => (
            <View key={`${x.kind}-${x.source.ruleId}`} className="flex-row items-start gap-2">
              <View className="flex-1">
                <AppText>{labelOf(TX_KIND, x.kind)}</AppText>
                <AppText variant="caption">
                  {x.status === 'stage_unknown'
                    ? tr('monitoring.txStageUnknown')
                    : x.lastOn
                      ? tr('monitoring.txLastNext', { last: x.lastOn, next: x.dueOn })
                      : tr('monitoring.txNotYet', { next: x.dueOn })}
                </AppText>
              </View>
              {x.status === 'due' && x.overdue && <Badge label={tr('monitoring.due')} />}
              <RuleInfo sources={[x.source]} />
            </View>
          ))}
          {tx.signals.length > 0 &&
            (viewer === 'patient' ? (
              <NoticeBanner message={tr('monitoring.txSignalPatient')} />
            ) : (
              tx.signals.map((s) => (
                <View key={s.kind} className="flex-row items-start gap-2">
                  <View className="flex-1">
                    <AppText variant="caption">{tr('monitoring.signal', { text: labelOf(TX_SIGNAL, s.kind) })}</AppText>
                    {s.detail && (
                      <AppText variant="caption">{tr('monitoring.txWeightDetail', { gain: s.detail.gainKg, days: s.detail.days, kg: s.detail.kg })}</AppText>
                    )}
                    {s.detail && s.detail.riskSigns.length > 0 && (
                      <AppText variant="caption">{tr('monitoring.txRisk', { list: s.detail.riskSigns.map((r) => tr(RISK[r] ?? 'monitoring.txRisk_bp')).join(', ') })}</AppText>
                    )}
                  </View>
                  <RuleInfo sources={[s.source]} />
                </View>
              ))
            ))}
        </>
      )}
      <Disclaimer />
    </Card>
  );
}
