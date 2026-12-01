import { View } from 'react-native';
import type { FluidRecommendation } from '@clinic/domain';
import type { FluidTarget } from '@clinic/api-client';
import { AppText, Card } from './ui';

/** Text when there is no number: never a guessed value (CLAUDE.md §7). */
const NO_TARGET_TEXT: Record<string, string> = {
  no_rule: 'Sizin üçün maye hədəfi müəyyən olunmayıb. Həkiminizin tövsiyəsinə əməl edin.',
  requires_clinician_review:
    'Xəstəliklərinizin maye tövsiyələri bir-birinə ziddir (biri "çox için", digəri "az için" deyir). Gündəlik miqdarı həkiminiz təyin etməlidir.',
  out_of_scope: 'Sizin vəziyyətiniz üçün tətbiq maye hədəfi hesablamır. Həkiminizə müraciət edin.',
  conflicting_data: 'Məlumatlarınızda uyğunsuzluq var. Həkiminizə müraciət edin.',
  blocked: 'Maye hədəfi hələ aktiv deyil.',
};

const litres = (ml: number) => `${(ml / 1000).toLocaleString('az-AZ', { maximumFractionDigits: 1 })} L`;

function describe(r: FluidRecommendation): string {
  const range = r.upperMl ? `${litres(r.ml)}–${litres(r.upperMl)}` : `${r.ml} ml`;
  if (r.parameter === 'urine_volume') return `Məqsəd: gündə ən azı ${range} sidik`;
  return r.kind === 'minimum' ? `Gündə ən azı ${range} maye` : `Gündə ən çox ${range} maye (başlanğıc təxmini hədd)`;
}

/**
 * Daily fluid card. Shows the doctor's prescription or the guideline recommendations with
 * their source; progress only against a real intake number (prescription or calculation).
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
      </Card>
    );
  }

  if (resolution.status === 'guideline') {
    return (
      <Card className="gap-2">
        <AppText variant="label">Günlük maye</AppText>
        {resolution.recommendations.map((r) => (
          <View key={r.ruleId} className="gap-1">
            <AppText className="font-semibold">{describe(r)}</AppText>
            {r.basis && <AppText variant="caption">Hesablama: {r.basis}</AppText>}
            {r.guidance && <AppText variant="caption">{r.guidance}</AppText>}
            <AppText variant="caption">
              Mənbə: {r.source.guideline} {r.source.version}
              {target.ruleset.status === 'draft' ? ' · qaralama, həkim təsdiqi gözlənilir' : ''}
            </AppText>
          </View>
        ))}
        {progress}
      </Card>
    );
  }

  if (resolution.status === 'incomplete_data') {
    const needsUrine = resolution.missing.some((m) => m.input === 'residual_urine');
    return (
      <Card>
        <AppText variant="label">Günlük maye</AppText>
        <AppText>
          {needsUrine
            ? 'Maye həddini hesablamaq üçün son 3 ayda ölçülmüş 24 saatlıq sidik miqdarını "Dializ" bölməsində qeyd edin.'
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
