import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, ArrowUpRight, Languages, Pill } from "lucide-react";
import { useEffect, useMemo, useRef } from "react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/app/AppShell";
import { ExportPdfButton } from "@/components/app/ExportPdfButton";
import { PanelCards, PanelTable } from "@/components/app/MetricPanels";
import { SectionHeader } from "@/components/app/SectionHeader";
import { WatchPill } from "@/components/app/WatchCard";
import { useWatch } from "@/hooks/use-watch";
import { ZoneBadge } from "@/components/app/ZoneBadge";
import { btnInk, btnQuiet, ic } from "@/components/app/styles";
import { LiquidHeart } from "@/components/craft/LiquidHeart";
import { fmtStamp } from "@/lib/health/format";
import { panelSummaries } from "@/lib/health/snapshot";
import { useGlucose, useHealth } from "@/lib/health/store";
import type { MetricGroup, Zone } from "@/lib/health/types";
import { GROUPS } from "@/lib/health/zones";

// What the Google Health round trip reports when it lands back here.
const WATCH_RETURNS = ["connected", "denied", "expired", "failed", "not_configured"] as const;
type WatchReturn = (typeof WATCH_RETURNS)[number];
const WATCH_RETURN_TEXT: Record<Exclude<WatchReturn, "connected">, string> = {
  denied: "Google Health was not connected, because access was not granted.",
  expired: "That connection attempt ran out of time. Start it again from Scan & Log.",
  failed: "Google Health could not be connected. Try again.",
  not_configured: "Google Health is not set up on the server yet.",
};

export const Route = createFileRoute("/_authenticated/")({
  validateSearch: (search: Record<string, unknown>): { panel?: MetricGroup; health?: WatchReturn } => {
    const panel = GROUPS.find((g) => g.key === search["panel"])?.key;
    const health = WATCH_RETURNS.find((h) => h === search["health"]);
    return { ...(panel ? { panel } : {}), ...(health ? { health } : {}) };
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
  // Shown in place of the page only while its code is still arriving.
  pendingComponent: PageSkeleton,
});

function Overview() {
  const { ready, failed, entries, snapshot, profile, loadSample } = useHealth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { sync } = useWatch();
  const glu = useGlucose();
  const returned = search.health;

  // Back from Google: say what happened once, read the watch straight away, and tidy the address.
  const handled = useRef(false);
  useEffect(() => {
    if (!returned || handled.current) return;
    handled.current = true;
    if (returned === "connected") {
      toast.success("Google Health connected. Reading your watch now.");
      sync();
    } else toast.error(WATCH_RETURN_TEXT[returned]);
    void navigate({ to: ".", search: (prev) => ({ ...(prev.panel ? { panel: prev.panel } : {}) }), replace: true, resetScroll: false });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned]);
  const panels = useMemo(
    () =>
      panelSummaries(snapshot, profile.sex).map((p) =>
        p.group !== "glycemic"
          ? p
          : {
              ...p,
              // Blood sugar is shown in the unit chosen in Settings; the stored value stays in mg/dL.
              rows: p.rows.map((r) =>
                r.id === "fasting_glucose" || r.id === "pp_glucose"
                  ? { ...r, unit: glu.label, range: glu.range(r.range), ...(r.value !== undefined ? { value: glu.show(Number(r.value)) } : {}) }
                  : r,
              ),
            },
      ),
    [snapshot, profile.sex, glu],
  );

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
    <div className="space-y-8">
      <section className="mx-auto max-w-4xl pt-2 text-center sm:pt-6">
        <div className="eyebrow">{profile.name} · full-body overview</div>
        <h1 className="heading mt-4 text-4xl leading-[1.12] sm:text-[3rem] sm:font-medium">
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
        <div className="mt-4 flex justify-center">
          <WatchPill />
        </div>
      </section>

      <section
        aria-label="Your record at a glance"
        className="relative isolate overflow-hidden rounded-[28px] border bg-card p-5 shadow-card sm:p-8"
      >
        <div
          aria-hidden
          className="pointer-events-none absolute -left-24 top-12 size-80 rounded-full bg-glow-a blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -right-16 -top-16 size-96 rounded-full bg-glow-b blur-3xl"
        />
        <div
          aria-hidden
          className="pointer-events-none absolute -bottom-32 left-1/3 size-72 rounded-full bg-glow-b blur-3xl"
        />

        <div className="relative flex items-center justify-between gap-4 text-xs">
          <span className="font-medium tracking-wide">
            ArogyaSync<span className="max-[399px]:hidden"> · your health record</span>
          </span>
          <Link
            to="/log"
            className="shrink-0 whitespace-nowrap rounded-full bg-primary px-5 py-2.5 font-medium max-md:py-3.5 text-primary-foreground shadow-card transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring"
          >
            Scan or log <ArrowUpRight className="ml-1 inline" size={13} strokeWidth={1.5} />
          </Link>
        </div>

        <div className="relative pb-4 pt-10 sm:pb-6 sm:pt-14">
          <h2 className="heading text-center text-[clamp(2.5rem,8vw,7rem)] font-medium leading-[1.05] tracking-[-0.055em]">
            Full-body health
          </h2>
          <div className="mt-6 flex items-center justify-center gap-3">
            <LiquidHeart
              zone={measured ? zone : "normal"}
              level={measured ? 0.2 + share * 0.66 : 0.12}
            />
            <div className="flex h-11 min-w-0 items-center gap-2.5 rounded-full border bg-card pl-4 pr-2 shadow-card">
              <span className="num text-lg font-semibold leading-none">
                {measured ? `${Math.round(share * 100)}%` : "–"}
              </span>
              {measured > 0 ? (
                <ZoneBadge zone={zone} />
              ) : (
                <span className="pr-2 text-xs text-muted-foreground">No values yet</span>
              )}
            </div>
          </div>
          <p className="mx-auto mt-3 max-w-xs text-center text-xs leading-relaxed text-muted-foreground">
            {measured
              ? "of your recorded values sit within their reference range"
              : "Your balance appears here once a value is recorded"}
          </p>

          <dl className="mt-8 grid grid-cols-2 gap-3 sm:mt-7 sm:grid-cols-[150px_150px_minmax(0,1fr)] lg:items-start lg:gap-4">
            <div className="rounded-2xl border bg-card p-4 shadow-pop lg:-rotate-2">
              <dt className="text-xs text-muted-foreground">Values recorded</dt>
              <dd className="num mt-2 text-3xl leading-none">{measured}</dd>
              <dd className="mt-2 text-xs text-muted-foreground">
                across {recorded} of {panels.length} panels
              </dd>
            </div>
            <div className="rounded-2xl bg-ink p-4 text-ink-foreground shadow-pop sm:translate-y-3 lg:rotate-2">
              <dt className="text-xs opacity-70">Outside range</dt>
              <dd className="num mt-2 text-3xl leading-none">{measured - inRange}</dd>
              <dd className="mt-2 text-xs opacity-70">
                {attention.length
                  ? `in ${attention.length} ${attention.length === 1 ? "panel" : "panels"}`
                  : "nothing to review"}
              </dd>
            </div>
            <div className="col-span-2 flex items-center justify-between gap-3 rounded-2xl border bg-card px-4 py-4 shadow-pop sm:col-span-1 sm:ml-auto sm:max-w-72 sm:flex-col sm:items-start sm:px-5 lg:-translate-y-2">
              <dt className="text-xs text-muted-foreground">Last record</dt>
              <dd className="num text-sm">{latest ? fmtStamp(latest) : "None yet"}</dd>
            </div>
          </dl>
        </div>

        <div className="relative mx-auto mt-3 flex max-w-lg flex-wrap items-center justify-center gap-3 sm:mt-6">
          <Link
            to="/kaya"
            className="group flex w-full min-w-0 items-center gap-3 rounded-full border bg-card py-2 pl-5 pr-2 shadow-pop outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
          >
            <span className="min-w-0 flex-1 truncate text-sm text-muted-foreground">
              Ask KayaSaiyam AI about these values
            </span>
            <span className="grid size-11 shrink-0 place-items-center rounded-full bg-primary text-primary-foreground transition-colors group-hover:bg-primary-hover">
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
        <SectionHeader
          id="panel-cards-title"
          title="Your checkup, panel by panel"
          subtitle="Seven panels with their latest values"
          className="mb-5"
          actions={
            <Link to="/log" className={btnQuiet}>
              Add a record
            </Link>
          }
        />
        <PanelCards panels={panels} active={active} />
      </section>

      <PanelTable panels={panels} active={active} />

      <section aria-labelledby="validation-title" className="grid gap-5 lg:grid-cols-2">
        <article className="surface p-5 sm:p-6">
          <SectionHeader
            id="validation-title"
            title="Certified by Dr. Prateek Jain"
            subtitle="Clinical validation · BHMS, Senior Homeopathic Consultant"
          />
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            Eight years of clinical experience in diabetes, high blood pressure, cancer and
            autoimmune support.
          </p>
        </article>
        <article className="surface p-5 sm:p-6">
          <SectionHeader
            title="Aligned with World Health Organization guidelines"
            subtitle="The systolic bands every blood pressure reading is placed in"
          />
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
        <SectionHeader
          id="roadmap-title"
          title="In development"
          subtitle="What the team is building next"
        />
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
