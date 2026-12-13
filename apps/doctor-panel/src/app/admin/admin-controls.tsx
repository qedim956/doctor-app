'use client';

import { useState, useTransition } from 'react';
import { CAPABILITIES, type Capability } from '@clinic/domain';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { useI18n } from '@/i18n/client';
import { grantCapabilityAction, revokeCapabilityAction, setDoctorApprovalAction } from './actions';

export function ApprovalButtons({ userId, name, status }: { userId: string; name: string; status: string }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  const decide = (next: 'approved' | 'rejected') => {
    if (!confirm(t(next === 'approved' ? 'admin.confirmApprove' : 'admin.confirmReject', { name }))) return;
    start(async () => {
      const r = await setDoctorApprovalAction(userId, next);
      if (!r.ok) alert(r.message);
    });
  };
  return (
    <div className="flex gap-2">
      {status !== 'approved' && (
        <Button size="sm" onClick={() => decide('approved')} disabled={pending}>
          {t('admin.approve')}
        </Button>
      )}
      {status !== 'rejected' && (
        <Button size="sm" variant="ghost" onClick={() => decide('rejected')} disabled={pending}>
          {t('admin.reject')}
        </Button>
      )}
    </div>
  );
}

export function RevokeButton({ userId, email, capability }: { userId: string; email: string; capability: Capability }) {
  const { t } = useI18n();
  const [pending, start] = useTransition();
  return (
    <Button
      size="sm"
      variant="ghost"
      disabled={pending}
      onClick={() => {
        if (!confirm(t('admin.confirmRevoke', { email, capability: t(`capability.${capability}`) }))) return;
        start(async () => {
          const r = await revokeCapabilityAction(userId, capability);
          if (!r.ok) alert(r.message);
        });
      }}
    >
      {t('admin.revoke')}
    </Button>
  );
}

export function GrantForm() {
  const { t } = useI18n();
  const [email, setEmail] = useState('');
  const [capability, setCapability] = useState<Capability>('clinical_reviewer');
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        start(async () => {
          const r = await grantCapabilityAction({ email, capability });
          if (r.ok) {
            setEmail('');
            setError(null);
          } else setError(r.message);
        });
      }}
    >
      <Input
        type="email"
        required
        placeholder={t('admin.doctorEmail')}
        value={email}
        onChange={(e) => setEmail(e.target.value)}
        className="max-w-64"
      />
      <select
        aria-label={t('admin.capability')}
        value={capability}
        onChange={(e) => setCapability(CAPABILITIES.find((c) => c === e.target.value) ?? 'clinical_reviewer')}
        className="rounded-md border bg-transparent px-2 py-1 text-sm"
      >
        {CAPABILITIES.map((c) => (
          <option key={c} value={c}>
            {t(`capability.${c}`)}
          </option>
        ))}
      </select>
      <Button type="submit" size="sm" disabled={pending}>
        {t('admin.grant')}
      </Button>
      {error && (
        <p role="alert" className="w-full text-sm text-destructive">
          {error}
        </p>
      )}
    </form>
  );
}
