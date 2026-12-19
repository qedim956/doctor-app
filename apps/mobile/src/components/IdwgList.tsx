import { View } from 'react-native';
import type { IdwgMonitor } from '@clinic/api-client';
import { Disclaimer, RuleInfo } from './RuleInfo';
import { AppText, Badge, Card } from './ui';
import { tr } from '../i18n/translate';

/** IDWG and estimated UF rate per session with soft alerts for assessment (never a diagnosis). */
/** `showAlerts`: the doctor's view; the patient sees the values only. */
export function IdwgList({ monitor, showAlerts = true }: { monitor: IdwgMonitor; showAlerts?: boolean }) {
  return (
    <Card className="gap-2">
      <View className="flex-row items-start gap-2">
        <AppText variant="label" className="flex-1">
          {tr('idwg.title')}
        </AppText>
        <RuleInfo sources={[monitor.source, monitor.ufRate.source, monitor.aboveTargetWeight.source, ...(monitor.perDay ? [monitor.perDay.source] : []), ...(monitor.severe ? [monitor.severe.source] : [])]} />
      </View>
      <AppText variant="caption">
        {tr('idwg.dryWeight', {
          value: monitor.currentDryWeightKg !== null ? `${monitor.currentDryWeightKg} ${tr('units.kg')}` : tr('idwg.notRecorded'),
        })}
        {showAlerts ? tr('idwg.alerts', { percent: monitor.alertPercent, uf: monitor.ufRate.alertAboveMlPerHourPerKg }) : ''}
      </AppText>
      {showAlerts && monitor.aboveTargetWeight.alert && (
        <AppText variant="caption">{tr('idwg.aboveTarget', { kg: monitor.aboveTargetWeight.alertAboveKg })}</AppText>
      )}
      {monitor.entries.length === 0 && <AppText variant="caption">{tr('idwg.needTwo')}</AppText>}
      {[...monitor.entries].reverse().map((e) => (
        <View key={e.sessionDate} className="flex-row flex-wrap items-center justify-between gap-2">
          <AppText variant="caption">
            {e.previousSessionDate.slice(5)} → {e.sessionDate.slice(5)} ({tr('idwg.gapDays', { n: e.gapDays })})
          </AppText>
          <View className="flex-row items-center gap-2">
            <AppText className="font-semibold">
              {e.idwgKg === null ? tr('idwg.noPost') : `+${e.idwgKg} ${tr('units.kg')}`}
              {e.percentOfDryWeight !== null ? ` · ${e.percentOfDryWeight}%` : ''}
            </AppText>
            {showAlerts && e.severeAlert && monitor.severe ? (
              <Badge label={tr('idwg.severe', { percent: monitor.severe.alertPercent })} />
            ) : (
              showAlerts && e.alert && <Badge label={`≥${monitor.alertPercent}%`} />
            )}
          </View>
          {e.perDayKg != null && (
            <View className="w-full flex-row items-center justify-end gap-2">
              <AppText variant="caption">{tr('idwg.perDay', { kg: e.perDayKg })}</AppText>
              {showAlerts && e.perDayAlert && monitor.perDay && <Badge label={tr('idwg.perDayAlert', { kg: monitor.perDay.alertAtKg })} />}
            </View>
          )}
          {e.ufRateMlPerHourPerKg !== null && (
            <View className="w-full flex-row items-center justify-end gap-2">
              <AppText variant="caption">{tr('idwg.uf', { value: e.ufRateMlPerHourPerKg })}</AppText>
              {showAlerts && e.ufRateAlert && <Badge label={`UF >${monitor.ufRate.alertAboveMlPerHourPerKg}`} />}
            </View>
          )}
        </View>
      ))}
      {!showAlerts && monitor.entries.some((e) => e.alert || e.ufRateAlert || e.perDayAlert) && (
        <AppText variant="caption">{tr('idwg.talkToTeam')}</AppText>
      )}
      <Disclaimer />
    </Card>
  );
}
