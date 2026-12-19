import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { MealPlanDetail, MealPlanSummary } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { MealPlanView, planError } from './MealPlanView';
import { AppText, Button, Card, ErrorBanner, NoticeBanner } from './ui';
import { tr } from '../i18n/translate';

const POLL_MS = 5000;

/** The patient's weekly menu: only a doctor-approved plan is shown (CLAUDE.md §10 step 11). */
export function PatientMealPlanCard({ patientId, canGenerate }: { patientId: string; canGenerate: boolean }) {
  const [current, setCurrent] = useState<MealPlanDetail | null>(null);
  const [latest, setLatest] = useState<MealPlanSummary | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const [c, list] = await Promise.all([api.mealPlans.current(patientId), api.mealPlans.list(patientId)]);
      setCurrent(c.plan);
      setLatest(list[0] ?? null);
      setLoaded(true);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Poll while the plan is being generated.
  useEffect(() => {
    if (latest?.status !== 'generating') return;
    const t = setInterval(() => void load(), POLL_MS);
    return () => clearInterval(t);
  }, [latest?.status, load]);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      setLatest(await api.mealPlans.generate(patientId));
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const pending = latest && latest.id !== current?.id ? latest : null;

  return (
    <View className="gap-3">
      <AppText variant="heading">{tr('mealPlan.yourWeekly')}</AppText>
      {error && <ErrorBanner message={error} />}
      {pending?.status === 'generating' && <NoticeBanner message={tr('mealPlan.generating')} />}
      {pending?.status === 'awaiting_review' && <NoticeBanner message={tr('mealPlan.awaitingReview')} />}
      {pending?.status === 'rejected' && (
        <NoticeBanner message={pending.review?.note ? tr('mealPlan.rejectedNote', { note: pending.review.note }) : tr('mealPlan.rejected')} />
      )}
      {pending?.status === 'generation_failed' && <ErrorBanner message={planError(pending.errorCode) ?? tr('mealPlan.failed')} />}

      {current ? (
        <MealPlanView plan={current} patient onChanged={setCurrent} />
      ) : (
        loaded && (
          <Card>
            <AppText>{tr('mealPlan.noneApproved')}</AppText>
          </Card>
        )
      )}

      {canGenerate && pending?.status !== 'generating' && pending?.status !== 'awaiting_review' && (
        <Button title={tr(current ? 'mealPlan.generateNew' : 'mealPlan.generate')} loading={busy} onPress={() => void generate()} />
      )}
    </View>
  );
}
