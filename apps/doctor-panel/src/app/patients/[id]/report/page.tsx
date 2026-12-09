import { Suspense } from "react";
import Link from "next/link";
import type { LabResult, MonitoringOverview } from "@clinic/api-client";
import type { LabType, NutrientTarget } from "@clinic/domain";
import { getCurrentDoctor } from "@/lib/auth/current-doctor";
import { renderApi } from "@/lib/server-api";
import { PrintButton } from "./print-button";

// Doctor's report for one patient (Phase B): targets with sources, monitoring labs with the laboratory's
// own ranges, dialysis weights, the 3-day food record, assessments. Read-only; values as stored.

const REPORT_LABS: Array<{ type: LabType; label: string }> = [
  { type: "potassium", label: "Kalium" },
  { type: "phosphorus", label: "Fosfat" },
  { type: "calcium", label: "Kalsium" },
  { type: "pth", label: "PTH" },
  { type: "albumin", label: "Albumin" },
];
const NUTRIENT: Record<NutrientTarget["nutrient"], string> = {
  energy: "Enerji",
  protein: "Zülal",
  animal_protein: "Heyvan zülalı",
  sodium: "Natrium",
  potassium: "Kalium",
  phosphorus: "Fosfor",
  calcium: "Kalsium",
  carbohydrate: "Karbohidrat",
  fiber: "Lif",
};
const UNIT = { mg: "mq", g: "q", kcal: "kkal" } as const;
const ASSESSMENT = { sga: "SGA", fluid_assessment: "Maye statusu", nutrition_screening: "Qidalanma skrininqi" } as const;
const GROUP = { dialysis: "Dializ günləri", non_dialysis: "Dializsiz günlər", all: "Bütün günlər" } as const;

function targetValue(t: NutrientTarget) {
  if (t.status === "monitoring") return "İzləmə (fərdi hədd yoxdur)";
  const u = UNIT[t.unit];
  if (t.min !== null && t.max !== null) return t.min === t.max ? `${t.min} ${u}` : `${t.min}–${t.max} ${u}`;
  if (t.max !== null) return `≤ ${t.max} ${u}`;
  if (t.min !== null) return `≥ ${t.min} ${u}`;
  return t.status === "requires_clinician_review" ? "həkim təyin edəcək" : "—";
}

const range = (l: LabResult) =>
  l.referenceLow === null && l.referenceHigh === null ? "aralıq verilməyib" : `${l.referenceLow ?? "…"}–${l.referenceHigh ?? "…"} ${l.unit}`;
const flag = (l: LabResult) =>
  l.referenceHigh !== null && l.value > l.referenceHigh ? "yüksək" : l.referenceLow !== null && l.value < l.referenceLow ? "aşağı" : "";
const fmt = (v: number | null, unit: string) => (v === null ? "məlum deyil" : `${Math.round(v)} ${unit}`);

const GLUCOSE_CONTEXT_LABEL: Record<string, string> = { fasting: "ac qarına", before_meal: "yeməkdən əvvəl", after_meal: "yeməkdən sonra", bedtime: "yatmazdan əvvəl", random: "təsadüfi" };

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2 break-inside-avoid">
      <h2 className="border-b pb-1 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default function PatientReportPage({ params }: { params: Promise<{ id: string }> }) {
  return (
    <Suspense fallback={<main className="p-6 text-sm">Hesabat hazırlanır…</main>}>
      <Report params={params} />
    </Suspense>
  );
}

async function Report({ params }: { params: Promise<{ id: string }> }) {
  await getCurrentDoctor();
  const { id } = await params;
  const api = renderApi();
  const [patient, targets, labPages, idwg, monitoring, assessments, weights, bpPage, glucosePage] = await Promise.all([
    api.patients.get(id),
    api.nutrition.targets(id),
    // Last 4 results of each monitored type, one page per type.
    Promise.all(REPORT_LABS.map(({ type }) => api.labs.list(id, type, { limit: 4 }))),
    api.nutrition.idwg(id),
    api.monitoring.overview(id),
    api.monitoring.assessments(id),
    api.weights.history(id),
    api.vitals.bloodPressure(id, { limit: 8 }),
    api.vitals.glucose(id, { limit: 8 }),
  ]);
  const [labs, bp, glucose] = [labPages.flatMap((p) => p.items), bpPage.items, glucosePage.items];
  const m: MonitoringOverview = monitoring;
  const generated = new Date().toLocaleString("az-AZ", { timeZone: "Asia/Baku" });

  return (
    <main className="mx-auto grid max-w-3xl gap-6 p-6 text-sm print:p-0">
      <div className="flex items-center justify-between gap-4 print:hidden">
        <Link href="/" className="underline">
          ← Pasiyentlər
        </Link>
        <PrintButton />
      </div>

      <header className="grid gap-1">
        <h1 className="text-2xl font-bold">Qidalanma və monitorinq hesabatı</h1>
        <p>
          {patient.fullName} · {patient.age} yaş · {patient.sex === "male" ? "kişi" : "qadın"}
        </p>
        <p className="text-muted-foreground">Hazırlanıb: {generated}</p>
      </header>

      <Section title="Gündəlik qida hədəfləri">
        {targets.status !== "ready" ? (
          <p>Hədəflər hazır deyil (status: {targets.status}).</p>
        ) : (
          <table className="w-full border-collapse">
            <tbody>
              {targets.targets.map((t) => (
                <tr key={t.nutrient} className="border-b align-top">
                  <td className="py-1 pr-2 font-medium">{NUTRIENT[t.nutrient]}</td>
                  <td className="py-1 pr-2">{targetValue(t)}</td>
                  <td className="py-1 text-xs text-muted-foreground">
                    {t.sources.map((s) => `${s.guideline} (${s.year}) ${s.section}${s.evidenceGrade ? `, ${s.evidenceGrade}` : ""}`).join("; ")}
                    {t.alert === "lab_high" ? " · son analiz laboratoriya aralığından yüksəkdir" : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {targets.weight && (
          <p className="text-xs text-muted-foreground">
            Hesablama çəkisi: {targets.weight.kg} kq ({targets.weight.label})
          </p>
        )}
      </Section>

      <Section title="Analizlər (laboratoriyanın öz aralığı ilə)">
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b text-left">
              <th className="py-1">Analiz</th>
              <th>Tarix</th>
              <th>Nəticə</th>
              <th>Aralıq</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {REPORT_LABS.flatMap(({ type, label }) => {
              const rows = labs.filter((l) => l.type === type).slice(0, 4);
              if (rows.length === 0)
                return [
                  <tr key={type} className="border-b">
                    <td className="py-1">{label}</td>
                    <td colSpan={4} className="text-muted-foreground">
                      qeyd yoxdur
                    </td>
                  </tr>,
                ];
              return rows.map((l, i) => (
                <tr key={l.id} className="border-b">
                  <td className="py-1">{i === 0 ? label : ""}</td>
                  <td>{l.takenAt.slice(0, 10)}</td>
                  <td>
                    {l.value} {l.unit}
                    {l.freshness !== "fresh" ? " (köhnə)" : ""}
                  </td>
                  <td>{range(l)}</td>
                  <td className="font-medium">{flag(l)}</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </Section>

      {(idwg.entries.length > 0 || idwg.currentDryWeightKg !== null) && (
        <Section title="Hemodializ: çəki artımı və UF sürəti">
          <p>Quru çəki: {idwg.currentDryWeightKg !== null ? `${idwg.currentDryWeightKg} kq` : "qeyd olunmayıb"}</p>
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b text-left">
                <th className="py-1">Seans</th>
                <th>IDWG</th>
                <th>% quru çəki</th>
                <th>UF (ml/saat/kq)</th>
              </tr>
            </thead>
            <tbody>
              {idwg.entries.slice(-8).map((e) => (
                <tr key={e.sessionDate} className="border-b">
                  <td className="py-1">{e.sessionDate}</td>
                  <td>{e.idwgKg === null ? "—" : `+${e.idwgKg} kq`}</td>
                  <td>
                    {e.percentOfDryWeight ?? "—"}
                    {e.alert ? ` (≥ ${idwg.alertPercent}%)` : ""}
                  </td>
                  <td>
                    {e.ufRateMlPerHourPerKg ?? "—"}
                    {e.ufRateAlert ? ` (> ${idwg.ufRate.alertAboveMlPerHourPerKg})` : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="text-xs text-muted-foreground">Xəbərdarlıqlar qiymətləndirmə üçündür, diaqnoz deyil.</p>
        </Section>
      )}

      {weights.records.length > 0 && (
        <Section title="Çəki">
          <p>
            {weights.records
              .slice(-8)
              .map((w) => `${w.measuredOn}: ${w.weightKg} kq`)
              .join(" · ")}
          </p>
        </Section>
      )}

      {(bp.length > 0 || glucose.length > 0) && (
        <Section title="Təzyiq və qan şəkəri (son ölçmələr)">
          {bp.length > 0 && (
            <p>
              Təzyiq:{" "}
              {bp
                .slice(0, 8)
                .map((r) => `${r.measuredAt.slice(0, 10)} ${r.systolic}/${r.diastolic}${r.pulse !== null ? ` (nəbz ${r.pulse})` : ""}`)
                .join(" · ")}
            </p>
          )}
          {glucose.length > 0 && (
            <p>
              Şəkər:{" "}
              {glucose
                .slice(0, 8)
                .map((r) => `${r.measuredAt.slice(0, 10)} ${r.value} ${r.unit} (${GLUCOSE_CONTEXT_LABEL[r.context]})`)
                .join(" · ")}
            </p>
          )}
          <p className="text-xs text-muted-foreground">Pasiyentin özünün ölçmələri; hədd və qiymətləndirmə yoxdur.</p>
        </Section>
      )}

      {(m.diary.status === "complete" || m.diary.status === "incomplete") && (
        <Section title={`${m.diary.requiredDays} günlük qida qeydi (son ${m.diary.lookbackDays} gün)`}>
          <p>
            Qeyd olunan günlər: {m.diary.loggedDays}
            {m.diary.status === "incomplete" ? " · tamamlanmayıb" : ""}
          </p>
          {m.diary.groups.map((g) => (
            <p key={g.kind}>
              <span className="font-medium">
                {GROUP[g.kind]} ({g.dates.join(", ")}):
              </span>{" "}
              enerji {fmt(g.average.energy_kcal, "kkal")}, zülal {fmt(g.average.protein_g, "q")}
              {g.perKg.proteinG !== null ? ` (${g.perKg.proteinG} q/kq)` : ""}, natrium {fmt(g.average.sodium_mg, "mq")}, kalium{" "}
              {fmt(g.average.potassium_mg, "mq")}, fosfor {fmt(g.average.phosphorus_mg, "mq")}
            </p>
          ))}
        </Section>
      )}

      <Section title="Qiymətləndirmələr">
        {m.reminders.map((r) => (
          <p key={r.kind}>
            {ASSESSMENT[r.kind]}: {r.lastOn ? `son ${r.lastOn}, növbəti ${r.dueOn}` : "qeyd yoxdur"}
            {r.overdue ? " — vaxtıdır" : ""}
          </p>
        ))}
        {assessments.length > 0 && (
          <ul className="list-disc pl-5">
            {assessments.slice(0, 10).map((a) => (
              <li key={a.id}>
                {a.assessedOn} · {ASSESSMENT[a.kind]}
                {a.sgaRating ? `: ${a.sgaRating}` : ""}
                {a.stable !== null ? (a.stable ? ": stabil" : ": stabil deyil") : ""}
                {a.note ? ` — ${a.note}` : ""}
              </li>
            ))}
          </ul>
        )}
        {m.pew.status === "evaluated" && m.pew.signals.length > 0 && (
          <p>Dietoloq müraciəti üçün siqnallar: {m.pew.signals.map((s) => s.source.statement).join(" ")}</p>
        )}
      </Section>

      <footer className="border-t pt-2 text-xs text-muted-foreground">
        Bu məlumatlar həkim və dietoloq məsləhətini əvəz etmir. Qaydalar: {targets.ruleset.key} v{targets.ruleset.version}, {m.ruleset.key} v
        {m.ruleset.version}.
      </footer>
    </main>
  );
}
