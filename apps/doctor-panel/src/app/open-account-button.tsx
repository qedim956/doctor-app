'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n/client';
import { openPatientAccountAction, type OpenAccountResult } from './actions';

/** Doctor opens the patient's app account; the temporary password is shown once. */
export function OpenAccountButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<OpenAccountResult | null>(null);
  const [isPending, startTransition] = useTransition();
  const { t } = useI18n();

  if (result?.ok) {
    return (
      <div role="status" className="mt-2 grid gap-1 rounded-md border p-3 text-sm">
        <p>{t('account.opened', { name, email: result.email })}</p>
        <p>
          {t('account.tempPassword')} <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-base">{result.temporaryPassword}</code>
        </p>
        <p className="text-muted-foreground">
          {t('account.tempHint')}
        </p>
        <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setResult(null)}>
          {t('account.close')}
        </Button>
      </div>
    );
  }

  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        {t('account.open')}
      </Button>
    );
  }

  return (
    <form
      className="mt-2 flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        startTransition(async () => setResult(await openPatientAccountAction(id, { email })));
      }}
    >
      <Input
        type="email"
        placeholder={t('account.emailPlaceholder')}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="max-w-64"
        required
        autoFocus
      />
      <Button type="submit" size="sm" disabled={isPending}>
        {isPending ? t('account.opening') : t('account.openShort')}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
        {t('common.cancel')}
      </Button>
      {result && !result.ok && (
        <p role="alert" className="w-full text-sm text-destructive">
          {result.message}
        </p>
      )}
    </form>
  );
}
