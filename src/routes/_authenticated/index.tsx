import { RecordCoverage } from "@/components/app/RecordCoverage";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ChevronRight, ArrowRight, Brain, Languages, Pill } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/app/AppShell";
import { ExportPdfButton, ExportPdfCheckboxes } from "@/components/app/ExportPdfButton";
import { PanelCards, PanelTable } from "@/components/app/MetricPanels";
import { SectionHeader } from "@/components/app/SectionHeader";
import { useCare } from "@/lib/health/care-store";
import { WatchPill } from "@/components/app/WatchCard";
import { useWatch } from "@/hooks/use-watch";
import { ZoneBadge } from "@/components/app/ZoneBadge";
import { btnPrimary, btnQuiet, ic } from "@/components/app/styles";
import { LiquidHeart } from "@/components/craft/LiquidHeart";
import { fmtStamp } from "@/lib/health/format";
import { questionDraft } from "@/lib/health/kaya";
import { computeHealthScore, panelSummaries } from "@/lib/health/snapshot";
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
  const care = useCare();
  const daily = care.data?.summary.at(-1);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { sync } = useWatch();
  const glu = useGlucose();
  const returned = search.health;
  const [question, setQuestion] = useState("");
  const [includeCare, setIncludeCare] = useState(false);
  const [includeNutrition, setIncludeNutrition] = useState(false);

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
  const health = computeHealthScore(panels, snapshot);
  const recorded = panels.filter((p) => p.measured > 0).length;
  const latest = entries[0]?.at;
  const active = search.panel ?? "vitals";

  return (
    <div className="space-y-8">
      <section
        aria-label="Your record at a glance"
        className="relative isolate overflow-hidden rounded-[28px] border bg-card p-5 shadow-card sm:p-7"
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

        {/* Compact header row: title + report/watch pill on left, health score + primary CTA on right */}
        <div className="relative flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2.5 text-xs">
              <span className="font-medium tracking-wide text-muted-foreground">
                ArogyaSync<span className="max-[399px]:hidden"> · your health record</span>
              </span>
              <WatchPill />
            </div>
            <h1 className="heading mt-2 text-[clamp(2rem,4.5vw,3rem)] font-semibold leading-[1.06] tracking-[-0.04em]">
              Full-body health
            </h1>
            <p className="mt-1.5 text-sm leading-relaxed text-muted-foreground">
              {failed
                ? "Your records could not be loaded. Check your connection and reload the page."
                : health.bmiOnly
                  ? health.context
                  : measured
                    ? "Your health overview is up to date"
                    : "Start your record with a reading or a lab report."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 lg:shrink-0">
            <div
              className="inline-flex min-h-[52px] min-w-0 items-center gap-3 rounded-2xl border border-border bg-card px-3.5 py-2 shadow-pop ring-1 ring-primary/10 backdrop-blur-sm dark:bg-secondary/80 dark:ring-primary/20"
              title={health.context}
            >
              <LiquidHeart
                naked
                neutral={health.score === null}
                size={30}
                zone={health.zone ?? "normal"}
                level={health.score !== null ? health.score / 100 : 0}
              />
              <div className="leading-none">
                <div className="text-[10px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
                  {health.bmiOnly ? "BMI baseline" : "Health score"}
                </div>
                <div className="num mt-0.5 text-xl font-semibold leading-none text-foreground">
                  {health.score !== null ? `${health.score}%` : "N/A"}
                </div>
              </div>
              {health.zone !== null ? (
                <ZoneBadge zone={health.zone} />
              ) : (
                <span className="inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full bg-secondary px-2.5 text-xs font-medium text-muted-foreground">
                  <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/60" />
                  {health.label}
                </span>
              )}
            </div>
            <Link to="/log" className={`${btnPrimary} h-11 shrink-0`}>
              Add a record
              <ArrowRight {...ic} />
            </Link>
          </div>
        </div>

        {/* Unified 3-metric stat row: crisp cohesive surfaces, restrained WCAG AA amber pill only */}
        <dl className="relative mt-5 grid grid-cols-1 gap-3 sm:grid-cols-3 sm:gap-3.5">
          <div className="rounded-2xl border border-border/80 bg-card/85 px-4 py-3.5 backdrop-blur-sm transition-colors hover:border-primary/25 dark:bg-card/80">
            <dt className="text-xs font-medium text-muted-foreground">Values recorded</dt>
            <dd className="num mt-1.5 text-2xl font-semibold leading-none sm:text-[1.75rem]">
              {measured}
            </dd>
            <dd className="mt-1.5 text-xs text-muted-foreground">
              across {recorded} of {panels.length} panels
            </dd>
          </div>
          <div className="rounded-2xl border border-border/80 bg-card/85 px-4 py-3.5 backdrop-blur-sm transition-colors hover:border-primary/25 dark:bg-card/80">
            <dt className="flex items-center justify-between gap-2 text-xs font-medium text-muted-foreground">
              <span>Outside range</span>
              {measured > inRange && (
                <span className="inline-flex items-center gap-1 rounded-full bg-zone-borderline-tint px-2 py-0.5 text-[10.5px] font-medium text-zone-borderline">
                  <span aria-hidden className="size-1.5 rounded-full bg-chart-2" />
                  Review
                </span>
              )}
            </dt>
            <dd className="num mt-1.5 text-2xl font-semibold leading-none sm:text-[1.75rem]">
              {measured - inRange}
            </dd>
            <dd className="mt-1.5 text-xs text-muted-foreground">
              {attention.length
                ? `in ${attention.length} ${attention.length === 1 ? "panel" : "panels"}`
                : "nothing to review"}
            </dd>
          </div>
          <div className="rounded-2xl border border-border/80 bg-card/85 px-4 py-3.5 backdrop-blur-sm transition-colors hover:border-primary/25 dark:bg-card/80">
            <dt className="text-xs font-medium text-muted-foreground">Last updated</dt>
            <dd className="num mt-1.5 truncate text-xl font-semibold leading-tight sm:text-2xl">
              {latest ? fmtStamp(latest) : "None yet"}
            </dd>
            <dd className="mt-1.5 text-xs text-muted-foreground">
              {measured ? `${inRange} of ${measured} in normal range` : "Ready for your first log"}
            </dd>
          </div>
        </dl>

        {/* Quick-Ask + actions in cols 1–2; export checkboxes flush under Last updated (col 3) */}
        <div className="relative mt-4 grid grid-cols-1 items-start gap-3 sm:grid-cols-3 sm:gap-3.5">
          <div
            className={
              measured > 0
                ? "flex min-w-0 flex-col gap-2.5 sm:col-span-2"
                : "flex min-w-0 flex-col gap-2.5 sm:col-span-3 lg:flex-row lg:items-center"
            }
          >
            <form
              aria-label="Ask KayaSaiyam AI about these values"
              onSubmit={(e) => {
                e.preventDefault();
                const prompt = questionDraft(question);
                if (prompt) void navigate({ to: "/kaya", search: { prompt } });
              }}
              className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-input bg-card/90 py-1 pl-4 pr-1.5 backdrop-blur-sm transition-colors focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-ring/20 dark:bg-card/80"
            >
              <Brain {...ic} aria-hidden className="shrink-0 text-muted-foreground" />
              <input
                type="text"
                aria-label="Ask KayaSaiyam AI about these values"
                placeholder="Ask KayaSaiyam AI about these values..."
                value={question}
                maxLength={500}
                onChange={(e) => setQuestion(e.target.value)}
                className="h-10 min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground/70 md:text-sm"
              />
              <button
                type="submit"
                aria-label="Send question to KayaSaiyam AI"
                disabled={!questionDraft(question)}
                className="inline-flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-hidden transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40"
              >
                <ArrowRight {...ic} />
              </button>
            </form>
            <div className="flex flex-wrap items-center gap-2.5">
              {measured > 0 ? (
                <>
                  <ExportPdfButton
                    hideCheckboxes
                    includeCare={includeCare}
                    includeNutrition={includeNutrition}
                    label="Export report for doctor"
                  />
                  <Link to="/trends" className={`${btnQuiet} h-11 shrink-0`}>
                    View trends
                  </Link>
                </>
              ) : (
                <button
                  type="button"
                  className={`${btnQuiet} h-11 shrink-0`}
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
          </div>
          {measured > 0 && (
            <div className="sm:col-start-3">
              <ExportPdfCheckboxes
                includeCare={includeCare}
                onIncludeCareChange={setIncludeCare}
                includeNutrition={includeNutrition}
                onIncludeNutritionChange={setIncludeNutrition}
              />
            </div>
          )}
        </div>
      </section>

      <section aria-labelledby="panel-cards-title">
        <SectionHeader
          id="panel-cards-title"
          title="Your checkup, panel by panel"
          subtitle="Seven panels with their latest values and a health summary"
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

      <section aria-labelledby="validation-title" className="grid items-start gap-5 lg:grid-cols-2">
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
            subtitle="How systolic blood pressure readings are categorized"
          />
          <dl className="mt-4 grid gap-px overflow-hidden rounded-lg border bg-border text-sm">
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
          title="Daily care tools"
          subtitle="Voice logging and quiet tablet schedules, ready to use"
        />
        <ul className="mt-5 grid gap-4 sm:grid-cols-2">
          <li><Link to="/log" search={{mode:"voice"}} className="surface group flex h-full items-start gap-4 p-5 outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-royal text-royal"><Languages size={18} strokeWidth={1.5}/></span>
            <div className="min-w-0 flex-1"><h3 className="font-medium">Hindi and Hinglish voice</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">Speak in Hindi, Hinglish, or English. Review every reading before saving.</p></div>
            <ChevronRight size={18} className="mt-1 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1"/>
          </Link></li>
          <li><Link to="/pills" className="surface group flex h-full items-start gap-4 p-5 outline-hidden focus-visible:ring-2 focus-visible:ring-ring">
            <span className="grid size-10 shrink-0 place-items-center rounded-full border-[1.5px] border-royal text-royal"><Pill size={18} strokeWidth={1.5}/></span>
            <div className="min-w-0 flex-1"><h3 className="font-medium">Smart pill reminders</h3><p className="mt-1 text-sm leading-relaxed text-muted-foreground">{care.loading ? "Reading your pill schedule…" : care.failed ? "Open your schedule to retry" : daily?.total ? `${daily.taken} of ${daily.total} doses taken today` : "Scan a prescription or add a tablet"}</p></div>
            <ChevronRight size={18} className="mt-1 shrink-0 text-muted-foreground transition-transform group-hover:translate-x-1"/>
          </Link></li>
        </ul>
      </section>
      <RecordCoverage />
    </div>
  );
}
