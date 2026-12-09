'use client';

import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n/client';
import { decideRequestAction } from './actions';

/** Accept gives the doctor access to the patient's data; decline gives nothing. */
export function RequestButtons({ id, name }: { id: string; name: string }) {
  const [isPending, startTransition] = useTransition();
  const { t } = useI18n();

  const decide = (decision: 'accept' | 'decline') => {
    const question =
      decision === 'accept' ? t('requests.confirmAccept', { name }) : t('requests.confirmDecline', { name });
    if (!confirm(question)) return;
    startTransition(async () => {
      const result = await decideRequestAction(id, decision); // refreshes the page on success
      if (!result.ok) alert(result.message);
    });
  };

  return (
    <div className="flex gap-2">
      <Button size="sm" onClick={() => decide('accept')} disabled={isPending}>
        {t('requests.accept')}
      </Button>
      <Button size="sm" variant="ghost" onClick={() => decide('decline')} disabled={isPending}>
        {t('requests.decline')}
      </Button>
    </div>
  );
}
