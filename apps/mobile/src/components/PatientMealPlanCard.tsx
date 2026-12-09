import { useCallback, useEffect, useState } from 'react';
import { View } from 'react-native';
import type { MealPlanDetail, MealPlanSummary } from '@clinic/api-client';
import { api } from '../lib/api';
import { errorMessage } from '../lib/errors';
import { MealPlanView, PLAN_ERROR } from './MealPlanView';
import { AppText, Button, Card, ErrorBanner, NoticeBanner } from './ui';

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
      <AppText variant="heading">Həftəlik menyunuz</AppText>
      {error && <ErrorBanner message={error} />}
      {pending?.status === 'generating' && <NoticeBanner message="Menyu hazırlanır, bir neçə dəqiqə çəkə bilər…" />}
      {pending?.status === 'awaiting_review' && <NoticeBanner message="Yeni menyu hazırdır və həkiminizin təsdiqini gözləyir." />}
      {pending?.status === 'rejected' && (
        <NoticeBanner message={`Həkim menyunu qəbul etmədi${pending.review?.note ? `: ${pending.review.note}` : '.'}`} />
      )}
      {pending?.status === 'generation_failed' && <ErrorBanner message={PLAN_ERROR[pending.errorCode ?? ''] ?? 'Menyu hazırlanmadı.'} />}

      {current ? (
        <MealPlanView plan={current} />
      ) : (
        loaded && (
          <Card>
            <AppText>Həkiminizin təsdiqlədiyi menyu hələ yoxdur.</AppText>
          </Card>
        )
      )}

      {canGenerate && pending?.status !== 'generating' && pending?.status !== 'awaiting_review' && (
        <Button title={current ? 'Yeni menyu hazırla' : 'Menyu hazırla'} loading={busy} onPress={() => void generate()} />
      )}
    </View>
  );
}
