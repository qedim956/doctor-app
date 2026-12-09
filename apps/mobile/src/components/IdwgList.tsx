import { View } from 'react-native';
import type { IdwgMonitor } from '@clinic/api-client';
import { Disclaimer, RuleInfo } from './RuleInfo';
import { AppText, Badge, Card } from './ui';

/** IDWG and estimated UF rate per session with soft alerts for assessment (never a diagnosis). */
/** `showAlerts`: the doctor's view; the patient sees the values only. */
export function IdwgList({ monitor, showAlerts = true }: { monitor: IdwgMonitor; showAlerts?: boolean }) {
  return (
    <Card className="gap-2">
      <View className="flex-row items-start gap-2">
        <AppText variant="label" className="flex-1">
          Dializlər arası çəki artımı (IDWG)
        </AppText>
        <RuleInfo sources={[monitor.source, monitor.ufRate.source, monitor.aboveTargetWeight.source]} />
      </View>
      <AppText variant="caption">
        Quru çəki: {monitor.currentDryWeightKg !== null ? `${monitor.currentDryWeightKg} kq` : 'qeyd olunmayıb'}
        {showAlerts ? ` · xəbərdarlıq: IDWG ≥ ${monitor.alertPercent}%, UF > ${monitor.ufRate.alertAboveMlPerHourPerKg} ml/saat/kq` : ''}
      </AppText>
      {showAlerts && monitor.aboveTargetWeight.alert && (
        <AppText variant="caption">Son seanslarda çəki quru çəkidən {monitor.aboveTargetWeight.alertAboveKg} kq-dan çox yuxarıdır: qiymətləndirin.</AppText>
      )}
      {monitor.entries.length === 0 && <AppText variant="caption">Hesablamaq üçün ən azı iki seans lazımdır.</AppText>}
      {[...monitor.entries].reverse().map((e) => (
        <View key={e.sessionDate} className="flex-row flex-wrap items-center justify-between gap-2">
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
          {e.ufRateMlPerHourPerKg !== null && (
            <View className="w-full flex-row items-center justify-end gap-2">
              <AppText variant="caption">UF təxmini: {e.ufRateMlPerHourPerKg} ml/saat/kq</AppText>
              {showAlerts && e.ufRateAlert && <Badge label={`UF >${monitor.ufRate.alertAboveMlPerHourPerKg}`} />}
            </View>
          )}
        </View>
      ))}
      {!showAlerts && monitor.entries.some((e) => e.alert || e.ufRateAlert) && (
        <AppText variant="caption">Çəki artımınız barədə dializ komandanızla danışın.</AppText>
      )}
      <Disclaimer />
    </Card>
  );
}
