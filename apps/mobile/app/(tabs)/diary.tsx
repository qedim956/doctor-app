import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Switch, View } from 'react-native';
import { FoodDiaryDay } from '../../src/components/FoodDiaryDay';
import { DiaryAssessmentCard, useMonitoring } from '../../src/components/MonitoringCards';
import { AppText, Card, Screen } from '../../src/components/ui';
import { usePatientId } from '../../src/lib/auth/AuthProvider';
import {
  type DiaryReminderState,
  diaryRemindersEnabled,
  reminderTimeLabel,
  setDiaryRemindersEnabled,
  syncDiaryReminders,
} from '../../src/lib/diary-reminders';
import { useI18n } from '../../src/i18n/I18nProvider';

/** Food diary tab (CLAUDE.md §12). */
export default function DiaryScreen() {
  const { t } = useI18n();
  const patientId = usePatientId();
  const monitoring = useMonitoring(patientId);
  const [reminders, setReminders] = useState<DiaryReminderState | null>(null);
  const [remindersOn, setRemindersOn] = useState(true);

  useEffect(() => {
    void diaryRemindersEnabled().then(setRemindersOn);
  }, []);

  useEffect(() => {
    if (!monitoring.data) return;
    void syncDiaryReminders(monitoring.data)
      .then(setReminders)
      .catch((e: unknown) => {
        console.warn('[diary-reminders]', e);
        setReminders('unavailable');
      });
  }, [monitoring.data, remindersOn]);

  const toggle = async (on: boolean) => {
    await setDiaryRemindersEnabled(on); // persist first: the sync effect reads the stored value
    setRemindersOn(on);
  };

  // Shown while the 3-day record applies (also once complete, so the setting stays reachable).
  const showToggle = reminders !== null && reminders !== 'not_applicable';

  return (
    <Screen>
      {monitoring.data && <DiaryAssessmentCard data={monitoring.data} />}
      {monitoring.data?.diary.status === 'not_applicable' && (
        <Card className="gap-2">
          <AppText variant="caption">
            {t('diary.notApplicable')}
          </AppText>
          <Pressable onPress={() => router.push('/questionnaire')} accessibilityRole="link">
            <AppText className="font-semibold text-primary">{t('diary.toQuestionnaire')}</AppText>
          </Pressable>
        </Card>
      )}
      {showToggle && (
        <Card className="flex-row items-center justify-between gap-3">
          <View className="flex-1">
            <AppText className="font-semibold">{t('diary.reminders')}</AppText>
            <AppText variant="caption">
              {reminders === 'permission_denied'
                ? t('diary.permissionDenied')
                : reminders === 'unavailable'
                  ? t('diary.unavailable')
                  : t('diary.remindersHint', { time: reminderTimeLabel })}
            </AppText>
          </View>
          <Switch value={remindersOn} onValueChange={(on) => void toggle(on)} />
        </Card>
      )}
      <FoodDiaryDay patientId={patientId} editable onAdd={(date) => router.push({ pathname: '/diary-add', params: { date } })} />
    </Screen>
  );
}
