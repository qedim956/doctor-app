import { useCallback, useEffect, useState } from 'react';
import { Pressable, View } from 'react-native';
import type { MealPlanDoctorDetail, MealPlanSummary } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { MealPlanView, planError } from './MealPlanView';
import { AppText, Button, Card, ErrorBanner, TextField } from './ui';
import { type MessageKey, intlTag, tr, txt } from '../i18n/translate';

const STATUS: Record<string, MessageKey> = {
  generating: 'doctor.statusGenerating',
  generation_failed: 'doctor.statusFailed',
  awaiting_review: 'doctor.statusAwaiting',
  approved: 'doctor.statusApproved',
  rejected: 'doctor.statusRejected',
};
const OUTCOME: Record<string, MessageKey> = {
  passed: 'doctor.outcomePassed',
  requires_review: 'doctor.outcomeReview',
  failed: 'doctor.outcomeFailed',
  incomplete_data: 'doctor.outcomeIncomplete',
};
const label = (map: Record<string, MessageKey>, k: string) => (map[k] ? tr(map[k]) : k);
const date = (iso: string) => new Date(iso).toLocaleString(intlTag(), { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });

/** Doctor: plans of one patient, validation report, approve / reject (CLAUDE.md §13). */
export function DoctorMealPlans({ patientId }: { patientId: string }) {
  const [plans, setPlans] = useState<MealPlanSummary[] | null>(null);
  const [open, setOpen] = useState<MealPlanDoctorDetail | null>(null);
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setPlans(await api.mealPlans.list(patientId));
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!plans?.some((p) => p.status === 'generating')) return;
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [plans, load]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const show = (id: string) => void run(async () => setOpen(await api.mealPlans.getForDoctor(patientId, id)));
  const decide = (decision: 'approved' | 'rejected') =>
    open &&
    void run(async () => {
      setOpen(await api.mealPlans.review(patientId, open.id, { decision, note: note.trim() || undefined }));
      setNote('');
    });

  const generating = plans?.some((p) => p.status === 'generating');

  return (
    <View className="gap-3">
      {error && <ErrorBanner message={error} />}
      {plans?.length === 0 && <AppText variant="caption">{tr('doctor.noMenus')}</AppText>}
      {plans?.map((p) => (
        <Pressable key={p.id} accessibilityRole="button" onPress={() => show(p.id)} className="active:opacity-80">
          <Card className={`gap-1 ${open?.id === p.id ? 'border-2 border-primary' : ''}`}>
            <View className="flex-row justify-between">
              <AppText className="font-semibold">{date(p.createdAt)}</AppText>
              <AppText>{label(STATUS, p.status)}</AppText>
            </View>
            {p.outcome && <AppText variant="caption">{label(OUTCOME, p.outcome)}</AppText>}
            {p.status === 'generation_failed' && <AppText variant="caption">{planError(p.errorCode) ?? p.errorCode}</AppText>}
          </Card>
        </Pressable>
      ))}
      <Button title={tr('doctor.generateNew')} variant="secondary" disabled={busy || generating} onPress={() => void run(async () => void (await api.mealPlans.generate(patientId)))} />

      {open && (
        <View className="gap-3">
          <Card className="gap-1">
            <AppText variant="label">{tr('doctor.validation', { outcome: open.outcome ? label(OUTCOME, open.outcome) : '—' })}</AppText>
            {open.findings?.map((f, i) => (
              <AppText key={i} variant="caption">
                {f.severity === 'fail' ? '✗' : f.severity === 'info' ? 'ℹ' : '!'} {txt(f.message)}
              </AppText>
            ))}
            <AppText variant="caption">
              {tr('doctor.versions', { model: open.versions.model ?? '—', prompt: open.versions.prompt, attempts: open.attempts, ruleset: open.versions.validationRuleset })}
            </AppText>
          </Card>
          <MealPlanView plan={open} />
          {(open.status === 'awaiting_review' || open.status === 'approved' || open.status === 'rejected') && (
            <View className="gap-2">
              <TextField label={tr('doctor.noteOptional')} value={note} onChangeText={setNote} />
              {(open.outcome === 'passed' || open.outcome === 'requires_review') && open.status !== 'approved' && (
                <Button title={tr('doctor.approve')} loading={busy} onPress={() => decide('approved')} />
              )}
              {open.status !== 'rejected' && <Button title={tr('doctor.reject')} variant="secondary" disabled={busy} onPress={() => decide('rejected')} />}
            </View>
          )}
        </View>
      )}
    </View>
  );
}
