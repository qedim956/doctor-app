import { View } from 'react-native';
import type { FluidRecommendation } from '@clinic/domain';
import type { FluidTarget } from '@clinic/api-client';
import { Disclaimer, RuleInfo } from './RuleInfo';
import { AppText, Card } from './ui';

/** Text when there is no number: never a guessed value (CLAUDE.md §7). */
const NO_TARGET_TEXT: Record<string, string> = {
  no_rule: 'Sizin üçün maye hədəfi müəyyən olunmayıb. Həkiminizin tövsiyəsinə əməl edin.',
  requires_clinician_review: 'Sizin üçün gündəlik maye miqdarını həkiminiz təyin etməlidir.',
  out_of_scope: 'Sizin vəziyyətiniz üçün tətbiq maye hədəfi hesablamır. Həkiminizə müraciət edin.',
  conflicting_data: 'Məlumatlarınızda uyğunsuzluq var. Həkiminizə müraciət edin.',
  blocked: 'Maye hədəfi hələ aktiv deyil.',
};

const litres = (ml: number) => `${(ml / 1000).toLocaleString('az-AZ', { maximumFractionDigits: 1 })} L`;

function describe(r: FluidRecommendation): string {
  const range = r.upperMl ? `${litres(r.ml)}–${litres(r.upperMl)}` : `${r.ml} ml`;
  if (r.parameter === 'urine_volume') return `Məqsəd: gündə ən azı ${range} sidik`;
  return r.kind === 'minimum' ? `Gündə ən azı ${range} maye` : `Gündə ən çox ${range} maye`;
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
            ? `Hədəfə ${intakeTarget.ml - totalMl} ml qalıb`
            : 'Bugünkü hədəfə çatdınız 👍'
          : totalMl <= intakeTarget.ml
            ? `Həddə ${intakeTarget.ml - totalMl} ml qalıb`
            : `Bugünkü həddi ${totalMl - intakeTarget.ml} ml keçmisiniz. Daha içməyin.`}
      </AppText>
    </>
  );

  if (resolution.status === 'prescribed') {
    const p = resolution.prescription;
    return (
      <Card className="gap-2">
        <AppText variant="label">Həkiminizin təyinatı</AppText>
        <AppText variant="heading">
          {p.kind === 'minimum' ? 'Gündə ən azı' : 'Gündə ən çox'} {p.ml} ml
        </AppText>
        {progress}
        <Disclaimer />
      </Card>
    );
  }

  if (resolution.status === 'guideline') {
    return (
      <Card className="gap-2">
        <AppText variant="label">Günlük maye</AppText>
        {resolution.recommendations.map((r) => (
          <View key={r.ruleId} className="gap-1">
            <View className="flex-row items-start gap-2">
              <AppText className="flex-1 font-semibold">{describe(r)}</AppText>
              <RuleInfo sources={[r.source]} />
            </View>
            {r.guidance && <AppText variant="caption">{r.guidance}</AppText>}
            {target.ruleset.status === 'draft' && <AppText variant="caption">Qaralama, həkim təsdiqi gözlənilir</AppText>}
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
            Günlük maye: izləmə
          </AppText>
          <RuleInfo sources={[resolution.source]} />
        </View>
        <AppText>{resolution.note}</AppText>
        <AppText variant="caption">Bu gün: {totalMl} ml</AppText>
        <Disclaimer />
      </Card>
    );
  }

  if (resolution.status === 'incomplete_data') {
    const needsStage = resolution.missing.some((m) => m.input === 'ckd_stage');
    return (
      <Card>
        <AppText variant="label">Günlük maye</AppText>
        <AppText>
          {needsStage
            ? 'Anketdə böyrək xəstəliyinin mərhələsini qeyd edin.'
            : 'Maye hədəfi üçün əvvəlcə anketdə diaqnozlarınızı qeyd edin.'}
        </AppText>
      </Card>
    );
  }

  return (
    <Card>
      <AppText variant="label">Günlük maye</AppText>
      <AppText>{NO_TARGET_TEXT[resolution.status] ?? NO_TARGET_TEXT.blocked}</AppText>
    </Card>
  );
}
