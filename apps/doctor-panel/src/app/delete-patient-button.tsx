'use client';

import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { deletePatientAction } from './actions';

export function DeletePatientButton({ id, name }: { id: string; name: string }) {
  const [isPending, startTransition] = useTransition();

  const handleDelete = () => {
    if (!confirm(`${name} silinsin?`)) return;

    startTransition(async () => {
      const result = await deletePatientAction(id); // refreshes the list on success
      if (!result.ok) alert(result.message);
    });
  };

  return (
    <Button variant="ghost" size="sm" onClick={handleDelete} disabled={isPending}>
      {isPending ? 'Silinir...' : 'Sil'}
    </Button>
  );
}
