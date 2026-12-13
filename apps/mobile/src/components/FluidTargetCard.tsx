import { View } from 'react-native';
import type { FluidRecommendation } from '@clinic/domain';
import type { FluidTarget } from '@clinic/api-client';
import { Disclaimer, RuleInfo } from './RuleInfo';
import { AppText, Card } from './ui';
import { type MessageKey, intlTag, tr } from '../i18n/translate';

/** Text when there is no number: never a guessed value (CLAUDE.md §7). */
const NO_TARGET_TEXT: Record<string, MessageKey> = {
  no_rule: 'fluidTarget.noRule',
  requires_clinician_review: 'fluidTarget.review',
  out_of_scope: 'fluidTarget.outOfScope',
  conflicting_data: 'fluidTarget.conflicting',
  blocked: 'fluidTarget.blocked',
};

const litres = (ml: number) => `${(ml / 1000).toLocaleString(intlTag(), { maximumFractionDigits: 1 })} ${tr('units.l')}`;

function describe(r: FluidRecommendation): string {
  const range = r.upperMl ? `${litres(r.ml)}–${litres(r.upperMl)}` : `${r.ml} ${tr('units.ml')}`;
  if (r.parameter === 'urine_volume') return tr('fluidTarget.urineGoal', { range });
  return tr(r.kind === 'minimum' ? 'fluidTarget.minPerDay' : 'fluidTarget.maxPerDay', { range });
}

/**
 * Daily fluid card. Shows the clinician's prescription or the guideline recommendations with
 * their source; progress only against a real intake number. The app never calculates a fluid limit.
 */
export function FluidTargetCard({ target, totalMl }: { target: FluidTarget; totalMl: number }) {
  const { resolution, intakeTarget } = target;

  const progress = intakeTarget && (
    <>
      <View className="h-2 overflow-hidden rounded-full bg-primary-soft">
        <View
          className={`h-2 rounded-full ${intakeTarget.kind === 'maximum' && totalMl > intakeTarget.ml ? 'bg-danger' : 'bg-primary'}`}
          style={{ width: `${Math.min(100, Math.round((totalMl / intakeTarget.ml) * 100))}%` }}
        />
      </View>
      <AppText>
        {intakeTarget.kind === 'minimum'
          ? totalMl < intakeTarget.ml
            ? tr('fluidTarget.toTarget', { ml: intakeTarget.ml - totalMl })
            : tr('fluidTarget.reached')
          : totalMl <= intakeTarget.ml
            ? tr('fluidTarget.toLimit', { ml: intakeTarget.ml - totalMl })
            : tr('fluidTarget.over', { ml: totalMl - intakeTarget.ml })}
      </AppText>
    </>
  );

  if (resolution.status === 'prescribed') {
    const p = resolution.prescription;
    return (
      <Card className="gap-2">
        <AppText variant="label">{tr('fluidTarget.prescription')}</AppText>
        <AppText variant="heading">
          {tr(p.kind === 'minimum' ? 'fluidTarget.prescribedMin' : 'fluidTarget.prescribedMax', { ml: p.ml })}
        </AppText>
        {progress}
        <Disclaimer />
      </Card>
    );
  }

  if (resolution.status === 'guideline') {
    return (
      <Card className="gap-2">
        <AppText variant="label">{tr('fluidTarget.daily')}</AppText>
        {resolution.recommendations.map((r) => (
          <View key={r.ruleId} className="gap-1">
            <View className="flex-row items-start gap-2">
              <AppText className="flex-1 font-semibold">{describe(r)}</AppText>
              <RuleInfo sources={[r.source]} />
            </View>
            {r.guidance && <AppText variant="caption">{r.guidance}</AppText>}
            {target.ruleset.status === 'draft' && <AppText variant="caption">{tr('fluidTarget.draft')}</AppText>}
          </View>
        ))}
        {progress}
        <Disclaimer />
      </Card>
    );
  }

  if (resolution.status === 'monitoring') {
    // Hemodialysis without a prescription: no number, intake is tracked.
    return (
      <Card className="gap-2">
        <View className="flex-row items-start gap-2">
          <AppText variant="label" className="flex-1">
            {tr('fluidTarget.monitoring')}
          </AppText>
          <RuleInfo sources={[resolution.source]} />
        </View>
        <AppText>{resolution.note}</AppText>
        <AppText variant="caption">{tr('fluidTarget.today', { ml: totalMl })}</AppText>
        <Disclaimer />
      </Card>
    );
  }

  if (resolution.status === 'incomplete_data') {
    const needsStage = resolution.missing.some((m) => m.input === 'ckd_stage');
    return (
      <Card>
        <AppText variant="label">{tr('fluidTarget.daily')}</AppText>
        <AppText>
          {needsStage
            ? tr('fluidTarget.needStage')
            : tr('fluidTarget.needDiagnoses')}
        </AppText>
      </Card>
    );
  }

  return (
    <Card>
      <AppText variant="label">{tr('fluidTarget.daily')}</AppText>
      <AppText>{tr(NO_TARGET_TEXT[resolution.status] ?? 'fluidTarget.blocked')}</AppText>
    </Card>
  );
}
