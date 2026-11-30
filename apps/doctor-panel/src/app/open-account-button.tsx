'use client';

import { useState, useTransition } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { openPatientAccountAction, type OpenAccountResult } from './actions';

/** Doctor opens the patient's app account; the temporary password is shown once. */
export function OpenAccountButton({ id, name }: { id: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState('');
  const [result, setResult] = useState<OpenAccountResult | null>(null);
  const [isPending, startTransition] = useTransition();

  if (result?.ok) {
    return (
      <div role="status" className="mt-2 grid gap-1 rounded-md border p-3 text-sm">
        <p>
          <strong>{name}</strong> üçün hesab açıldı: {result.email}
        </p>
        <p>
          Müvəqqəti parol: <code className="rounded bg-muted px-1.5 py-0.5 font-mono text-base">{result.temporaryPassword}</code>
        </p>
        <p className="text-muted-foreground">
          Bu parolu xəstəyə verin. O, bir daha göstərilməyəcək. Xəstə ilk girişdə öz parolunu qoyacaq.
        </p>
        <Button variant="ghost" size="sm" className="justify-self-start" onClick={() => setResult(null)}>
          Bağla
        </Button>
      </div>
    );
  }

  if (!open) {
    return (
      <Button variant="ghost" size="sm" onClick={() => setOpen(true)}>
        Hesab aç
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
        placeholder="Xəstənin emaili"
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="max-w-64"
        required
        autoFocus
      />
      <Button type="submit" size="sm" disabled={isPending}>
        {isPending ? 'Açılır...' : 'Aç'}
      </Button>
      <Button type="button" variant="ghost" size="sm" onClick={() => setOpen(false)}>
        Ləğv et
      </Button>
      {result && !result.ok && (
        <p role="alert" className="w-full text-sm text-destructive">
          {result.message}
        </p>
      )}
    </form>
  );
}
