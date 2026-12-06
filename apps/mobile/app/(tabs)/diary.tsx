import { router } from 'expo-router';
import { FoodDiaryDay } from '../../src/components/FoodDiaryDay';
import { DiaryAssessmentCard, useMonitoring } from '../../src/components/MonitoringCards';
import { Screen } from '../../src/components/ui';
import { usePatientId } from '../../src/lib/auth/AuthProvider';

/** Food diary tab (CLAUDE.md §12). */
export default function DiaryScreen() {
  const patientId = usePatientId();
  const monitoring = useMonitoring(patientId);
  return (
    <Screen>
      {monitoring.data && <DiaryAssessmentCard data={monitoring.data} />}
      <FoodDiaryDay patientId={patientId} editable onAdd={(date) => router.push({ pathname: '/diary-add', params: { date } })} />
    </Screen>
  );
}
