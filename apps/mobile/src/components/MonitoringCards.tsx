import { useCallback, useState } from 'react';
import { View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { type AssessmentKind, createAssessmentSchema, type DiaryGroup, SGA_RATINGS, type SgaRating } from '@clinic/domain';
import type { MonitoringOverview } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { Disclaimer, RuleInfo } from './RuleInfo';
import { AppText, Badge, Button, Card, Chip, ErrorBanner, NoticeBanner, TextField } from './ui';

const GROUP: Record<DiaryGroup['kind'], string> = { dialysis: 'Dializ günləri', non_dialysis: 'Dializsiz günlər', all: 'Orta gündəlik' };
const KIND: Record<AssessmentKind, string> = {
  sga: 'SGA',
  fluid_assessment: 'Maye statusunun qiymətləndirilməsi',
  nutrition_screening: 'Qidalanma skrininqi',
};
const r = (v: number | null, unit: string) => (v === null ? 'məlum deyil' : `${Math.round(v)} ${unit}`);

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
    d.missing.days > 0 ? `daha ${d.missing.days} gün` : null,
    d.missing.dialysisDay ? 'bir dializ günü' : null,
    d.missing.nonDialysisDay ? 'bir dializsiz gün' : null,
  ].filter(Boolean);
  return (
    <Card className="gap-2">
      <View className="flex-row items-start gap-2">
        <AppText variant="heading" className="flex-1">
          {d.requiredDays} günlük qida qeydi
        </AppText>
        <RuleInfo sources={[d.source]} />
      </View>
      <AppText variant="caption">
        Son {d.lookbackDays} gündə {d.loggedDays} gün qeyd olunub.
        {d.split ? ' Dializ və dializsiz günlər ayrıca göstərilir.' : ''}
      </AppText>
      {d.status === 'incomplete' && <AppText>Tamamlamaq üçün qeyd edin: {todo.join(', ')}.</AppText>}
      {d.groups.map((g) => (
        <View key={g.kind} className="gap-0.5 rounded-lg bg-primary-soft p-2">
          <AppText className="font-semibold">
            {GROUP[g.kind]} ({g.dates.length})
          </AppText>
          <AppText variant="caption">
            Enerji {r(g.average.energy_kcal, 'kkal')} · Zülal {r(g.average.protein_g, 'q')}
            {g.perKg.proteinG !== null ? ` (${g.perKg.proteinG} q/kq)` : ''}
          </AppText>
          <AppText variant="caption">
            Natrium {r(g.average.sodium_mg, 'mq')} · Kalium {r(g.average.potassium_mg, 'mq')} · Fosfor {r(g.average.phosphorus_mg, 'mq')}
          </AppText>
        </View>
      ))}
      {data.pew.status === 'evaluated' && data.pew.message && <NoticeBanner message={data.pew.message} />}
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
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Məlumatı yoxlayın');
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
      <AppText variant="heading">Qiymətləndirmələr</AppText>
      {data.reminders.map((x) => (
        <View key={x.kind} className="flex-row items-start gap-2">
          <View className="flex-1">
            <AppText>{KIND[x.kind]}</AppText>
            <AppText variant="caption">
              {x.lastOn ? `Son: ${x.lastOn} · növbəti: ${x.dueOn}` : 'Hələ qeyd olunmayıb'} · hər {x.intervalMonths} ayda
            </AppText>
          </View>
          {x.overdue && <Badge label="Vaxtıdır" />}
          <RuleInfo sources={[x.source]} />
        </View>
      ))}
      <AppText variant="caption">
        Son SGA: {data.lastSga ? `${data.lastSga.rating} (${data.lastSga.assessedOn})${data.lastSga.note ? ` · ${data.lastSga.note}` : ''}` : 'yoxdur'}
      </AppText>
      {pew.status === 'evaluated' &&
        pew.signals.map((s) => (
          <View key={s.kind} className="flex-row items-start gap-2">
            <AppText variant="caption" className="flex-1">
              Siqnal: {s.source.statement}
            </AppText>
            <RuleInfo sources={[s.source]} />
          </View>
        ))}

      <View className="flex-row flex-wrap gap-2">
        {(Object.keys(KIND) as AssessmentKind[]).map((k) => (
          <Chip key={k} label={KIND[k]} selected={kind === k} onPress={() => setKind(k)} />
        ))}
      </View>
      <TextField label="Tarix (İİİİ-AA-GG)" value={date} onChangeText={setDate} autoCapitalize="none" />
      {kind === 'sga' && (
        <View className="flex-row gap-2">
          {SGA_RATINGS.map((x) => (
            <Chip key={x} label={x} selected={rating === x} onPress={() => setRating(x)} />
          ))}
        </View>
      )}
      {kind === 'fluid_assessment' && <Chip label={stable ? 'Stabil: bəli' : 'Stabil: xeyr'} selected={stable} onPress={() => setStable((v) => !v)} />}
      <TextField label="Qeyd (istəyə bağlı)" value={note} onChangeText={setNote} />
      {error && <ErrorBanner message={error} />}
      <Button title="Yadda saxla" loading={busy} onPress={() => void save()} />
    </Card>
  );
}
