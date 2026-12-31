import {
  MEDICAL_REVIEWER,
  REFERENCE_GUIDELINES,
  UX_LITERACY_REVIEWER,
} from "@/lib/clinical-attribution";
import { RecordCoverage } from "@/components/app/RecordCoverage";
import { createFileRoute, Link } from "@tanstack/react-router";
import { ArrowRight, Brain, CheckCircle2, FileText, Share2, TrendingUp } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { PageSkeleton } from "@/components/app/AppShell";
import { EmergencyCareModal } from "@/components/app/EmergencyCareCard";
import { PanelCards, PanelTable } from "@/components/app/MetricPanels";
import { ReportSourceViewer } from "@/components/app/ReportSourceViewer";
import { ResidencyBadge } from "@/components/app/ResidencyBadge";
import { ScoreBreakdownModal } from "@/components/app/ScoreBreakdownModal";
import { SectionHeader } from "@/components/app/SectionHeader";
import { ShareWithDoctorModal } from "@/components/app/ShareWithDoctorModal";
import { WatchPill } from "@/components/app/WatchCard";
import { useWatch } from "@/hooks/use-watch";
import { ZoneBadge } from "@/components/app/ZoneBadge";
import { btnPrimary, btnQuiet, ic } from "@/components/app/styles";
import { LiquidHeart } from "@/components/craft/LiquidHeart";
import { fmtStamp } from "@/lib/health/format";
import { questionDraft } from "@/lib/health/kaya";
import {
  buildAttentionItems,
  computeHealthScore,
  computeScoreBreakdown,
  panelSummaries,
  type AttentionItem,
} from "@/lib/health/snapshot";
import { useGlucose, useHealth } from "@/lib/health/store";
import type { MetricGroup } from "@/lib/health/types";
import { GROUPS } from "@/lib/health/zones";
import { cn } from "@/lib/utils";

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
          "See what needs attention first, review your checkup panels against WHO, AHA, and ICMR-NIN reference ranges, and share summaries with your doctor.",
      },
      { property: "og:title", content: "Overview — ArogyaSync" },
      {
        property: "og:description",
        content: "A calm, attention-first full-body health overview.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: Overview,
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
  const [shareOpen, setShareOpen] = useState(false);
  const [scoreOpen, setScoreOpen] = useState(false);
  const [qrOpen, setQrOpen] = useState(false);
  const [sourceItem, setSourceItem] = useState<AttentionItem | null>(null);

  const handled = useRef(false);
  useEffect(() => {
    if (!returned || handled.current) return;
    handled.current = true;
    if (returned === "connected") {
      toast.success("Google Health connected. Reading your watch now.");
      sync();
    } else toast.error(WATCH_RETURN_TEXT[returned]);
    void navigate({
      to: ".",
      search: (prev) => ({ ...(prev.panel ? { panel: prev.panel } : {}) }),
      replace: true,
      resetScroll: false,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [returned]);

  const panels = useMemo(
    () =>
      panelSummaries(snapshot, profile.sex).map((p) =>
        p.group !== "glycemic"
          ? p
          : {
              ...p,
              rows: p.rows.map((r) =>
                r.id === "fasting_glucose" || r.id === "pp_glucose"
                  ? {
                      ...r,
                      unit: glu.label,
                      range: glu.range(r.range),
                      ...(r.value !== undefined ? { value: glu.show(Number(r.value)) } : {}),
                    }
                  : r,
              ),
            },
      ),
    [snapshot, profile.sex, glu],
  );

  const summary = useMemo(() => {
    const measured = panels.reduce((n, p) => n + p.measured, 0);
    const inRange = panels.reduce((n, p) => n + p.inRange, 0);
    const recorded = panels.filter((p) => p.measured > 0).length;
    const health = computeHealthScore(panels, snapshot, entries);
    const breakdown = computeScoreBreakdown(panels, snapshot, entries);
    const attention = buildAttentionItems(entries, panels);
    return { measured, inRange, recorded, health, breakdown, attention, latest: entries[0]?.at };
  }, [panels, snapshot, entries]);

  if (!ready) return <PageSkeleton />;

  const { measured, inRange, recorded, health, breakdown, attention, latest } = summary;
  const active = search.panel ?? "vitals";

  const openAttentionItem = (item: AttentionItem) => {
    if (item.sourceEntryId && (item.hasProvenance || item.sourceTitle)) {
      setSourceItem(item);
      return;
    }
    const metric =
      item.id === "bp"
        ? "bp"
        : item.id === "fasting_glucose" || item.id === "pp_glucose"
          ? "glucose"
          : item.id === "heart_rate"
            ? "heartRate"
            : item.id === "spo2"
              ? "spo2"
              : undefined;
    void navigate({ to: "/trends", search: metric ? { m: metric } : {} });
  };

  return (
    <div className="space-y-6 md:space-y-8">
      {/* Slimmed Overview Header Card: title + compact tappable Score pill + Share with doctor + Add a record */}
      <section
        aria-label="Your record at a glance"
        className="rounded-[28px] border border-border/80 bg-card p-5 shadow-card dark:bg-surface-mobile max-md:border-0 max-md:p-4 max-md:shadow-mobile md:p-7"
      >
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div className="min-w-0 space-y-1.5">
            <div className="flex flex-wrap items-center gap-2">
              <WatchPill />
              {latest && (
                <span className="num text-xs text-muted-foreground">
                  Updated {fmtStamp(latest)}
                </span>
              )}
            </div>
            <h1 className="heading text-[clamp(1.85rem,3.6vw,2.35rem)] font-bold leading-[1.1] tracking-[-0.03em]">
              Full-body health
            </h1>
            {failed ? (
              <p className="text-sm text-zone-danger">
                Your records could not be loaded. Check your connection and reload the page.
              </p>
            ) : (
              <p className="text-sm text-muted-foreground">
                {measured > 0 ? (
                  <>
                    <span className="num font-medium text-foreground">{inRange}</span> of{" "}
                    <span className="num font-medium text-foreground">{measured}</span> values in
                    range across <span className="num">{recorded}</span> of{" "}
                    <span className="num">{panels.length}</span> panels
                  </>
                ) : (
                  "Start your record with a reading or a lab report."
                )}
              </p>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 lg:shrink-0">
            {/* Compact secondary interactive Health Score pill -> opens transparent Score Breakdown */}
            <button
              type="button"
              data-score-pill
              onClick={() => setScoreOpen(true)}
              title="See how this Health Score is calculated"
              className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border/80 bg-secondary/75 py-1.5 pl-2 pr-3.5 outline-hidden transition-colors hover:border-primary/45 focus-visible:ring-2 focus-visible:ring-ring"
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full bg-card">
                <LiquidHeart
                  naked
                  neutral={health.score === null}
                  size={18}
                  zone={health.zone ?? "normal"}
                  level={health.score !== null ? health.score / 100 : 0}
                />
              </span>
              <span className="font-brand text-[11px] font-medium uppercase tracking-[0.04em] text-muted-foreground max-[399px]:hidden">
                Score
              </span>
              <span className="num text-base font-bold leading-none text-foreground">
                {health.score !== null ? `${health.score}%` : "N/A"}
              </span>
              {health.zone !== null && (
                <ZoneBadge zone={health.zone} className="h-5 px-2 text-[10.5px]" />
              )}
            </button>

            <button
              type="button"
              data-share-doctor-trigger
              className={`${btnQuiet} no-print h-11 shrink-0 px-4`}
              onClick={() => setShareOpen(true)}
            >
              <Share2 {...ic} aria-hidden />
              Share with doctor
            </button>

            <Link to="/log" className={`${btnPrimary} no-print h-11 shrink-0 px-5`}>
              Add a record
              <ArrowRight {...ic} />
            </Link>
          </div>
        </div>

        {/* Slim Quick-Ask bar + unobtrusive Mumbai storage badge */}
        <div className="mt-5 flex flex-col gap-3 border-t border-border/60 pt-4 sm:flex-row sm:items-center sm:justify-between">
          <form
            aria-label="Ask KayaSaiyam AI about these values"
            onSubmit={(e) => {
              e.preventDefault();
              const prompt = questionDraft(question);
              if (prompt) void navigate({ to: "/kaya", search: { prompt } });
            }}
            className="flex min-w-0 flex-1 items-center gap-2 rounded-full border border-border/80 bg-secondary/70 py-1 pl-2 pr-1 transition-colors focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-ring/20 sm:max-w-lg"
          >
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-card text-royal">
              <Brain size={15} strokeWidth={1.8} aria-hidden />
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
              className="inline-flex size-8 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground outline-hidden transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-40 max-md:size-10"
            >
              <ArrowRight size={15} strokeWidth={2} />
            </button>
          </form>
          <div className="flex flex-wrap items-center gap-2.5">
            {measured === 0 && (
              <button
                type="button"
                className={cn(btnQuiet, "h-9 px-3.5 text-xs max-md:h-11")}
                onClick={() =>
                  void loadSample().then((ok) => {
                    if (!ok) toast.error("The sample records could not be added. Try again.");
                  })
                }
              >
                Load sample records
              </button>
            )}
            <ResidencyBadge />
          </div>
        </div>
      </section>

      {/* Primary Above-the-Fold Focus: What Needs Attention */}
      <section
        aria-labelledby="attention-title"
        data-attention-section
        className="surface p-5 sm:p-6"
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <SectionHeader
            id="attention-title"
            title={
              measured === 0
                ? "What needs attention"
                : attention.length === 0
                  ? "All tracked values in range"
                  : `${attention.length} ${attention.length === 1 ? "value" : "values"} to review`
            }
            subtitle={
              measured === 0
                ? "Log vitals or scan a lab report to highlight values outside WHO, AHA, and ICMR-NIN ranges."
                : attention.length === 0
                  ? "Every recorded biomarker and vital is currently within its target range."
                  : "Tap any item to inspect its source report line or open its trend."
            }
          />
          {attention.length > 0 && (
            <Link
              to="/trends"
              className="no-print inline-flex min-h-9 items-center gap-1 rounded-full px-3 font-brand text-xs font-medium text-primary hover:underline max-md:min-h-11"
            >
              View trends
              <ArrowRight size={14} aria-hidden />
            </Link>
          )}
        </div>

        {measured > 0 && attention.length === 0 && (
          <div className="mt-4 flex items-center gap-3 rounded-2xl bg-zone-normal-tint px-4 py-3.5 text-sm text-zone-normal">
            <CheckCircle2 size={18} strokeWidth={2} className="shrink-0" aria-hidden />
            <span>No out-of-range values right now. Keep logging to track trends over time.</span>
          </div>
        )}

        {attention.length > 0 && (
          <ul className="mt-4 divide-y divide-border/70">
            {attention.slice(0, 8).map((item) => (
              <li key={`${item.group}-${item.id}`}>
                <button
                  type="button"
                  onClick={() => openAttentionItem(item)}
                  className="group flex min-h-14 w-full items-center justify-between gap-3 py-3 text-left outline-hidden transition-colors hover:bg-secondary/45 focus-visible:ring-2 focus-visible:ring-ring sm:px-2 sm:rounded-xl"
                >
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold text-foreground">
                        {item.label}
                      </span>
                      <ZoneBadge
                        zone={item.zone}
                        label={item.zone === "danger" ? "Needs Attention" : "Borderline"}
                        className="h-5 px-2 text-[11px]"
                      />
                    </div>
                    <p className="num text-xs text-muted-foreground">
                      {item.deltaText}
                      {item.range && item.range !== "–" ? ` · ref. ${item.range}` : ""}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-3">
                    <div className="text-right">
                      <span className="num block text-base font-bold leading-none text-foreground">
                        {item.value}
                      </span>
                      {item.unit && (
                        <span className="num text-[11px] text-muted-foreground">{item.unit}</span>
                      )}
                    </div>
                    <span className="grid size-8 shrink-0 place-items-center rounded-full bg-secondary text-muted-foreground transition-colors group-hover:bg-card group-hover:text-primary">
                      {item.sourceEntryId ? (
                        <FileText size={14} strokeWidth={1.85} aria-label="View source report" />
                      ) : (
                        <TrendingUp size={14} strokeWidth={1.85} aria-label="View trend" />
                      )}
                    </span>
                  </div>
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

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
            title={`Health literacy & UX reviewed by ${UX_LITERACY_REVIEWER.name}`}
            subtitle={`${UX_LITERACY_REVIEWER.credentials}, ${UX_LITERACY_REVIEWER.role}${MEDICAL_REVIEWER ? ` · Medical review by ${MEDICAL_REVIEWER.name}, ${MEDICAL_REVIEWER.credentials}` : ""}`}
          />
          <p className="mt-4 text-[15px] leading-relaxed text-muted-foreground">
            Patient-communication and interface readability review. Reference ranges follow{" "}
            {REFERENCE_GUIDELINES} guidelines. ArogyaSync supports conversations with your doctor
            and does not diagnose.
          </p>
        </article>
        <article className="surface p-5 sm:p-6">
          <SectionHeader
            title="Aligned with WHO & AHA guidelines"
            subtitle="How blood pressure readings are categorized (WHO/AHA)"
          />
          <dl className="mt-4 grid divide-y divide-border/70 text-sm md:gap-px md:divide-y-0 md:overflow-hidden md:rounded-lg md:border md:bg-border">
            {(
              [
                ["normal", "< 120/80 mmHg"],
                ["borderline", "120–139 / 80–89 mmHg"],
                ["danger", "≥ 140/90 mmHg"],
              ] as const
            ).map(([z, range]) => (
              <div key={z} className="flex items-center justify-between gap-3 bg-transparent px-0 py-3 md:bg-card md:px-4">
                <dt>
                  <ZoneBadge zone={z} />
                </dt>
                <dd className="num">{range}</dd>
              </div>
            ))}
          </dl>
        </article>
      </section>
      <RecordCoverage />

      <ShareWithDoctorModal
        open={shareOpen}
        onOpenChange={setShareOpen}
        includeCare={includeCare}
        onIncludeCareChange={setIncludeCare}
        includeNutrition={includeNutrition}
        onIncludeNutritionChange={setIncludeNutrition}
        hasRecords={measured > 0}
        onOpenEmergencyQr={() => setQrOpen(true)}
      />
      <ScoreBreakdownModal open={scoreOpen} onOpenChange={setScoreOpen} breakdown={breakdown} />
      <EmergencyCareModal open={qrOpen} onOpenChange={setQrOpen} />
      <ReportSourceViewer
        open={sourceItem !== null}
        onOpenChange={(open) => !open && setSourceItem(null)}
        title={sourceItem?.sourceTitle ?? "Source lab report"}
        storagePath={sourceItem?.reportStoragePath}
        ocrBoxes={sourceItem?.ocrBoxes}
        focusFieldKey={sourceItem?.id === "bp" ? "systolic" : sourceItem?.id}
        focusLabel={sourceItem?.label}
        focusValue={sourceItem ? `${sourceItem.value} ${sourceItem.unit}`.trim() : undefined}
      />
    </div>
  );
}
