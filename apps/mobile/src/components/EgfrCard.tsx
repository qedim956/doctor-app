import type { Egfr } from '@clinic/api-client';
import { AppText, Card } from './ui';

export function EgfrCard({ egfr }: { egfr: Egfr | null }) {
  if (!egfr) {
    return (
      <Card tone="primary">
        <AppText variant="label">Böyrək filtrasiyası (eGFR)</AppText>
        <AppText variant="caption">
          Hesablanmayıb: kreatinin analizi lazımdır (xəstə 18 yaşdan kiçikdirsə, bu formula tətbiq olunmur).
        </AppText>
      </Card>
    );
  }

  return (
    <Card tone="primary">
      <AppText variant="label">Böyrək filtrasiyası (eGFR)</AppText>
      <AppText variant="value">
        {egfr.value}{' '}
        <AppText variant="caption">mL/dəq/1.73 m²</AppText>
      </AppText>
      <AppText variant="caption">
        {egfr.formula} · {egfr.takenAt.slice(0, 10)} tarixli kreatinin əsasında
      </AppText>
    </Card>
  );
}
