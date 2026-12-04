import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { createDialysisSessionSchema, createDryWeightSchema, createUrineOutputSchema } from '@clinic/domain';
import type { DialysisSummary, IdwgMonitor } from '@clinic/api-client';
import { api } from '../src/lib/api';
import { usePatientId } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import { parseNumber } from '../src/lib/questionnaire';
import { IdwgList } from '../src/components/IdwgList';
import { AppText, Button, Card, ErrorBanner, NoticeBanner, Screen, TextField } from '../src/components/ui';
import { useTheme } from '../src/theme/useTheme';

function todayIso() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

type Form = 'dry' | 'session' | 'urine';

/** Hemodialysis records: dry weight, session weights, 24-h residual urine (CLAUDE.md §6, §8). */
export default function DialysisScreen() {
  const patientId = usePatientId();
  const { colors } = useTheme();
  const [summary, setSummary] = useState<DialysisSummary | null>(null);
  const [idwg, setIdwg] = useState<IdwgMonitor | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState<Form | null>(null);
  const [dry, setDry] = useState({ weight: '', date: todayIso() });
  const [session, setSession] = useState({ date: todayIso(), pre: '', post: '', hours: '' });
  const [urine, setUrine] = useState({ ml: '', date: todayIso() });

  const load = useCallback(async () => {
    try {
      const [s, m] = await Promise.all([api.dialysis.summary(patientId), api.nutrition.idwg(patientId)]);
      setSummary(s);
      setIdwg(m);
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

  const submit = async (form: Form, action: () => Promise<unknown>, done: string) => {
    setBusy(form);
    setError(null);
    setNotice(null);
    try {
      await action();
      setNotice(done);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const saveDry = () => {
    const parsed = createDryWeightSchema.safeParse({ weightKg: parseNumber(dry.weight) ?? Number.NaN, effectiveFrom: dry.date.trim() });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Məlumatı yoxlayın');
    void submit('dry', () => api.dialysis.addDryWeight(patientId, parsed.data), 'Quru çəki yadda saxlanıldı.');
  };

  const saveSession = () => {
    const post = parseNumber(session.post);
    const hours = parseNumber(session.hours);
    const parsed = createDialysisSessionSchema.safeParse({
      sessionDate: session.date.trim(),
      preWeightKg: parseNumber(session.pre) ?? Number.NaN,
      postWeightKg: post === null ? undefined : post,
      durationMinutes: hours === null ? undefined : Math.round(hours * 60),
    });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Məlumatı yoxlayın');
    void submit('session', () => api.dialysis.addSession(patientId, parsed.data), 'Seans yadda saxlanıldı.');
    setSession({ date: todayIso(), pre: '', post: '', hours: '' });
  };

  const saveUrine = () => {
    const parsed = createUrineOutputSchema.safeParse({ volumeMl: parseNumber(urine.ml) ?? Number.NaN, measuredOn: urine.date.trim() });
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? 'Məlumatı yoxlayın');
    void submit('urine', () => api.dialysis.addUrineOutput(patientId, parsed.data), 'Sidik miqdarı yadda saxlanıldı.');
    setUrine({ ml: '', date: todayIso() });
  };

  if (!summary) {
    return <Screen>{error ? <ErrorBanner message={error} /> : <ActivityIndicator color={colors.primary} />}</Screen>;
  }

  return (
    <Screen>
      {error && <ErrorBanner message={error} />}
      {notice && <NoticeBanner message={notice} />}

      <Card className="gap-1">
        <AppText>Quru çəki: {summary.currentDryWeightKg !== null ? `${summary.currentDryWeightKg} kq` : 'qeyd olunmayıb'}</AppText>
        <AppText>
          Son 24 saatlıq sidik:{' '}
          {summary.latestUrineOutput
            ? `${summary.latestUrineOutput.volumeMl} ml (${summary.latestUrineOutput.measuredOn})`
            : 'qeyd olunmayıb'}
        </AppText>
      </Card>

      {idwg && <IdwgList monitor={idwg} showAlerts={false} />}

      <Card className="gap-3">
        <AppText variant="heading">Dializ seansı</AppText>
        <TextField label="Seansın tarixi" value={session.date} onChangeText={(date) => setSession({ ...session, date })} autoCapitalize="none" />
        <View className="flex-row gap-3">
          <View className="flex-1">
            <TextField label="Seansdan əvvəl (kq)" value={session.pre} onChangeText={(pre) => setSession({ ...session, pre })} keyboardType="decimal-pad" />
          </View>
          <View className="flex-1">
            <TextField label="Seansdan sonra (kq)" value={session.post} onChangeText={(post) => setSession({ ...session, post })} keyboardType="decimal-pad" />
          </View>
        </View>
        <TextField label="Seansın müddəti (saat, məs. 4)" value={session.hours} onChangeText={(hours) => setSession({ ...session, hours })} keyboardType="decimal-pad" />
        <AppText variant="caption">Seansdan sonrakı çəkini sonra da əlavə edə bilərsiniz: eyni tarixi yenidən yazın.</AppText>
        <Button title="Seansı yadda saxla" loading={busy === 'session'} onPress={saveSession} />
      </Card>

      <Card className="gap-3">
        <AppText variant="heading">24 saatlıq sidik</AppText>
        <TextField label="Miqdar (ml)" value={urine.ml} onChangeText={(ml) => setUrine({ ...urine, ml })} keyboardType="number-pad" placeholder="Sidik yoxdursa 0 yazın" />
        <TextField label="Ölçmə tarixi" value={urine.date} onChangeText={(date) => setUrine({ ...urine, date })} autoCapitalize="none" />
        <Button title="Yadda saxla" loading={busy === 'urine'} onPress={saveUrine} />
      </Card>

      <Card className="gap-3">
        <AppText variant="heading">Quru çəki</AppText>
        <AppText variant="caption">Həkiminizin təyin etdiyi quru çəkini yazın.</AppText>
        <TextField label="Quru çəki (kq)" value={dry.weight} onChangeText={(weight) => setDry({ ...dry, weight })} keyboardType="decimal-pad" />
        <TextField label="Nə vaxtdan" value={dry.date} onChangeText={(date) => setDry({ ...dry, date })} autoCapitalize="none" />
        <Button title="Yadda saxla" loading={busy === 'dry'} onPress={saveDry} />
      </Card>
    </Screen>
  );
}
