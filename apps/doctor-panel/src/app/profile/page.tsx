import { Suspense } from 'react';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { ApiError } from '@clinic/api-client';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { getCurrentDoctor } from '@/lib/auth/current-doctor';
import { renderApi } from '@/lib/server-api';
import { ProfileForm } from './profile-form';

async function Profile() {
  await getCurrentDoctor();
  let profile;
  try {
    ({ profile } = await renderApi().doctors.myProfile());
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect('/login');
    throw new Error('Profili yükləmək olmadı');
  }
  return (
    <>
      {profile && (
        <p className="text-sm">
          Hesab: {profile.approvalStatus === 'approved' ? 'təsdiqlənib' : profile.approvalStatus === 'pending' ? 'təsdiq gözləyir' : 'təsdiqlənməyib'}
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

export default function ProfilePage() {
  return (
    <main style={{ padding: 32, maxWidth: 720, display: 'grid', gap: 24 }}>
      <Link href="/" className="text-sm text-muted-foreground">
        ← Xəstələr
      </Link>
      <Card>
        <CardHeader>
          <CardTitle>Profilim</CardTitle>
        </CardHeader>
        <CardContent className="grid gap-4">
          <p className="text-sm text-muted-foreground">
            Xəstələr həkim seçərkən yalnız adınızı və ixtisasınızı görür. Profil doldurulmayıbsa, siz siyahıda görünmürsünüz.
          </p>
          <Suspense fallback={<p className="text-muted-foreground">Yüklənir...</p>}>
            <Profile />
          </Suspense>
        </CardContent>
      </Card>
    </main>
  );
}
