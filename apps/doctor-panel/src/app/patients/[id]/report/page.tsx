import { Suspense } from "react";
import Link from "next/link";
import type { LabResult, MonitoringOverview } from "@clinic/api-client";
import type { LabType, NutrientTarget } from "@clinic/domain";
import { getCurrentDoctor } from "@/lib/auth/current-doctor";
import { renderApi } from "@/lib/server-api";
import { PrintButton } from "./print-button";
import type { I18n } from "@/i18n/messages";
import { getI18n } from "@/i18n/server";

// Doctor's report for one patient (Phase B): targets with sources, monitoring labs with the laboratory's
// own ranges, dialysis weights, the 3-day food record, assessments. Read-only; values as stored.

const REPORT_LABS = ["potassium", "phosphorus", "calcium", "pth", "albumin"] as const satisfies readonly LabType[];

function targetValue(t: NutrientTarget, { t: tr }: I18n) {
  if (t.status === "monitoring") return tr("report.monitoring");
  const u = tr(`unit.${t.unit}`);
  if (t.min !== null && t.max !== null) return t.min === t.max ? `${t.min} ${u}` : `${t.min}–${t.max} ${u}`;
  if (t.max !== null) return `≤ ${t.max} ${u}`;
  if (t.min !== null) return `≥ ${t.min} ${u}`;
  return t.status === "requires_clinician_review" ? tr("report.doctorSets") : "—";
}

const range = (l: LabResult, { t }: I18n) =>
  l.referenceLow === null && l.referenceHigh === null ? t("report.noRange") : `${l.referenceLow ?? "…"}–${l.referenceHigh ?? "…"} ${l.unit}`;
const flag = (l: LabResult, { t }: I18n) =>
  l.referenceHigh !== null && l.value > l.referenceHigh ? t("report.high") : l.referenceLow !== null && l.value < l.referenceLow ? t("report.low") : "";
const fmt = (v: number | null, unit: string, { t }: I18n) => (v === null ? t("report.unknown") : `${Math.round(v)} ${unit}`);

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-2 break-inside-avoid">
      <h2 className="border-b pb-1 text-lg font-semibold">{title}</h2>
      {children}
    </section>
  );
}

export default async function PatientReportPage({ params }: { params: Promise<{ id: string }> }) {
  const { t } = await getI18n();
  return (
    <Suspense fallback={<main className="p-6 text-sm">{t("report.preparing")}</main>}>
      <Report params={params} />
    </Suspense>
  );
}

async function Report({ params }: { params: Promise<{ id: string }> }) {
  await getCurrentDoctor();
  const { id } = await params;
  const i18n = await getI18n();
  const { t, txt, intl } = i18n;
  const api = renderApi();
  const [patient, targets, labPages, idwg, monitoring, assessments, weights, bpPage, glucosePage] = await Promise.all([
    api.patients.get(id),
    api.nutrition.targets(id),
    // Last 4 results of each monitored type, one page per type.
    Promise.all(REPORT_LABS.map((type) => api.labs.list(id, type, { limit: 4 }))),
    api.nutrition.idwg(id),
    api.monitoring.overview(id),
    api.monitoring.assessments(id),
    api.weights.history(id),
    api.vitals.bloodPressure(id, { limit: 8 }),
    api.vitals.glucose(id, { limit: 8 }),
  ]);
  const [labs, bp, glucose] = [labPages.flatMap((p) => p.items), bpPage.items, glucosePage.items];
  const m: MonitoringOverview = monitoring;
  const generated = new Date().toLocaleString(intl, { timeZone: "Asia/Baku" });

  return (
    <main className="mx-auto grid max-w-3xl gap-6 p-6 text-sm print:p-0">
      <div className="flex items-center justify-between gap-4 print:hidden">
        <Link href="/" className="underline">
          {t("common.backToPatients")}
        </Link>
        <PrintButton />
      </div>

      <header className="grid gap-1">
        <h1 className="text-2xl font-bold">{t("report.title")}</h1>
        <p>
          {patient.fullName} · {t("common.age", { age: patient.age })} · {t(patient.sex === "male" ? "common.male" : "common.female")}
        </p>
        <p className="text-muted-foreground">{t("report.generated", { at: generated })}</p>
      </header>

      <Section title={t("report.targets")}>
        {targets.status !== "ready" ? (
          <p>{t("report.targetsNotReady", { status: targets.status })}</p>
        ) : (
          <table className="w-full border-collapse">
            <tbody>
              {targets.targets.map((x) => (
                <tr key={x.nutrient} className="border-b align-top">
                  <td className="py-1 pr-2 font-medium">{t(`nutrient.${x.nutrient}`)}</td>
                  <td className="py-1 pr-2">{targetValue(x, i18n)}</td>
                  <td className="py-1 text-xs text-muted-foreground">
                    {x.sources.map((s) => `${s.guideline} (${s.year}) ${s.section}${s.evidenceGrade ? `, ${s.evidenceGrade}` : ""}`).join("; ")}
                    {x.alert === "lab_high" ? t("report.labHigh") : ""}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {targets.weight && (
          <p className="text-xs text-muted-foreground">
            {t("report.weightBasis", { kg: targets.weight.kg, label: txt(targets.weight.label) })}
          </p>
        )}
      </Section>

      <Section title={t("report.labs")}>
        <table className="w-full border-collapse">
          <thead>
            <tr className="border-b text-left">
              <th className="py-1">{t("report.lab")}</th>
              <th>{t("report.date")}</th>
              <th>{t("report.result")}</th>
              <th>{t("report.range")}</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {REPORT_LABS.flatMap((type) => {
              const label = t(`lab.${type}`);
              const rows = labs.filter((l) => l.type === type).slice(0, 4);
              if (rows.length === 0)
                return [
                  <tr key={type} className="border-b">
                    <td className="py-1">{label}</td>
                    <td colSpan={4} className="text-muted-foreground">
                      {t("report.noRecords")}
                    </td>
                  </tr>,
                ];
              return rows.map((l, i) => (
                <tr key={l.id} className="border-b">
                  <td className="py-1">{i === 0 ? label : ""}</td>
                  <td>{l.takenAt.slice(0, 10)}</td>
                  <td>
                    {l.value} {l.unit}
                    {l.freshness !== "fresh" ? t("report.stale") : ""}
                  </td>
                  <td>{range(l, i18n)}</td>
                  <td className="font-medium">{flag(l, i18n)}</td>
                </tr>
              ));
            })}
          </tbody>
        </table>
      </Section>

      {(idwg.entries.length > 0 || idwg.currentDryWeightKg !== null) && (
        <Section title={t("report.hd")}>
          <p>{t("report.dryWeight", { value: idwg.currentDryWeightKg !== null ? `${idwg.currentDryWeightKg} ${t("unit.kg")}` : t("report.notRecorded") })}</p>
          <table className="w-full border-collapse">
            <thead>
              <tr className="border-b text-left">
                <th className="py-1">{t("report.session")}</th>
                <th>IDWG</th>
                <th>{t("report.percentDry")}</th>
                <th>{t("report.ufRate")}</th>
              </tr>
            </thead>
            <tbody>
              {idwg.entries.slice(-8).map((e) => (
                <tr key={e.sessionDate} className="border-b">
                  <td className="py-1">{e.sessionDate}</td>
                  <td>{e.idwgKg === null ? "—" : `+${e.idwgKg} ${t("unit.kg")}`}</td>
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
          <p className="text-xs text-muted-foreground">{t("report.alertsNote")}</p>
        </Section>
      )}

      {weights.records.length > 0 && (
        <Section title={t("report.weight")}>
          <p>
            {weights.records
              .slice(-8)
              .map((w) => `${w.measuredOn}: ${w.weightKg} ${t("unit.kg")}`)
              .join(" · ")}
          </p>
        </Section>
      )}

      {(bp.length > 0 || glucose.length > 0) && (
        <Section title={t("report.vitals")}>
          {bp.length > 0 && (
            <p>
              {t("report.bp")}{" "}
              {bp
                .slice(0, 8)
                .map((r) => `${r.measuredAt.slice(0, 10)} ${r.systolic}/${r.diastolic}${r.pulse !== null ? ` (${t("report.pulse", { n: r.pulse })})` : ""}`)
                .join(" · ")}
            </p>
          )}
          {glucose.length > 0 && (
            <p>
              {t("report.glucose")}{" "}
              {glucose
                .slice(0, 8)
                .map((r) => `${r.measuredAt.slice(0, 10)} ${r.value} ${r.unit} (${t(`glucose.${r.context}`)})`)
                .join(" · ")}
            </p>
          )}
          <p className="text-xs text-muted-foreground">{t("report.vitalsNote")}</p>
        </Section>
      )}

      {(m.diary.status === "complete" || m.diary.status === "incomplete") && (
        <Section title={t("report.diary", { days: m.diary.requiredDays, lookback: m.diary.lookbackDays })}>
          <p>
            {t("report.loggedDays", { n: m.diary.loggedDays })}
            {m.diary.status === "incomplete" ? t("report.incomplete") : ""}
          </p>
          {m.diary.groups.map((g) => (
            <p key={g.kind}>
              <span className="font-medium">
                {t(`group.${g.kind}`)} ({g.dates.join(", ")}):
              </span>{" "}
              {t("report.diaryLine", {
                energy: fmt(g.average.energy_kcal, t("unit.kcal"), i18n),
                protein: fmt(g.average.protein_g, t("unit.g"), i18n),
                perKg: g.perKg.proteinG !== null ? ` (${g.perKg.proteinG} ${t("unit.gPerKg")})` : "",
                sodium: fmt(g.average.sodium_mg, t("unit.mg"), i18n),
                potassium: fmt(g.average.potassium_mg, t("unit.mg"), i18n),
                phosphorus: fmt(g.average.phosphorus_mg, t("unit.mg"), i18n),
              })}
            </p>
          ))}
        </Section>
      )}

      <Section title={t("report.assessments")}>
        {m.reminders.map((r) => (
          <p key={r.kind}>
            {t(`assessment.${r.kind}`)}: {r.lastOn ? t("report.lastNext", { last: r.lastOn, next: r.dueOn ?? "—" }) : t("report.noRecords")}
            {r.overdue ? t("report.due") : ""}
          </p>
        ))}
        {assessments.length > 0 && (
          <ul className="list-disc pl-5">
            {assessments.slice(0, 10).map((a) => (
              <li key={a.id}>
                {a.assessedOn} · {t(`assessment.${a.kind}`)}
                {a.sgaRating ? `: ${a.sgaRating}` : ""}
                {a.stable !== null ? t(a.stable ? "report.stable" : "report.notStable") : ""}
                {a.note ? ` — ${a.note}` : ""}
              </li>
            ))}
          </ul>
        )}
        {m.pew.status === "evaluated" && m.pew.signals.length > 0 && (
          <p>{t("report.pewSignals", { text: m.pew.signals.map((s) => s.source.statement).join(" ") })}</p>
        )}
      </Section>

      <footer className="border-t pt-2 text-xs text-muted-foreground">
        {t("report.footer", { rules: `${targets.ruleset.key} v${targets.ruleset.version}, ${m.ruleset.key} v${m.ruleset.version}` })}
      </footer>
    </main>
  );
}
