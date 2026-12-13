import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ApiError } from '@clinic/api-client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getCurrentDoctor } from '@/lib/auth/current-doctor';
import { renderApi } from '@/lib/server-api';
import { getI18n } from '@/i18n/server';
import { ProfileForm } from './profile-form';

async function Profile() {
  await getCurrentDoctor();
  const { t } = await getI18n();
  let profile;
  try {
    ({ profile } = await renderApi().doctors.myProfile());
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect('/login');
    throw new Error(t('profile.loadFailed'));
  }
  return (
    <>
      {profile && (
        <p className="text-sm">
          {t('profile.account', {
            status: t(profile.approvalStatus === 'approved' ? 'profile.approved' : profile.approvalStatus === 'pending' ? 'profile.pending' : 'profile.rejected'),
          })}
        </p>
      )}
      <ProfileForm
        initial={
          profile
            ? {
                fullName: profile.fullName,
                degree: profile.degree === '-' ? '' : profile.degree,
                specialty: profile.specialty,
                workplaces: profile.workplaces.length
                  ? profile.workplaces.map((w) => ({ clinicName: w.clinicName, receptionHours: w.receptionHours ?? '' }))
                  : [{ clinicName: '', receptionHours: '' }],
              }
            : null
        }
      />
    </>
  );
}

export default async function ProfilePage() {
  const { t } = await getI18n();
  return (
    <main style={{ padding: 32, maxWidth: 720, display: 'grid', gap: 24 }}>
      <Link href="/" className="text-sm text-muted-foreground">
        {t('common.backToPatients')}
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>{t('profile.title')}</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            {t('profile.hint')}
          </p>
          <Suspense fallback={<p className="text-muted-foreground">{t('common.loading')}</p>}>
            <Profile />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
