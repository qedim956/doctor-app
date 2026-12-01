'use client';

import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { decideRequestAction } from './actions';

/** Accept gives the doctor access to the patient's data; decline gives nothing. */
export function RequestButtons({ id, name }: { id: string; name: string }) {
  const [isPending, startTransition] = useTransition();

  const decide = (decision: 'accept' | 'decline') => {
    const question =
      decision === 'accept'
        ? `${name} sizin xəstəniz olsun? Qəbul etdikdən sonra onun məlumatlarını görəcəksiniz.`
        : `${name} müraciəti rədd edilsin?`;
    if (!confirm(question)) return;
    startTransition(async () => {
      const result = await decideRequestAction(id, decision); // refreshes the page on success
      if (!result.ok) alert(result.message);
    });
  };

  return (
    <div className="flex gap-2">
      <Button size="sm" onClick={() => decide('accept')} disabled={isPending}>
        Qəbul et
      </Button>
      <Button size="sm" variant="ghost" onClick={() => decide('decline')} disabled={isPending}>
        Rədd et
      </Button>
    </div>
  );
}
