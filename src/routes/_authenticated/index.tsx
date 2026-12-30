import { RecordCoverage } from "@/components/app/RecordCoverage";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Brain } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/app/AppShell";
import { ExportPdfButton, ExportPdfCheckboxes, DoctorVisit14DayButton } from "@/components/app/ExportPdfButton";
import { EmergencyCareModal, EmergencyQrTrigger } from "@/components/app/EmergencyCareCard";
import { ResidencyBadge } from "@/components/app/ResidencyBadge";
import { PanelCards, PanelTable } from "@/components/app/MetricPanels";
import { SectionHeader } from "@/components/app/SectionHeader";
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
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const { sync } = useWatch();
  const glu = useGlucose();
  const returned = search.health;
  const [question, setQuestion] = useState("");
  const [includeCare, setIncludeCare] = useState(false);
  const [includeNutrition, setIncludeNutrition] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);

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

  // Memoize hero aggregations so typing in Quick-Ask or toggling PDF options never recomputes scores.
  const summary = useMemo(() => {
    const measured = panels.reduce((n, p) => n + p.measured, 0);
    const inRange = panels.reduce((n, p) => n + p.inRange, 0);
    const attention = panels.filter((p) => p.zone && p.zone !== "normal");
    const health = computeHealthScore(panels, snapshot, entries);
    const recorded = panels.filter((p) => p.measured > 0).length;
    return { measured, inRange, attention, health, recorded, latest: entries[0]?.at };
  }, [panels, snapshot, entries]);

  if (!ready) return <PageSkeleton />;

  const { measured, inRange, attention, health, recorded, latest } = summary;
  const active = search.panel ?? "vitals";

  return (
    <div className="space-y-6 md:space-y-8">
      <section
        aria-label="Your record at a glance"
        className="rounded-[28px] border border-border/80 bg-card p-5 shadow-card dark:bg-surface-mobile max-md:border-0 max-md:p-4 max-md:shadow-mobile md:p-7 lg:p-8"
      >
        {/* Top row: eyebrow + compact WatchPill + title on left, single-line Health Score pill + CTA on right */}
        <div className="flex flex-col gap-5 border-b border-border/70 pb-6 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="font-brand text-xs font-medium text-muted-foreground">
                ArogyaSync<span className="max-[399px]:hidden"> · your health record</span>
              </span>
              <WatchPill />
            </div>
            <h1 className="heading text-[clamp(2rem,4vw,2.5rem)] font-bold leading-[1.1] tracking-[-0.03em]">
              Full-body health
            </h1>
            <p className="text-sm leading-relaxed text-muted-foreground">
              {failed
                ? "Your records could not be loaded. Check your connection and reload the page."
                : !health.hasBloodReport && measured > 0
                  ? health.context
                  : measured
                    ? "Your health overview is up to date"
                    : "Start your record with a reading or a lab report."}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 lg:shrink-0">
            <div
              className="inline-flex min-h-11 min-w-0 items-center gap-2.5 rounded-full border border-border/80 bg-secondary/75 py-1.5 pl-2 pr-3.5 max-sm:px-3"
              title={health.context}
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full bg-card">
                <LiquidHeart
                  naked
                  neutral={health.score === null}
                  size={20}
                  zone={health.zone ?? "normal"}
                  level={health.score !== null ? health.score / 100 : 0}
                />
              </span>
              <span className="font-brand text-[11px] font-medium uppercase tracking-[0.05em] text-muted-foreground max-[399px]:hidden">
                Health score
              </span>
              <span className="num text-lg font-bold leading-none text-foreground">
                {health.score !== null ? `${health.score}%` : "N/A"}
              </span>
              {health.zone !== null ? (
                <ZoneBadge zone={health.zone} className="h-6 px-2.5 text-[11px]" />
              ) : (
                <span className="inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full bg-card px-2.5 text-[11px] font-medium text-muted-foreground">
                  <span className="size-1.5 shrink-0 rounded-full bg-muted-foreground/60" />
                  {health.label}
                </span>
              )}
            </div>
            <Link to="/log" className={`${btnPrimary} no-print h-11 shrink-0 px-5`}>
              Add a record
              <ArrowRight {...ic} />
            </Link>
          </div>
        </div>

        {/* Middle row: 3 equal hairline-bordered stat cards (inset-divided single tonal well on mobile) */}
        <dl className="grid grid-cols-1 divide-y divide-border/70 py-5 md:grid-cols-3 md:gap-4 md:divide-y-0 md:py-6">
          <div className="min-w-0 px-1 py-3.5 first:pt-0 md:rounded-2xl md:border md:border-border/80 md:bg-card md:p-5">
            <dt className="font-brand text-xs font-medium text-muted-foreground">Values recorded</dt>
            <dd className="num mt-2 text-[1.75rem] font-bold leading-none text-foreground">
              {measured}
            </dd>
            <dd className="mt-2 text-xs text-muted-foreground">
              across <span className="num">{recorded}</span> of <span className="num">{panels.length}</span> panels
            </dd>
          </div>
          <div className="min-w-0 px-1 py-3.5 md:rounded-2xl md:border md:border-border/80 md:bg-card md:p-5">
            <dt className="flex items-center justify-between gap-2 font-brand text-xs font-medium text-muted-foreground">
              <span>Outside range</span>
              {measured > inRange && (
                <span className="inline-flex items-center gap-1.5 rounded-full bg-zone-borderline-tint px-2.5 py-0.5 text-[11px] font-medium text-zone-borderline">
                  <span aria-hidden className="size-1.5 rounded-full bg-zone-borderline" />
                  Review
                </span>
              )}
            </dt>
            <dd className="num mt-2 text-[1.75rem] font-bold leading-none text-foreground">
              {measured - inRange}
            </dd>
            <dd className="mt-2 text-xs text-muted-foreground">
              {attention.length ? (
                <>
                  in <span className="num">{attention.length}</span> {attention.length === 1 ? "panel" : "panels"}
                </>
              ) : (
                "nothing to review"
              )}
            </dd>
          </div>
          <div className="min-w-0 px-1 py-3.5 last:pb-0 md:rounded-2xl md:border md:border-border/80 md:bg-card md:p-5">
            <dt className="font-brand text-xs font-medium text-muted-foreground">Last updated</dt>
            <dd className="num mt-2 truncate text-[1.6rem] font-bold leading-tight text-foreground md:text-[1.35rem] lg:text-[1.6rem]">
              {latest ? fmtStamp(latest) : "None yet"}
            </dd>
            <dd className="mt-2 text-xs text-muted-foreground">
              {measured ? (
                <>
                  <span className="num">{inRange}</span> of <span className="num">{measured}</span> in normal range
                </>
              ) : (
                "Ready for your first log"
              )}
            </dd>
          </div>
        </dl>

        {/* Bottom row: Quick-Ask + clean action row (8 cols) | open custom checkboxes (4 cols) */}
        <div className="grid grid-cols-1 items-start gap-5 pt-1 lg:grid-cols-12 lg:gap-6">
          <div className={measured > 0 ? "flex min-w-0 flex-col gap-3.5 lg:col-span-8" : "flex min-w-0 flex-col gap-3.5 lg:col-span-12"}>
            <form
              aria-label="Ask KayaSaiyam AI about these values"
              onSubmit={(e) => {
                e.preventDefault();
                const prompt = questionDraft(question);
                if (prompt) void navigate({ to: "/kaya", search: { prompt } });
              }}
              className="flex min-w-0 flex-1 items-center gap-2.5 rounded-full border border-border/80 bg-secondary/70 py-1.5 pl-2.5 pr-1.5 transition-colors focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-ring/20"
            >
              <span className="grid size-8 shrink-0 place-items-center rounded-full border border-border/70 bg-card text-royal">
                <Brain {...ic} aria-hidden />
              </span>
              <input
                type="text"
                aria-label="Ask KayaSaiyam AI about these values"
                placeholder="Ask KayaSaiyam AI about these values..."
                value={question}
                maxLength={500}
                onChange={(e) => setQuestion(e.target.value)}
                className="h-9 min-w-0 flex-1 bg-transparent text-base outline-hidden placeholder:text-muted-foreground/80 md:text-sm"
              />
              <button
                type="submit"
                aria-label="Send question to KayaSaiyam AI"
                disabled={!questionDraft(question)}
                className="inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-hidden transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 max-md:size-11"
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
                    label="Export 30-Day PDF"
                  />
                  <DoctorVisit14DayButton variant="quiet" />
                  <EmergencyQrTrigger onClick={() => setQrOpen(true)} />
                  <Link
                    to="/trends"
                    className="no-print inline-flex h-10 shrink-0 items-center gap-1 rounded-full px-3 font-brand text-[13px] font-medium text-primary outline-hidden transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ring max-md:h-11"
                  >
                    View trends
                    <ArrowRight size={15} strokeWidth={1.75} aria-hidden />
                  </Link>
                </>
              ) : (
                <>
                  <EmergencyQrTrigger onClick={() => setQrOpen(true)} />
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
                </>
              )}
            </div>
            <div>
              <ResidencyBadge />
            </div>
          </div>
          {measured > 0 && (
            <div className="lg:col-span-4 lg:pl-2">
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
      <EmergencyCareModal open={qrOpen} onOpenChange={setQrOpen} />

      <section aria-labelledby="panel-cards-title">
        <SectionHeader
          id="panel-cards-title"
          title="Your checkup, panel by panel"
          subtitle={`${panels.length === 8 ? "Eight" : panels.length} panels with their latest values and a health summary`}
          className="mb-5"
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
          <dl className="mt-4 grid divide-y divide-border/70 text-sm md:gap-px md:divide-y-0 md:overflow-hidden md:rounded-lg md:border md:bg-border">
            {(
              [
                ["normal", "< 125 mmHg"],
                ["borderline", "125–140 mmHg"],
                ["danger", "> 140 mmHg"],
              ] as const
            ).map(([z, range]) => (
              <div key={z} className="flex items-center justify-between gap-3 bg-transparent px-0 py-3 md:bg-card md:px-4">
                <dt>
                  <ZoneBadge zone={z} />
                </dt>
                <dd className="num">{range} systolic</dd>
              </div>
            ))}
          </dl>
        </article>
      </section>
      <RecordCoverage />
    </div>
  );
}
