import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Languages, Pill } from "lucide-react";
import { useMemo } from "react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/app/AppShell";
import { ExportPdfButton } from "@/components/app/ExportPdfButton";
import { PanelCards, PanelTable } from "@/components/app/MetricPanels";
import { ZoneBadge } from "@/components/app/ZoneBadge";
import { btnInk, btnQuiet, ic } from "@/components/app/styles";
import { LiquidHeart } from "@/components/craft/LiquidHeart";
import { fmtStamp } from "@/lib/health/format";
import { panelSummaries } from "@/lib/health/snapshot";
import { useHealth } from "@/lib/health/store";
import type { MetricGroup, Zone } from "@/lib/health/types";
import { GROUPS } from "@/lib/health/zones";

export const Route = createFileRoute("/_authenticated/")({
  validateSearch: (search: Record<string, unknown>): { panel?: MetricGroup } => {
    const panel = GROUPS.find((g) => g.key === search["panel"])?.key;
    return panel ? { panel } : {};
  },
  head: () => ({
    meta: [
      { title: "Overview — ArogyaSync" },
      {
        name: "description",
        content:
          "Your full-body checkup at a glance: vitals, sugar, lipids, liver, kidney, blood count, thyroid and vitamins against their reference ranges.",
      },
      { property: "og:title", content: "Overview — ArogyaSync" },
      {
        property: "og:description",
        content: "A balanced full-body overview against WHO and clinical reference ranges.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Overview,
});

function Overview() {
  const { ready, failed, entries, snapshot, profile, loadSample } = useHealth();
  const search = Route.useSearch();
  const panels = useMemo(() => panelSummaries(snapshot, profile.sex), [snapshot, profile.sex]);

  if (!ready) return <PageSkeleton />;

  const measured = panels.reduce((n, p) => n + p.measured, 0);
  const inRange = panels.reduce((n, p) => n + p.inRange, 0);
  const attention = panels.filter((p) => p.zone && p.zone !== "normal");
  const share = measured ? inRange / measured : 0;
  const zone: Zone = share >= 0.8 ? "normal" : share >= 0.5 ? "borderline" : "danger";
  const recorded = panels.filter((p) => p.measured > 0).length;
  const latest = entries[0]?.at;
  const active = search.panel ?? "vitals";

  return (
    <div className="grid gap-10">
      <section className="mx-auto max-w-3xl pt-2 text-center sm:pt-6">
        <div className="eyebrow">{profile.name} · full-body overview</div>
        <h1 className="heading mt-4 text-4xl leading-[1.08] sm:text-[3.25rem]">
          {failed
            ? "Your records could not be loaded."
            : measured
              ? `${inRange} of ${measured} recorded values are within range.`
              : "Start your record with a reading or a lab report."}
        </h1>
        <p className="mx-auto mt-4 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
          {failed
            ? "Check your connection and reload the page."
            : measured
              ? attention.length
                ? `${attention.length > 3 ? `${attention.length} of ${panels.length} panels` : attention.map((p) => p.label).join(", ")} ${attention.length === 1 ? "has" : "have"} values outside the reference range.${latest ? ` Last record ${fmtStamp(latest).toLowerCase()}.` : ""}`
                : `Every panel you have recorded is within its reference range.${latest ? ` Last record ${fmtStamp(latest).toLowerCase()}.` : ""}`
              : "Log vitals by hand, or upload a lab report PDF and review the values it finds. Each one is placed against its reference range."}
        </p>
        <Link to="/log" className={`${btnInk} mt-7`}>
          Log or scan
          <ArrowRight {...ic} />
        </Link>
      </section>

      <section
        aria-label="Your record at a glance"
        className="relative overflow-hidden rounded-[28px] border bg-card p-6 shadow-card sm:p-10"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -left-28 -top-28 size-80 rounded-full bg-glow-a blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-28 top-1/4 size-96 rounded-full bg-glow-b blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-glow-b blur-3xl"
        />

        <div className="relative grid gap-8 lg:grid-cols-2 lg:items-center lg:gap-12">
          <div className="flex items-center gap-6">
            <LiquidHeart
              zone={measured ? zone : "normal"}
              level={measured ? 0.2 + share * 0.66 : 0.12}
              size={112}
            />
            <div className="min-w-0">
              <div className="num text-6xl leading-none sm:text-7xl">
                {measured ? `${Math.round(share * 100)}%` : "–"}
              </div>
              <p className="mt-3 text-sm leading-relaxed text-muted-foreground">
                {measured
                  ? "of your recorded values sit within their reference range"
                  : "No values recorded yet"}
              </p>
              {measured > 0 && <ZoneBadge zone={zone} className="mt-3" />}
            </div>
          </div>

          <dl className="grid grid-cols-2 gap-3 sm:gap-4">
            <div className="rounded-2xl border bg-card p-4 shadow-pop sm:p-5">
              <dt className="text-xs text-muted-foreground">Values recorded</dt>
              <dd className="num mt-2 text-3xl leading-none">{measured}</dd>
              <dd className="mt-2 text-xs text-muted-foreground">
                across {recorded} of {panels.length} panels
              </dd>
            </div>
            <div className="rounded-2xl bg-ink p-4 text-ink-foreground shadow-pop sm:translate-y-4 sm:p-5">
              <dt className="text-xs opacity-70">Outside range</dt>
              <dd className="num mt-2 text-3xl leading-none">{measured - inRange}</dd>
              <dd className="mt-2 text-xs opacity-70">
                {attention.length
                  ? `in ${attention.length} ${attention.length === 1 ? "panel" : "panels"}`
                  : "nothing to review"}
              </dd>
            </div>
            <div className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-3.5 shadow-pop sm:mt-4 sm:px-5">
              <dt className="text-xs text-muted-foreground">Last record</dt>
              <dd className="num text-sm">{latest ? fmtStamp(latest) : "None yet"}</dd>
            </div>
          </dl>
        </div>

        <div className="relative mt-8 flex flex-wrap items-center gap-3 sm:mt-10">
          <Link
            to="/kaya"
            className="group flex min-w-0 flex-1 basis-72 items-center gap-3 rounded-full border bg-card py-1.5 pl-5 pr-1.5 shadow-pop outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              Ask KayaSaiyam AI about these values
            </span>
            <span className="grid size-10 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-colors group-hover:bg-primary-hover">
              <ArrowUpRight {...ic} />
            </span>
          </Link>
          {measured > 0 && (
            <div className="w-full sm:w-68">
              <ExportPdfButton />
            </div>
          )}
          {measured > 0 ? (
            <Link to="/trends" className={`${btnQuiet} h-11`}>
              Open trends
            </Link>
          ) : (
            <button
              type="button"
              className={`${btnQuiet} h-11`}
              onClick={() =>
                void loadSample().then((ok) => {
                  if (!ok) toast.error("The sample records could not be added. Try again.");
                })
              }
            >
              Load sample records
            </button>
          )}
        </div>
      </section>

      <section aria-labelledby="panel-cards-title">
        <div className="eyebrow">Seven panels · latest values</div>
        <h2 id="panel-cards-title" className="mb-5 mt-1.5 heading text-3xl leading-tight">
          Your checkup, panel by panel
        </h2>
        <PanelCards panels={panels} active={active} />
      </section>

      <PanelTable panels={panels} active={active} />

      <section aria-labelledby="validation-title" className="grid gap-4 lg:grid-cols-2">
        <article className="surface p-6 sm:p-7">
          <div className="eyebrow">Clinical validation</div>
          <h2 id="validation-title" className="mt-2 heading text-3xl leading-tight">
            Certified by Dr. Prateek Jain
          </h2>
          <p className="num mt-2 text-xs text-muted-foreground">
            BHMS · Senior Homeopathic Consultant
          </p>
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            Eight years of clinical experience in diabetes, high blood pressure, cancer and
            autoimmune support.
          </p>
        </article>
        <article className="surface p-6 sm:p-7">
          <div className="eyebrow">Benchmarks</div>
          <h2 className="mt-2 heading text-3xl leading-tight">
            Aligned with World Health Organization guidelines
          </h2>
          <dl className="mt-5 grid gap-px overflow-hidden rounded-lg border bg-border text-sm">
            {(
              [
                ["normal", "< 125 mmHg"],
                ["borderline", "125–140 mmHg"],
                ["danger", "> 140 mmHg"],
              ] as const
            ).map(([z, range]) => (
              <div key={z} className="flex items-center justify-between gap-3 bg-card px-4 py-3">
                <dt>
                  <ZoneBadge zone={z} />
                </dt>
                <dd className="num">{range} systolic</dd>
              </div>
            ))}
          </dl>
        </article>
      </section>

      <section aria-labelledby="roadmap-title">
        <div className="eyebrow">Roadmap</div>
        <h2 id="roadmap-title" className="mt-1.5 heading text-3xl leading-tight">
          In development
        </h2>
        <ul className="mt-5 grid gap-4 sm:grid-cols-2">
          <li className="surface flex gap-4 p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-primary text-primary">
              <Languages size={18} strokeWidth={1.5} />
            </span>
            <div>
              <h3 className="font-medium">Hindi and Hinglish voice</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                Say a reading aloud, the way you would tell a family member, and have it logged.
                Built on the browser's own speech recognition.
              </p>
            </div>
          </li>
          <li className="surface flex gap-4 p-5">
            <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-primary text-primary">
              <Pill size={18} strokeWidth={1.5} />
            </span>
            <div>
              <h3 className="font-medium">Smart pill reminders</h3>
              <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
                A quiet daily schedule for your tablets, read from the prescriptions you have
                already scanned.
              </p>
            </div>
          </li>
        </ul>
      </section>
    </div>
  );
}
