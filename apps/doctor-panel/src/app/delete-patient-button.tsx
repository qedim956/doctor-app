'use client';

import { useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { useI18n } from '@/i18n/client';
import { deletePatientAction } from './actions';

export function DeletePatientButton({ id, name }: { id: string; name: string }) {
  const [isPending, startTransition] = useTransition();
  const { t } = useI18n();

  const handleDelete = () => {
    if (!confirm(t('delete.confirm', { name }))) return;

    startTransition(async () => {
      const result = await deletePatientAction(id); // refreshes the list on success
      if (!result.ok) alert(result.message);
    });
  };

  return (
    <Button variant="ghost" size="sm" onClick={handleDelete} disabled={isPending}>
      {isPending ? t('delete.deleting') : t('common.delete')}
    </Button>
  );
}
