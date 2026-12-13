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
import { getI18n } from "@/i18n/server";
import { LanguageSwitcher } from "@/components/language-switcher";

async function DoctorBar() {
  const doctor = await getCurrentDoctor();
  const { profile } = await renderApi().doctors.myProfile();
  const { t } = await getI18n();
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-muted-foreground">
        {profile ? `${profile.fullName} · ${profile.specialty}` : doctor.email} ·{" "}
        <Link href="/profile" className="underline">
          {t("home.profile")}
        </Link>
        {doctor.capabilities.includes("admin") && (
          <>
            {" · "}
            <Link href="/admin" className="underline">
              {t("home.admin")}
            </Link>
          </>
        )}
      </span>
      <div className="flex items-center gap-2">
        <LanguageSwitcher />
        <form action={logoutAction}>
          <Button type="submit" variant="ghost" size="sm">
            {t("home.logout")}
          </Button>
        </form>
      </div>
    </div>
  );
}

/** "Notification": patients who chose this doctor and wait for an answer. */
async function Requests() {
  await getCurrentDoctor();
  const { t, intl } = await getI18n();
  const api = renderApi();
  let requests;
  let profile;
  try {
    [requests, { profile }] = await Promise.all([api.doctorRequests.list(), api.doctors.myProfile()]);
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect("/login");
    throw new Error(t("home.requestsLoadFailed"));
  }

  return (
    <>
      {!profile && (
        <p role="status" className="rounded-md border p-3 text-sm">
          {t("home.profileMissing")}{" "}
          <Link href="/profile" className="underline">
            {t("home.fillProfile")}
          </Link>
        </p>
      )}
      {requests.length > 0 && (
        <section className="grid gap-2 rounded-md border p-4">
          <h2 className="font-semibold">{t("home.newRequests", { n: requests.length })}</h2>
          <ul className="grid gap-2">
            {requests.map((r) => (
              <li key={r.id} className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {r.patient.fullName}, {t("common.age", { age: r.patient.age })}, {t(r.patient.sex === "female" ? "common.female" : "common.male")}
                  <span className="text-sm text-muted-foreground"> · {new Date(r.createdAt).toLocaleDateString(intl)}</span>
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
  const { t } = await getI18n();
  let patients;
  try {
    patients = await renderApi().patients.list();
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) redirect("/login");
    throw new Error(t("home.patientsLoadFailed"));
  }

  return (
    <ul className="grid gap-2">
      {patients.map((p) => (
        <li key={p.id} className="flex flex-wrap items-center gap-2">
          <span>
            {p.fullName}, {t("common.age", { age: p.age })}
          </span>
          <Link href={`/patients/${p.id}/report`} className="text-sm underline">
            {t("home.report")}
          </Link>
          <OpenAccountButton id={p.id} name={p.fullName} />
          <DeletePatientButton id={p.id} name={p.fullName} />
        </li>
      ))}
    </ul>
  );
}

export default async function Home() {
  const { t } = await getI18n();
  return (
    <main style={{ padding: 32, maxWidth: 720, display: "grid", gap: 24 }}>
      <Suspense fallback={null}>
        <DoctorBar />
      </Suspense>
      <Suspense fallback={null}>
        <Requests />
      </Suspense>
      <h1>{t("common.patients")}</h1>
      <PatientForm />
      <Suspense fallback={<p className="text-muted-foreground">{t("common.loading")}</p>}>
        <PatientList />
      </Suspense>
    </main>
  );
}
