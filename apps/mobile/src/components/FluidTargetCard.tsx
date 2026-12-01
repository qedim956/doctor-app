import { View } from 'react-native';
import type { FluidTarget } from '@clinic/api-client';
import { AppText, Card } from './ui';

/** Text per status when there is no number: never a guessed value (CLAUDE.md §7). */
const NO_TARGET_TEXT: Record<Exclude<FluidTarget['status'], 'ready'>, string> = {
  no_rule: 'Sizin üçün maye həddi təyin olunmayıb. Həkiminizin tövsiyəsinə əməl edin.',
  requires_clinician_review: 'Bir neçə xəstəliyiniz olduğu üçün maye həddini həkim müəyyən etməlidir.',
  incomplete_data: 'Maye hədəfi üçün əvvəlcə anketdə diaqnozlarınızı qeyd edin.',
  out_of_scope: 'Sizin vəziyyətiniz üçün tətbiq maye hədəfi hesablamır. Həkiminizə müraciət edin.',
  conflicting_data: 'Məlumatlarınızda uyğunsuzluq var. Həkiminizə müraciət edin.',
  blocked: 'Maye hədəfi hələ aktiv deyil.',
};

/**
 * The daily target with progress. `minimum` (e.g. kidney stones): drink at least this
 * much. `maximum`: do not go over. The source is always shown.
 */
export function FluidTargetCard({ target, totalMl }: { target: FluidTarget; totalMl: number }) {
  if (target.status !== 'ready' || !target.target) {
    return (
      <Card>
        <AppText variant="label">Günlük maye hədəfi</AppText>
        <AppText>{NO_TARGET_TEXT[target.status === 'ready' ? 'blocked' : target.status]}</AppText>
      </Card>
    );
  }

  const { kind, ml, source } = target.target;
  const percent = Math.min(100, Math.round((totalMl / ml) * 100));
  const left = ml - totalMl;
  const message =
    kind === 'minimum'
      ? left > 0
        ? `Hədəfə ${left} ml qalıb`
        : 'Bugünkü hədəfə çatdınız 👍'
      : left > 0
        ? `Həddə ${left} ml qalıb`
        : `Bugünkü həddi ${-left} ml keçmisiniz`;

  return (
    <Card className="gap-2">
      <AppText variant="label">{kind === 'minimum' ? 'Günlük hədəf: ən azı' : 'Günlük hədd: ən çox'}</AppText>
      <AppText variant="heading">{ml} ml</AppText>
      <View className="h-2 overflow-hidden rounded-full bg-primary-soft">
        <View
          className={`h-2 rounded-full ${kind === 'maximum' && left < 0 ? 'bg-danger' : 'bg-primary'}`}
          style={{ width: `${percent}%` }}
        />
      </View>
      <AppText>{message}</AppText>
      <AppText variant="caption">
        Mənbə: {source.guideline} {source.version}
        {target.ruleset.status === 'draft' ? ' · qaralama, həkim təsdiqi gözlənilir' : ''}
      </AppText>
    </Card>
  );
}
