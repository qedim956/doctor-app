import { useCallback, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { bmiCategory, createClinicalNoteSchema, derivedBmi } from '@clinic/domain';
import {
  ApiError,
  type ClinicalNote,
  fluidAllMl,
  type FluidTarget,
  type IdwgMonitor,
  type NutrientTargets,
  type FluidsToday,
  type LabResult,
  type Patient,
  type QuestionnaireState,
} from '@clinic/api-client';
import { api } from '../../src/lib/api';
import { formatAnswer } from '../../src/lib/answers';
import { errorMessage } from '../../src/lib/errors';
import { labLabel } from '../../src/lib/labs';
import { INTAKE_KEY } from '../../src/lib/questionnaire';
import { AppText, Badge, Button, Card, ErrorBanner, NoticeBanner, Screen, TextField } from '../../src/components/ui';
import { useTheme } from '../../src/theme/useTheme';
import { FluidTargetCard } from '../../src/components/FluidTargetCard';
import { DoctorFluidPanel } from '../../src/components/DoctorFluidPanel';
import { IdwgList } from '../../src/components/IdwgList';
import { WeightCard } from '../../src/components/WeightCard';
import { BloodPressureCard, GlucoseCard, UrinePhCard } from '../../src/components/VitalsCards';
import { NutrientTargetsCard } from '../../src/components/NutrientTargetsCard';
import { DoctorStonesCard } from '../../src/components/DoctorStonesCard';
import { DoctorPlanCard } from '../../src/components/DoctorPlanCard';
import { DoctorMealPlans } from '../../src/components/DoctorMealPlans';
import { FoodDiaryDay } from '../../src/components/FoodDiaryDay';
import { DiaryAssessmentCard, DoctorAssessmentsPanel, TransplantLabsCard, useMonitoring } from '../../src/components/MonitoringCards';
import { intlTag, txt } from '../../src/i18n/translate';
import { useI18n } from '../../src/i18n/I18nProvider';

type Data = {
  patient: Patient;
  intake: QuestionnaireState | null;
  labs: LabResult[];
  fluids: FluidsToday;
  fluidTarget: FluidTarget;
  idwg: IdwgMonitor;
  targets: NutrientTargets;
  notes: ClinicalNote[];
};

const formatDate = (iso: string) => new Date(iso).toLocaleDateString(intlTag());

/**
 * Doctor's view of one patient (CLAUDE.md §13). The API lets a doctor in only with an
 * accepted link; anything else is 403.
 */
export default function PatientDetailScreen() {
  const { t } = useI18n();
  const { id } = useLocalSearchParams<{ id: string }>();
  const monitoring = useMonitoring(id);
  const { colors } = useTheme();
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [noteError, setNoteError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [patient, intake, labs, fluids, notes, fluidTarget, idwg, targets] = await Promise.all([
        api.patients.get(id),
        api.questionnaires.get(id, INTAKE_KEY).catch((e: unknown) => {
          if (e instanceof ApiError && e.status === 404) return null; // no questionnaire served
          throw e;
        }),
        api.labs.list(id),
        api.fluids.today(id),
        api.notes.list(id),
        api.nutrition.fluidTarget(id),
        api.nutrition.idwg(id),
        api.nutrition.targets(id),
      ]);
      setData({ patient, intake, labs: labs.items, fluids, notes: notes.items, fluidTarget, idwg, targets });
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [id]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  const verify = async (labId: string) => {
    setBusy(labId);
    try {
      await api.labs.verify(id, labId);
      await load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const addNote = async () => {
    const parsed = createClinicalNoteSchema.safeParse({ text: note });
    if (!parsed.success) {
      setNoteError(txt(parsed.error.issues[0]?.message ?? '') || t('doctor.noteInvalid'));
      return;
    }
    setNoteError(null);
    setBusy('note');
    try {
      await api.notes.add(id, parsed.data);
      setNote('');
      await load();
    } catch (e) {
      setNoteError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  if (!data) {
    return (
      <Screen>
        {error ? <ErrorBanner message={error} /> : <ActivityIndicator color={colors.primary} />}
      </Screen>
    );
  }

  const { patient, intake, labs, fluids, notes, fluidTarget, idwg, targets } = data;
  // Main indicator (owner 2026-12-03): computed from the questionnaire's height and weight.
  const bmi = intake ? derivedBmi(intake.answers) : undefined;
  const profileTitles = intake
    ? intake.progress.profiles.map((p) => intake.definition.profiles.find((x) => x.key === p)?.title ?? p)
    : [];

  return (
    <Screen>
      <Stack.Screen options={{ title: patient.fullName }} />
      {error && <ErrorBanner message={error} />}

      <Card>
        <AppText variant="heading">{patient.fullName}</AppText>
        <AppText variant="caption">
          {t('doctor.patientLine', { age: patient.age, sex: t(patient.sex === 'female' ? 'doctor.female' : 'doctor.male'), birthDate: patient.birthDate.slice(0, 10) })}
        </AppText>
        {bmi !== undefined && (
          <AppText className="font-semibold">
            {t('doctor.bmiLine', { bmi, category: t(`bmi.cat_${bmiCategory(bmi).key}`) })}
          </AppText>
        )}
      </Card>

      {/* Questionnaire */}
      <AppText variant="heading">{t('doctor.questionnaire')}</AppText>
      {!intake ? (
        <AppText variant="caption">{t('doctor.noQuestionnaire')}</AppText>
      ) : (
        <Card className="gap-3">
          {intake.version.status === 'draft' && (
            <AppText variant="caption">{t('doctor.questionnaireDraft')}</AppText>
          )}
          <AppText>
            {t('doctor.progress', {
              answered: intake.progress.answered,
              total: intake.progress.total,
              state: intake.progress.complete ? t('doctor.complete') : t('doctor.missing', { n: intake.progress.requiredMissing.length }),
            })}
          </AppText>
          {profileTitles.length > 0 && <AppText>{t('doctor.profiles', { list: profileTitles.join(', ') })}</AppText>}
          {intake.progress.stops.map((s) => (
            <NoticeBanner key={s.key} message={s.message} />
          ))}
          {intake.pages.map((page) => (
            <View key={`${page.position.module}.${page.position.page}`} className="gap-1">
              <AppText variant="label">
                {page.moduleTitle}
                {page.title ? ` · ${page.title}` : ''}
              </AppText>
              {page.fields.map((f) => (
                <View key={f.key} className="flex-row justify-between gap-3">
                  <AppText variant="caption" className="flex-1">
                    {f.label}
                  </AppText>
                  <AppText className="flex-1 text-right">
                    {f.kind === 'lab' && intake.answers[f.key] === undefined
                      ? t('doctor.seeLabs')
                      : formatAnswer(f, intake.answers[f.key])}
                  </AppText>
                </View>
              ))}
            </View>
          ))}
        </Card>
      )}

      {/* Labs */}
      <AppText variant="heading">{t('doctor.labs')}</AppText>
      {labs.length === 0 && <AppText variant="caption">{t('doctor.noLabs')}</AppText>}
      {labs.map((r) => (
        <Card key={r.id} className="gap-2">
          <View className="flex-row items-start justify-between gap-2">
            <View className="flex-1 gap-0.5">
              <AppText className="font-semibold">{labLabel(r.type)}</AppText>
              <AppText variant="caption">
                {r.takenAt.slice(0, 10)} · {t(r.source === 'clinician_entry' ? 'doctor.byClinician' : 'doctor.byPatient')}
              </AppText>
              {(r.referenceLow !== null || r.referenceHigh !== null) && (
                <AppText variant="caption">
                  {t('labs.normRange', { low: r.referenceLow ?? '…', high: r.referenceHigh ?? '…', unit: r.unit })}
                </AppText>
              )}
            </View>
            <View className="items-end gap-1">
              <AppText className="font-semibold">
                {r.value} {r.unit}
              </AppText>
              {r.freshness === 'stale' && <Badge label={t('common.stale')} />}
            </View>
          </View>
          {r.verificationStatus === 'verified' ? (
            <AppText variant="caption">{t('doctor.verified')}</AppText>
          ) : (
            <Button title={t('doctor.verify')} variant="secondary" loading={busy === r.id} onPress={() => void verify(r.id)} />
          )}
        </Card>
      ))}

      {/* Nutrient targets */}
      <AppText variant="heading">{t('doctor.targets')}</AppText>
      <NutrientTargetsCard data={targets} doctor={{ patientId: id }} onChanged={load} />
      <DoctorPlanCard key={`${targets.transplant?.phase ?? ''}`} patientId={id} data={targets} onChanged={load} />
      {intake?.progress.profiles.includes('stones') && <DoctorStonesCard patientId={id} onChanged={load} />}

      {/* Meal plans */}
      <AppText variant="heading">{t('doctor.weeklyMenu')}</AppText>
      <DoctorMealPlans patientId={id} />

      {/* Food diary (read only) */}
      <AppText variant="heading">{t('doctor.foodDiary')}</AppText>
      {monitoring.data && <DiaryAssessmentCard data={monitoring.data} />}
      <FoodDiaryDay patientId={id} editable={false} />
      {monitoring.data && <DoctorAssessmentsPanel patientId={id} data={monitoring.data} onChanged={monitoring.load} />}
      {monitoring.data && <TransplantLabsCard data={monitoring.data} viewer="doctor" />}

      {/* Fluids */}
      <AppText variant="heading">{t('doctor.fluidToday')}</AppText>
      <FluidTargetCard target={fluidTarget} totalMl={fluidAllMl(fluids)} />
      <Card>
        <AppText>
          {t('fluids.drankToday')}: {fluids.totalMl} ml · {t('fluids.entries', { n: fluids.entries.length })}
        </AppText>
        {fluids.foodWater && (
          <>
            <AppText variant="caption">{t('fluids.foodWater', { ml: fluids.foodWater.ml })}</AppText>
            {fluids.foodWater.unknownEntries > 0 && <AppText variant="caption">{t('fluids.foodWaterUnknown', { n: fluids.foodWater.unknownEntries })}</AppText>}
            <AppText className="font-semibold">{t('fluids.allToday', { ml: fluidAllMl(fluids) })}</AppText>
          </>
        )}
      </Card>
      <DoctorFluidPanel patientId={id} target={fluidTarget} onChanged={load} />
      {(idwg.entries.length > 0 || idwg.currentDryWeightKg !== null) && <IdwgList monitor={idwg} />}
      <WeightCard patientId={id} editable={false} />
      <BloodPressureCard patientId={id} editable={false} />
      <GlucoseCard patientId={id} editable={false} />
      {intake?.progress.profiles.includes('stones') && <UrinePhCard patientId={id} editable={false} />}

      {/* Notes */}
      <AppText variant="heading">{t('doctor.notes')}</AppText>
      <Card className="gap-3">
        <AppText variant="caption">{t('doctor.notesHint')}</AppText>
        <TextField label={t('doctor.newNote')} value={note} onChangeText={setNote} multiline error={noteError ?? undefined} />
        <Button title={t('doctor.addNote')} loading={busy === 'note'} onPress={() => void addNote()} />
      </Card>
      {notes.map((n) => (
        <Card key={n.id} className="gap-1">
          <AppText>{n.text}</AppText>
          <AppText variant="caption">
            {n.author.fullName ?? t('doctor.doctorFallback')} · {formatDate(n.createdAt)}
          </AppText>
        </Card>
      ))}
    </Screen>
  );
}
