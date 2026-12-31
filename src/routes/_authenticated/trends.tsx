import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { format } from "date-fns";
import { RecordCoverage } from "@/components/app/RecordCoverage";
import { TimelineMarkersPanel } from "@/components/app/TimelineMarkersPanel";
import { useCare } from "@/lib/health/care-store";
import { scopedProfileKey } from "@/lib/health/family";
import {
  clusterTimelineMarkers,
  deriveMedicationEvents,
  mergeTimelineEvents,
  type TimelineMarkerCluster,
} from "@/lib/health/timeline-markers";
import { createTimelineEvent, deleteTimelineEvent, getTimelineEvents } from "@/lib/timeline.functions";
import { toast } from "sonner";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { SectionHeader } from "@/components/app/SectionHeader";
import { HealthOverviewChart } from "@/components/app/HealthOverviewChart";
import { LabTrendWatcher } from "@/components/app/LabTrendWatcher";
import { TrendFilterBar } from "@/components/app/TrendFilters";
import { TrendInsightCard } from "@/components/app/TrendInsightCard";
import { btnPrimary, btnQuiet } from "@/components/app/styles";
import { computeHealthScore, panelSummaries } from "@/lib/health/snapshot";
import { useHealth } from "@/lib/health/store";
import {
  DEFAULT_RANGE,
  RANGE_KEYS,
  TREND_METRICS,
  TREND_METRIC_LABEL,
  TREND_SOURCES,
  activeFilterCount,
  buildTrendInsightPayload,
  customRangeProblem,
  filterReadings,
  metricShown,
  overallHealthSeries,
  rangeText,
  rangeWindow,
  tickFormat,
  trendReadings,
  type RangeChoice,
  type TrendFilters,
  type TrendMetric,
  type TrendSource,
} from "@/lib/health/trends";
import type { Zone } from "@/lib/health/types";
import { bpZone } from "@/lib/health/zones";
import { zoneText } from "@/components/app/ZoneBadge";

interface TrendsSearch {
  /** Time range; left out for the default 7 days. */
  range?: RangeChoice;
  /** Custom range days, yyyy-MM-dd. */
  from?: string;
  to?: string;
  /** Chosen metrics, comma separated; left out for all. */
  m?: string;
  src?: TrendSource;
  st?: Zone;
}

const ZONES: Zone[] = ["normal", "borderline", "danger"];
const metricsOf = (text: string | undefined): TrendMetric[] =>
  TREND_METRICS.filter((m) => (text ?? "").split(",").includes(m));

export const Route = createFileRoute("/_authenticated/trends")({
  validateSearch: (search: Record<string, unknown>): TrendsSearch => {
    const range = search["range"];
    const from = search["from"];
    const to = search["to"];
    const m = search["m"];
    const src = search["src"];
    const st = search["st"];
    const custom =
      range === "custom" &&
      typeof from === "string" &&
      typeof to === "string" &&
      customRangeProblem(from, to) === null;
    // Links saved before the wider ranges existed still open on the nearest one.
    const key = range === "21d" ? "30d" : range;
    const metrics = typeof m === "string" ? metricsOf(m) : [];
    return {
      ...(custom ? { range: "custom" as const, from, to } : {}),
      ...(!custom &&
      typeof key === "string" &&
      key !== DEFAULT_RANGE &&
      (RANGE_KEYS as readonly string[]).includes(key)
        ? { range: key as RangeChoice }
        : {}),
      ...(metrics.length > 0 && metrics.length < TREND_METRICS.length ? { m: metrics.join(",") } : {}),
      ...(typeof src === "string" && (TREND_SOURCES as readonly string[]).includes(src)
        ? { src: src as TrendSource }
        : {}),
      ...(typeof st === "string" && (ZONES as string[]).includes(st) ? { st: st as Zone } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Vitals Trends — ArogyaSync" },
      {
        name: "description",
        content:
          "Compare your Overall Health Points against individual vitals over any period from 24 hours to all time, with diet-aware insights from KayaSaiyam AI.",
      },
      { property: "og:title", content: "Vitals Trends — ArogyaSync" },
      {
        property: "og:description",
        content: "Overall Health Points, filtered vitals overlays, and KayaSaiyam AI insights.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TrendsPage,
  // Shown in place of the page only while its code is still arriving.
  pendingComponent: PageSkeleton,
});

function TrendsPage() {
  const { userId, activeProfileId, familyEnabled, isDemo, ready, entries, snapshot, profile } = useHealth();
  const care = useCare();
  const queryClient = useQueryClient();
  const fetchEvents = useServerFn(getTimelineEvents);
  const addEvent = useServerFn(createTimelineEvent);
  const dropEvent = useServerFn(deleteTimelineEvent);
  const [selectedMarker, setSelectedMarker] = useState<TimelineMarkerCluster | null>(null);
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  // One "now" for the page, so the last 24 hours do not slide while it is being read.
  const [now] = useState(() => Date.now());

  const eventsKey = scopedProfileKey("timeline-events", userId, activeProfileId);
  const eventsQuery = useQuery({
    queryKey: eventsKey,
    queryFn: async () => {
      const res = await fetchEvents(
        activeProfileId && familyEnabled ? { data: { profileId: activeProfileId } } : undefined,
      );
      return res.ok ? res.events : [];
    },
    enabled: !isDemo,
    staleTime: 60_000,
  });

  const choice: RangeChoice = search.range ?? DEFAULT_RANGE;
  const filters = useMemo<TrendFilters>(
    () => ({ metrics: metricsOf(search.m), source: search.src ?? "all", status: search.st ?? "all" }),
    [search.m, search.src, search.st],
  );
  const readings = useMemo(() => trendReadings(entries, profile.sex), [entries, profile.sex]);
  const window = useMemo(
    () => rangeWindow(choice, now, { earliest: readings[0]?.t, from: search.from, to: search.to }),
    [choice, now, readings, search.from, search.to],
  );
  const shown = useMemo(() => filterReadings(readings, filters, window), [readings, filters, window]);
  const healthPoints = useMemo(
    () => overallHealthSeries(readings, { source: filters.source }, window),
    [readings, filters.source, window],
  );
  const ticksAs = tickFormat(choice, window);
  const period = rangeText(choice, window);

  const canonicalHealth = useMemo(
    () => computeHealthScore(panelSummaries(snapshot, profile.sex), snapshot, entries),
    [snapshot, profile.sex, entries],
  );

  const insightPayload = useMemo(
    () => buildTrendInsightPayload(filters.metrics, shown, healthPoints, period, canonicalHealth),
    [filters.metrics, shown, healthPoints, period, canonicalHealth],
  );

  const mergedTimelineEvents = useMemo(
    () =>
      mergeTimelineEvents(
        isDemo ? [] : (eventsQuery.data ?? []),
        deriveMedicationEvents(care.data?.medications ?? []),
      ),
    [isDemo, eventsQuery.data, care.data?.medications],
  );

  const markerClusters = useMemo(
    () => clusterTimelineMarkers(mergedTimelineEvents, window.start, window.end),
    [mergedTimelineEvents, window.start, window.end],
  );

  if (!ready) return <PageSkeleton />;

  const go = (next: TrendsSearch) =>
    void navigate({ to: ".", search: next, replace: true, resetScroll: false });
  const filterSearch = (f: TrendFilters): Pick<TrendsSearch, "m" | "src" | "st"> => ({
    ...(f.metrics.length > 0 && f.metrics.length < TREND_METRICS.length
      ? { m: f.metrics.join(",") }
      : {}),
    ...(f.source !== "all" ? { src: f.source } : {}),
    ...(f.status !== "all" ? { st: f.status } : {}),
  });
  const rangeSearch: Pick<TrendsSearch, "range" | "from" | "to"> = {
    ...(search.range ? { range: search.range } : {}),
    ...(search.from ? { from: search.from } : {}),
    ...(search.to ? { to: search.to } : {}),
  };
  const filtering = activeFilterCount(filters) > 0;

  const bpItems = shown.filter((r) => r.metric === "bp");
  const sys = bpItems.map((r) => r.value);
  const count = (z: Zone) => bpItems.filter((r) => bpZone(r.value, r.secondary) === z).length;
  const stats: { label: string; value: string; unit: string; zone?: Zone; pct?: number }[] = [
    {
      label: "Average systolic",
      value: sys.length ? String(Math.round(sys.reduce((a, b) => a + b, 0) / sys.length)) : "–",
      unit: "mmHg",
    },
    { label: "Highest", value: sys.length ? String(Math.max(...sys)) : "–", unit: "mmHg" },
    {
      label: "Normal readings",
      value: String(count("normal")),
      unit: `of ${sys.length}`,
      zone: "normal",
      pct: sys.length ? Math.round((count("normal") / sys.length) * 100) : 0,
    },
    {
      label: "Borderline",
      value: String(count("borderline")),
      unit: `of ${sys.length}`,
      zone: "borderline",
      pct: sys.length ? Math.round((count("borderline") / sys.length) * 100) : 0,
    },
    {
      label: "Danger zone",
      value: String(count("danger")),
      unit: `of ${sys.length}`,
      zone: "danger",
      pct: sys.length ? Math.round((count("danger") / sys.length) * 100) : 0,
    },
  ];
  const insightEyebrow =
    filters.metrics.length === 0
      ? canonicalHealth.score !== null
        ? "Health Score"
        : "Daily Vitals Trend"
      : filters.metrics.map((m) => TREND_METRIC_LABEL[m]).join(" & ");

  return (
    <div>
      <PageHeader
        eyebrow="Spot risky trends early"
        title="Vitals trends"
        lead="Compare your Overall Health Points against individual metrics over any time range, and read a diet-aware insight below."
      />

      <RecordCoverage />
      <TrendFilterBar
        choice={choice}
        window={window}
        filters={filters}
        onRange={(key) =>
          go({ ...(key === DEFAULT_RANGE ? {} : { range: key }), ...filterSearch(filters) })
        }
        onCustom={(from, to) => go({ range: "custom", from, to, ...filterSearch(filters) })}
        onFilters={(next) => go({ ...rangeSearch, ...filterSearch(next) })}
        onReset={() => go(rangeSearch)}
      />

      {shown.length === 0 ? (
        <section
          data-trends-empty
          className="surface grid justify-items-center gap-4 px-6 py-14 text-center"
        >
          <div>
            <h2 className="heading text-xl">
              {choice === "all"
                ? filtering
                  ? "No readings match these filters"
                  : "No readings yet"
                : `No readings ${choice === "custom" ? "from" : "in"} ${period}`}
            </h2>
            <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-muted-foreground">
              {filtering
                ? "The filters above may be hiding some. Widen the time range or reset the filters."
                : choice === "all"
                  ? "Log a reading or scan a report, and it will appear here."
                  : "Nothing was recorded in this period. A wider range may have what you are looking for."}
            </p>
          </div>
          <div className="flex flex-wrap justify-center gap-2">
            {choice !== "all" && (
              <button
                type="button"
                className={btnPrimary}
                onClick={() => go({ range: "all", ...filterSearch(filters) })}
              >
                View All Time
              </button>
            )}
            {filtering && (
              <button type="button" className={btnQuiet} onClick={() => go(rangeSearch)}>
                Reset filters
              </button>
            )}
            {choice === "all" && !filtering && (
              <Link to="/log" className={btnPrimary}>
                Log a reading
              </Link>
            )}
          </div>
        </section>
      ) : (
        <div className="grid grid-cols-[minmax(0,1fr)] gap-8">
          <section className="surface min-w-0 p-5 sm:p-6" aria-labelledby="overall-health-title">
            <SectionHeader
              id="overall-health-title"
              className="mb-5"
              title={
                filters.metrics.length === 0
                  ? "Overall Health Points"
                  : filters.metrics.map((m) => TREND_METRIC_LABEL[m]).join(" & ")
              }
              subtitle={
                filters.metrics.length === 0
                  ? healthPoints.length === 1
                    ? `1 day logged on ${format(healthPoints[0]!.t, "d MMM")} · log more readings to see a trend`
                    : `Composite 0–100 trend across your recorded vitals, ${period}`
                  : `Highlighted over your Overall Health Points baseline, ${period}`
              }
              actions={
                filters.metrics.length > 0 ? (
                  <button
                    type="button"
                    onClick={() =>
                      go({ ...rangeSearch, ...filterSearch({ ...filters, metrics: [] }) })
                    }
                    className={`${btnQuiet} h-8 px-3 text-xs`}
                  >
                    Back to Overall
                  </button>
                ) : undefined
              }
            />
            <HealthOverviewChart
              healthPoints={healthPoints}
              readings={shown}
              selectedMetrics={filters.metrics}
              window={window}
              ticksAs={ticksAs}
              markers={markerClusters}
            />
            <TimelineMarkersPanel
              clusters={markerClusters}
              selected={selectedMarker}
              onSelect={setSelectedMarker}
              readings={
                filters.metrics.length === 1
                  ? shown
                      .filter((r) => r.metric === filters.metrics[0])
                      .map((r) => ({ t: r.t, value: r.value }))
                  : healthPoints.map((p) => ({ t: p.t, value: p.score }))
              }
              metricLabel={
                filters.metrics.length === 1
                  ? TREND_METRIC_LABEL[filters.metrics[0]!]
                  : "Health Points"
              }
              metricUnit={
                filters.metrics.length === 1
                  ? filters.metrics[0] === "bp"
                    ? "mmHg"
                    : filters.metrics[0] === "glucose"
                      ? "mg/dL"
                      : filters.metrics[0] === "heartRate"
                        ? "bpm"
                        : filters.metrics[0] === "spo2"
                          ? "%"
                          : filters.metrics[0] === "sleep"
                            ? "h"
                            : "steps"
                  : "pts"
              }
              canAddHabit={!isDemo}
              onAddHabit={async (input) => {
                try {
                  const res = await addEvent({
                    data: {
                      kind: "habit",
                      label: input.label,
                      detail: input.detail,
                      eventDate: input.eventDate,
                      ...(activeProfileId && familyEnabled ? { profileId: activeProfileId } : {}),
                    },
                  });
                  if (!res.ok) {
                    toast.error("Could not save marker. Ensure migration 004 is applied.");
                    return false;
                  }
                  void queryClient.invalidateQueries({ queryKey: eventsKey });
                  toast.success("Habit marker added");
                  return true;
                } catch {
                  toast.error("Could not save habit marker right now.");
                  return false;
                }
              }}
              onDeleteEvent={(id) => {
                void dropEvent({ data: { id } }).then((res) => {
                  if (res.ok) {
                    setSelectedMarker(null);
                    void queryClient.invalidateQueries({ queryKey: eventsKey });
                    toast.success("Marker removed");
                  }
                });
              }}
            />
          </section>

          <TrendInsightCard
            payload={insightPayload}
            eyebrowLabel={insightEyebrow}
            rangeLabel={period}
          />

          {metricShown(filters, "bp") && (
            <dl className="surface grid grid-cols-2 overflow-hidden max-md:gap-px max-md:bg-border/60 md:grid-cols-5 md:divide-x md:divide-border/70">
              {stats.map((s) => (
                <div key={s.label} className="min-w-0 bg-transparent px-5 py-5 max-md:bg-card max-md:last:col-span-2 dark:max-md:bg-surface-mobile md:bg-card md:max-lg:px-3">
                  <dt className="font-brand text-xs font-medium text-muted-foreground">{s.label}</dt>
                  <dd className="mt-2 flex flex-wrap items-baseline gap-2">
                    <span
                      className={`num text-[1.75rem] font-bold leading-none ${
                        s.zone && Number(s.value) > 0
                          ? zoneText(s.zone)
                          : s.zone && Number(s.value) === 0
                            ? "text-muted-foreground"
                            : "text-foreground"
                      }`}
                    >
                      {s.value}
                    </span>
                    {s.pct !== undefined ? (
                      <span
                        className={`num rounded-full px-2 py-0.5 font-brand text-[11px] font-medium ${
                          s.zone === "normal"
                            ? "bg-zone-normal-tint text-zone-normal"
                            : s.zone === "borderline"
                              ? "bg-zone-borderline-tint text-zone-borderline"
                              : Number(s.value) > 0
                                ? "bg-zone-danger-tint text-zone-danger"
                                : "bg-secondary text-muted-foreground"
                        }`}
                      >
                        {s.pct}%
                      </span>
                    ) : (
                      <span className="num text-xs text-muted-foreground">{s.unit}</span>
                    )}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </div>
      )}
      <LabTrendWatcher />
    </div>
  );
}
