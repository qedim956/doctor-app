import { Suspense } from "react";
import Link from "next/link";
import { redirect } from "next/navigation";
import { ApiError } from "@clinic/api-client";
import { Button } from "@/components/ui/button";
import { getCurrentDoctor } from "@/lib/auth/current-doctor";
import { renderApi } from "@/lib/server-api";
import { logoutAction } from "./login/actions";
import { PatientForm } from "./patient-form";
import { DeletePatientButton } from "./delete-patient-button";
import { OpenAccountButton } from "./open-account-button";
import { RequestButtons } from "./request-buttons";

async function DoctorBar() {
  const doctor = await getCurrentDoctor();
  const { profile } = await renderApi().doctors.myProfile();
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-muted-foreground">
        {profile ? `${profile.fullName} · ${profile.specialty}` : doctor.email} ·{" "}
        <Link href="/profile" className="underline">
          Profil
        </Link>
      </span>
      <form action={logoutAction}>
        <Button type="submit" variant="ghost" size="sm">
          Çıxış
        </Button>
      </form>
    </div>
  );
}

/** "Notification": patients who chose this doctor and wait for an answer. */
async function Requests() {
  await getCurrentDoctor();
  const api = renderApi();
  let requests;
  let profile;
  try {
    [requests, { profile }] = await Promise.all([api.doctorRequests.list(), api.doctors.myProfile()]);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect("/login");
    throw new Error("Müraciətləri yükləmək olmadı");
  }

  return (
    <>
      {!profile && (
        <p role="status" className="rounded-md border p-3 text-sm">
          Profiliniz doldurulmayıb, ona görə xəstələr sizi həkimlər siyahısında görmür.{" "}
          <Link href="/profile" className="underline">
            Profili doldur
          </Link>
        </p>
      )}
      {requests.length > 0 && (
        <section className="grid gap-2 rounded-md border p-4">
          <h2 className="font-semibold">Yeni müraciətlər ({requests.length})</h2>
          <ul className="grid gap-2">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {r.patient.fullName}, {r.patient.age} yaş, {r.patient.sex === "female" ? "qadın" : "kişi"}
                  <span className="text-sm text-muted-foreground"> · {new Date(r.createdAt).toLocaleDateString("az-AZ")}</span>
                </span>
                <RequestButtons id={r.id} name={r.patient.fullName} />
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

async function PatientList() {
  await getCurrentDoctor();
  let patients;
  try {
    patients = await renderApi().patients.list();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect("/login");
    throw new Error("Xəstələri yükləmək olmadı");
  }

  return (
    <ul className="grid gap-2">
      {patients.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-2">
          <span>
            {p.fullName}, {p.age} yaş
          </span>
          <Link href={`/patients/${p.id}/report`} className="text-sm underline">
            Hesabat
          </Link>
          <OpenAccountButton id={p.id} name={p.fullName} />
          <DeletePatientButton id={p.id} name={p.fullName} />
        </li>
      ))}
    </ul>
  );
}

export default function Home() {
  return (
    <main style={{ padding: 32, maxWidth: 720, display: "grid", gap: 24 }}>
      <Suspense fallback={null}>
        <DoctorBar />
      </Suspense>
      <Suspense fallback={null}>
        <Requests />
      </Suspense>
      <h1>Xəstələr</h1>
      <PatientForm />
      <Suspense fallback={<p className="text-muted-foreground">Yüklənir...</p>}>
        <PatientList />
      </Suspense>
    </main>
  );
}
