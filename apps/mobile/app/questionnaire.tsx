import { useCallback, useEffect, useMemo, useState } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { router } from 'expo-router';
import {
  activeProfiles,
  type Answer,
  type Answers,
  checkAnswer,
  createLabSchema,
  evaluate,
  type Field,
  LAB_UNITS,
  progress as computeProgress,
  visiblePages,
} from '@clinic/domain';
import { ApiError, type QuestionnaireState } from '@clinic/api-client';
import { api } from '../src/lib/api';
import { usePatientId } from '../src/lib/auth/AuthProvider';
import { errorMessage } from '../src/lib/errors';
import {
  firstOpenPage,
  INTAKE_KEY,
  isRequired,
  isUnknown,
  pageAt,
  parseNumber,
  type Position,
  toggleOption,
  valueOf,
} from '../src/lib/questionnaire';
import {
  AppText,
  Button,
  Card,
  Chip,
  ErrorBanner,
  NoticeBanner,
  Screen,
  TextField,
} from '../src/components/ui';
import { useTheme } from '../src/theme/useTheme';
import { useI18n } from '../src/i18n/I18nProvider';
import { txt } from '../src/i18n/translate';

type LabDraft = { value: string; unit: string; takenAt: string };

function todayIso() {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export default function QuestionnaireScreen() {
  const { t } = useI18n();
  const patientId = usePatientId();
  const { colors } = useTheme();
  const [state, setState] = useState<QuestionnaireState | null>(null);
  const [answers, setAnswers] = useState<Answers>({});
  const [texts, setTexts] = useState<Record<string, string>>({});
  const [labDrafts, setLabDrafts] = useState<Record<string, LabDraft>>({});
  const [cursor, setCursor] = useState<Position | null>(null);
  const [finished, setFinished] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const apply = useCallback((next: QuestionnaireState, moveTo?: Position | null) => {
    setState(next);
    setAnswers(next.answers);
    setTexts(
      Object.fromEntries(
        Object.entries(next.answers).flatMap(([k, a]) => {
          const v = valueOf(a);
          return typeof v === 'number' || typeof v === 'string' ? [[k, String(v).replace('.', ',')]] : [];
        }),
      ),
    );
    setLabDrafts({});
    if (moveTo !== undefined) setCursor(moveTo);
  }, []);

  const load = useCallback(async () => {
    try {
      const s = await api.questionnaires.get(patientId, INTAKE_KEY);
      const has = (k: string) => s.answers[k] !== undefined || s.known[k] !== undefined;
      apply(s, firstOpenPage(s.pages, has));
      setError(null);
    } catch (e) {
      setError(errorMessage(e));
    }
  }, [apply, patientId]);

  useEffect(() => {
    void load();
  }, [load]);

  // Pages and progress follow the local answers live (same engine as the server).
  const view = useMemo(() => {
    if (!state) return null;
    const { definition, known } = state;
    const pages = visiblePages(definition, answers, known);
    const profiles = new Set(activeProfiles(definition, answers, known));
    const required = new Set(
      definition.fields
        .filter((f) => f.requiredWhen && evaluate(f.requiredWhen, answers, known, profiles))
        .map((f) => f.key),
    );
    return { pages, required, progress: computeProgress(definition, answers, known) };
  }, [state, answers]);

  if (!state || !view) {
    return (
      <Screen>
        {error ? <ErrorBanner message={error} /> : <ActivityIndicator color={colors.primary} />}
      </Screen>
    );
  }

  const index = pageAt(view.pages, cursor);
  const page = view.pages[index];
  const { progress } = view;
  const percent = progress.total === 0 ? 0 : Math.round((progress.answered / progress.total) * 100);

  const setAnswer = (key: string, answer: Answer | undefined) => {
    setAnswers((prev) => {
      const next = { ...prev };
      if (answer === undefined) delete next[key];
      else next[key] = answer;
      return next;
    });
    setFieldErrors((prev) => ({ ...prev, [key]: '' }));
  };

  /** Validate the page, store labs, save changed answers, go to the next page. */
  const savePage = async () => {
    if (!page) return;
    const errors: Record<string, string> = {};
    const labsToCreate: Array<{ field: Field; input: ReturnType<typeof createLabSchema.parse> }> = [];
    const changed: Answers = {};

    for (const f of page.fields) {
      const answer = answers[f.key];
      const draft = labDrafts[f.key];
      if (f.kind === 'lab' && draft && draft.value.trim() !== '') {
        const parsed = createLabSchema.safeParse({
          type: f.labType,
          value: parseNumber(draft.value) ?? NaN,
          unit: draft.unit,
          takenAt: draft.takenAt,
        });
        if (parsed.success) labsToCreate.push({ field: f, input: parsed.data });
        else errors[f.key] = parsed.error.issues.map((i) => txt(i.message)).join('\n');
        continue;
      }
      if (f.kind === 'number' && (texts[f.key] ?? '').trim() !== '' && answer === undefined) {
        errors[f.key] = t('questionnaire.enterNumber');
        continue;
      }
      if (answer === undefined) {
        if (isRequired(f, view.required)) {
          errors[f.key] = t(f.allowUnknown ? 'questionnaire.answerOrUnknown' : 'questionnaire.answerRequired');
        }
        continue;
      }
      const problem = checkAnswer(f, answer);
      if (problem) errors[f.key] = problem;
      else if (JSON.stringify(state.answers[f.key]) !== JSON.stringify(answer)) changed[f.key] = answer;
    }

    setFieldErrors(errors);
    if (Object.values(errors).some(Boolean)) return;

    setSaving(true);
    setError(null);
    try {
      for (const { input } of labsToCreate) await api.labs.create(patientId, input);
      const next =
        Object.keys(changed).length > 0
          ? await api.questionnaires.save(patientId, INTAKE_KEY, { versionId: state.version.id, answers: changed })
          : await api.questionnaires.get(patientId, INTAKE_KEY);

      const current = page.position.module * 1000 + page.position.page;
      const following = next.pages.find((p) => p.position.module * 1000 + p.position.page > current);
      apply(next, following ? following.position : page.position);
      if (!following) setFinished(true);
    } catch (e) {
      if (e instanceof ApiError && e.code === 'QUESTIONNAIRE_VERSION_CHANGED') {
        setError(txt(e.message));
        await load();
      } else if (e instanceof ApiError && e.fieldErrors.length > 0) {
        setFieldErrors(Object.fromEntries(e.fieldErrors.map((f) => [f.field, txt(f.message)])));
      } else {
        setError(errorMessage(e));
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <Screen>
      {state.version.status === 'draft' && (
        <NoticeBanner message={t('questionnaire.draft')} />
      )}

      <View className="gap-1.5">
        <AppText variant="caption">
          {progress.answered} / {progress.total} sual · {percent}%
        </AppText>
        <View className="h-2 overflow-hidden rounded-full bg-primary-soft">
          <View className="h-2 rounded-full bg-primary" style={{ width: `${percent}%` }} />
        </View>
      </View>

      {progress.stops.map((s) => (
        <NoticeBanner key={s.key} message={s.message} />
      ))}
      {error && <ErrorBanner message={error} />}

      {finished ? (
        <Card className="gap-3">
          <AppText variant="heading">
            {t(progress.complete ? 'questionnaire.complete' : 'questionnaire.incomplete')}
          </AppText>
          <AppText>
            {progress.complete
              ? t('questionnaire.savedDoctorSees')
              : progress.stops.length > 0
                ? t('questionnaire.stopped')
                : t('questionnaire.missing', { n: progress.requiredMissing.length })}
          </AppText>
          {!progress.complete && progress.stops.length === 0 && (
            <Button
              title={t('questionnaire.backToMissing')}
              onPress={() => {
                setFinished(false);
                setCursor(firstOpenPage(view.pages, (k) => answers[k] !== undefined));
              }}
            />
          )}
          <Button title={t('questionnaire.backHome')} variant="secondary" onPress={() => router.back()} />
        </Card>
      ) : page ? (
        <>
          <View className="gap-0.5">
            <AppText variant="label">{page.moduleTitle}</AppText>
            {page.title && <AppText variant="heading">{page.title}</AppText>}
          </View>

          {page.fields.map((f) => (
            <Card key={f.key} className="gap-3">
              <FieldInput
                field={f}
                required={isRequired(f, view.required)}
                answer={answers[f.key]}
                text={texts[f.key] ?? ''}
                labDraft={labDrafts[f.key]}
                error={fieldErrors[f.key]}
                onAnswer={(a) => setAnswer(f.key, a)}
                onText={(t) => setTexts((prev) => ({ ...prev, [f.key]: t }))}
                onLabDraft={(d) => {
                  setLabDrafts((prev) => ({ ...prev, [f.key]: d }));
                  if (isUnknown(answers[f.key])) setAnswer(f.key, undefined);
                }}
              />
            </Card>
          ))}

          <View className="flex-row gap-3">
            {index > 0 && (
              <View className="flex-1">
                <Button
                  title={t('questionnaire.back')}
                  variant="secondary"
                  disabled={saving}
                  onPress={() => setCursor(view.pages[index - 1]?.position ?? null)}
                />
              </View>
            )}
            <View className="flex-1">
              <Button
                title={t(index === view.pages.length - 1 ? 'questionnaire.finish' : 'questionnaire.next')}
                loading={saving}
                onPress={() => void savePage()}
              />
            </View>
          </View>
        </>
      ) : null}
    </Screen>
  );
}

type FieldInputProps = {
  field: Field;
  required: boolean;
  answer: Answer | undefined;
  text: string;
  labDraft: LabDraft | undefined;
  error: string | undefined;
  onAnswer: (a: Answer | undefined) => void;
  onText: (t: string) => void;
  onLabDraft: (d: LabDraft) => void;
};

function FieldInput({ field, required, answer, text, labDraft, error, onAnswer, onText, onLabDraft }: FieldInputProps) {
  const { t } = useI18n();
  const unknown = isUnknown(answer);
  const value = valueOf(answer);
  const label = `${field.label}${required ? ' *' : ''}`;

  const unknownChip = field.allowUnknown && (
    <View className="flex-row">
      <Chip
        label={t('common.unknown')}
        selected={unknown}
        onPress={() => {
          onText('');
          onAnswer(unknown ? undefined : { unknown: true });
        }}
      />
    </View>
  );

  const header = (
    <View className="gap-0.5">
      <AppText className="font-semibold">{label}</AppText>
      {field.help && <AppText variant="caption">{field.help}</AppText>}
    </View>
  );

  const errorText = error ? <AppText className="text-sm text-danger">{error}</AppText> : null;

  switch (field.kind) {
    case 'single_choice':
    case 'multi_choice': {
      const selected = Array.isArray(value) ? value : typeof value === 'string' ? [value] : [];
      return (
        <>
          {header}
          <View className="flex-row flex-wrap gap-2">
            {field.options.map((o) => (
              <Chip
                key={o.value}
                label={o.label}
                selected={selected.includes(o.value)}
                onPress={() => {
                  if (field.kind === 'single_choice') return onAnswer({ value: o.value });
                  const next = toggleOption(field, selected, o.value);
                  onAnswer(next.length > 0 ? { value: next } : undefined);
                }}
              />
            ))}
          </View>
          {unknownChip}
          {errorText}
        </>
      );
    }
    case 'yes_no':
      return (
        <>
          {header}
          <View className="flex-row flex-wrap gap-2">
            <Chip label={t('common.yes')} selected={value === true} onPress={() => onAnswer({ value: true })} />
            <Chip label={t('common.no')} selected={value === false} onPress={() => onAnswer({ value: false })} />
          </View>
          {unknownChip}
          {errorText}
        </>
      );
    case 'number':
    case 'text':
    case 'date':
      return (
        <>
          <TextField
            label={`${label}${field.kind === 'number' && field.unit ? ` (${field.unit})` : ''}`}
            value={unknown ? '' : text}
            placeholder={field.kind === 'date' ? '2026-01-31' : undefined}
            keyboardType={field.kind === 'number' ? 'decimal-pad' : 'default'}
            multiline={field.kind === 'text'}
            autoCapitalize={field.kind === 'text' ? 'sentences' : 'none'}
            onChangeText={(t) => {
              onText(t);
              if (t.trim() === '') return onAnswer(undefined);
              if (field.kind === 'number') {
                const n = parseNumber(t);
                return onAnswer(n === null ? undefined : { value: n });
              }
              onAnswer({ value: field.kind === 'text' ? t : t.trim() });
            }}
          />
          {field.help && <AppText variant="caption">{field.help}</AppText>}
          {unknownChip}
          {errorText}
        </>
      );
    case 'lab': {
      const units = Object.keys(LAB_UNITS[field.labType].factors);
      const draft = labDraft ?? { value: '', unit: LAB_UNITS[field.labType].canonical, takenAt: todayIso() };
      const approximate = typeof value === 'string';
      const options = field.approximateOptions ?? [];
      return (
        <>
          {options.length > 0 && (
            <>
              <AppText variant="caption">{t('questionnaire.approxHint')}</AppText>
              <View className="flex-row flex-wrap gap-2">
                {options.map((o) => (
                  <Chip
                    key={o.value}
                    label={o.label}
                    selected={value === o.value}
                    onPress={() => onAnswer(value === o.value ? undefined : { value: o.value })}
                  />
                ))}
              </View>
              <AppText variant="caption">{t('questionnaire.orExact')}</AppText>
            </>
          )}
          {approximate && <AppText variant="caption">{t('questionnaire.approxSaved')}</AppText>}
          <TextField
            label={label}
            value={draft.value}
            keyboardType="decimal-pad"
            placeholder={t('labs.valuePlaceholder')}
            onChangeText={(t) => {
              onLabDraft({ ...draft, value: t });
              if (approximate && t.trim() !== '') onAnswer(undefined); // exact replaces approximate
            }}
          />
          <View className="flex-row flex-wrap gap-2">
            {units.map((u) => (
              <Chip key={u} label={u} selected={draft.unit === u} onPress={() => onLabDraft({ ...draft, unit: u })} />
            ))}
          </View>
          <TextField
            label={t('labs.takenAt')}
            value={draft.takenAt}
            placeholder="2026-01-31"
            autoCapitalize="none"
            onChangeText={(t) => onLabDraft({ ...draft, takenAt: t })}
          />
          <AppText variant="caption">{t('questionnaire.labAlsoSaved')}</AppText>
          {unknownChip}
          {errorText}
        </>
      );
    }
    case 'system':
      return null;
  }
}
