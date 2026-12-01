import { View } from 'react-native';
import type { IdwgMonitor } from '@clinic/api-client';
import { AppText, Badge, Card } from './ui';

/** IDWG per session with the ≥ X % monitoring alert (not a diagnosis). */
/** `showAlerts`: the doctor's view; the patient sees the values only. */
export function IdwgList({ monitor, showAlerts = true }: { monitor: IdwgMonitor; showAlerts?: boolean }) {
  return (
    <Card className="gap-2">
      <AppText variant="label">Dializlər arası çəki artımı (IDWG)</AppText>
      <AppText variant="caption">
        Quru çəki: {monitor.currentDryWeightKg !== null ? `${monitor.currentDryWeightKg} kq` : 'qeyd olunmayıb'}
        {showAlerts ? ` · xəbərdarlıq həddi ${monitor.alertPercent}% (${monitor.source.guideline} ${monitor.source.version})` : ''}
      </AppText>
      {monitor.entries.length === 0 && <AppText variant="caption">Hesablamaq üçün ən azı iki seans lazımdır.</AppText>}
      {[...monitor.entries].reverse().map((e) => (
        <View key={e.sessionDate} className="flex-row items-center justify-between gap-2">
          <AppText variant="caption">
            {e.previousSessionDate.slice(5)} → {e.sessionDate.slice(5)} ({e.gapDays} gün)
          </AppText>
          <View className="flex-row items-center gap-2">
            <AppText className="font-semibold">
              {e.idwgKg === null ? 'seans sonrası çəki yoxdur' : `+${e.idwgKg} kq`}
              {e.percentOfDryWeight !== null ? ` · ${e.percentOfDryWeight}%` : ''}
            </AppText>
            {showAlerts && e.alert && <Badge label={`≥${monitor.alertPercent}%`} />}
          </View>
        </View>
      ))}
    </Card>
  );
}
