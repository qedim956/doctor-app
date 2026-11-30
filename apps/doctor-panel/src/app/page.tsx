import { Suspense } from "react";
import { redirect } from "next/navigation";
import { ApiError } from "@clinic/api-client";
import { Button } from "@/components/ui/button";
import { getCurrentDoctor } from "@/lib/auth/current-doctor";
import { renderApi } from "@/lib/server-api";
import { logoutAction } from "./login/actions";
import { PatientForm } from "./patient-form";
import { DeletePatientButton } from "./delete-patient-button";
import { OpenAccountButton } from "./open-account-button";

async function DoctorBar() {
  const doctor = await getCurrentDoctor();
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-sm text-muted-foreground">{doctor.email}</span>
      <form action={logoutAction}>
        <Button type="submit" variant="ghost" size="sm">
          Çıxış
        </Button>
      </form>
    </div>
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
      <h1>Xəstələr</h1>
      <PatientForm />
      <Suspense fallback={<p className="text-muted-foreground">Yüklənir...</p>}>
        <PatientList />
      </Suspense>
    </main>
  );
}
