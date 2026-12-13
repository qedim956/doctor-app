import { Suspense } from 'react';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { getCurrentDoctor } from '@/lib/auth/current-doctor';
import { renderApi } from '@/lib/server-api';
import { getI18n } from '@/i18n/server';
import { ApprovalButtons, GrantForm, RevokeButton } from './admin-controls';

// Administrator area inside the doctor panel (§4 decision 2026-12-09). Shown only with the
// admin capability; the API enforces it on every call anyway.

async function AdminArea() {
  const me = await getCurrentDoctor();
  if (!me.capabilities.includes('admin')) notFound();
  const { t, intl } = await getI18n();
  const api = renderApi();
  const [doctors, grants] = await Promise.all([api.admin.doctors(), api.admin.capabilities()]);

  return (
    <>
      <section className="grid gap-2">
        <h2 className="text-lg font-semibold">{t('admin.doctors')}</h2>
        {doctors.length === 0 && <p className="text-muted-foreground">{t('admin.noDoctors')}</p>}
        <ul className="grid gap-2">
          {doctors.map((d) => (
            <li key={d.userId} className="flex flex-wrap items-center justify-between gap-2 rounded-md border p-3">
              <span>
                <span className="font-medium">{d.fullName}</span> · {d.specialty}
                {d.workplaces[0] ? ` · ${d.workplaces[0].clinicName}` : ''}
                <span className="text-sm text-muted-foreground">
                  {' '}
                  · {t(`admin.status.${d.approvalStatus}`)} · {new Date(d.updatedAt).toLocaleDateString(intl)}
                </span>
              </span>
              <ApprovalButtons userId={d.userId} name={d.fullName} status={d.approvalStatus} />
            </li>
          ))}
        </ul>
      </section>

      <section className="grid gap-2">
        <h2 className="text-lg font-semibold">{t('admin.capabilities')}</h2>
        <p className="text-sm text-muted-foreground">{t('admin.capabilitiesHint')}</p>
        <ul className="grid gap-1">
          {grants.map((g) => (
            <li key={`${g.userId}-${g.capability}`} className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {g.email ?? g.userId} · {t(`capability.${g.capability}`)}
                <span className="text-sm text-muted-foreground"> · {new Date(g.grantedAt).toLocaleDateString(intl)}</span>
              </span>
              {!(g.userId === me.id && g.capability === 'admin') && (
                <RevokeButton userId={g.userId} email={g.email ?? g.userId} capability={g.capability} />
              )}
            </li>
          ))}
        </ul>
        <GrantForm />
      </section>
    </>
  );
}

export default async function AdminPage() {
  const { t } = await getI18n();
  return (
    <main style={{ padding: 32, maxWidth: 800, display: 'grid', gap: 24 }}>
      <Link href="/" className="text-sm text-muted-foreground">
        {t('common.backToPatients')}
      </Link>
      <h1 className="text-2xl font-bold">{t('admin.title')}</h1>
      <Suspense fallback={<p className="text-muted-foreground">{t('common.loading')}</p>}>
        <AdminArea />
      </Suspense>
    </main>
  );
}
