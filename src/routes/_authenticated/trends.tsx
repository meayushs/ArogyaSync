import { RecordCoverage } from "@/components/app/RecordCoverage";
import { Link, createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { SectionHeader } from "@/components/app/SectionHeader";
import { HealthOverviewChart } from "@/components/app/HealthOverviewChart";
import { ReadingInspector } from "@/components/app/ReadingInspector";
import { BandLegend, TrendChart, type TrendPoint } from "@/components/app/TrendChart";
import { TrendFilterBar } from "@/components/app/TrendFilters";
import { btnPrimary, btnQuiet } from "@/components/app/styles";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { fmtStamp } from "@/lib/health/format";
import { useGlucose, useHealth } from "@/lib/health/store";
import {
  DEFAULT_RANGE,
  RANGE_KEYS,
  TREND_METRICS,
  TREND_METRIC_LABEL,
  TREND_SOURCES,
  TREND_SOURCE_LABEL,
  activeFilterCount,
  customRangeProblem,
  filterReadings,
  metricShown,
  overallHealthSeries,
  rangeText,
  rangeWindow,
  tickFormat,
  trendReadings,
  type RangeChoice,
  type Reading,
  type TrendFilters,
  type TrendMetric,
  type TrendSource,
} from "@/lib/health/trends";
import type { Entry, GlucoseType, VitalsEntry, Zone } from "@/lib/health/types";
import { sleepText } from "@/lib/health/watch";
import { GLUCOSE_THRESHOLDS, METRICS, ZONE_LABEL, heartRateZone, glucoseZone, systolicZone } from "@/lib/health/zones";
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
const metricsOf = (text: string | undefined): TrendMetric[] => TREND_METRICS.filter((m) => (text ?? "").split(",").includes(m));

export const Route = createFileRoute("/_authenticated/trends")({
  validateSearch: (search: Record<string, unknown>): TrendsSearch => {
    const range = search["range"];
    const from = search["from"];
    const to = search["to"];
    const m = search["m"];
    const src = search["src"];
    const st = search["st"];
    const custom = range === "custom" && typeof from === "string" && typeof to === "string" && customRangeProblem(from, to) === null;
    // Links saved before the wider ranges existed still open on the nearest one.
    const key = range === "21d" ? "30d" : range;
    const metrics = typeof m === "string" ? metricsOf(m) : [];
    return {
      ...(custom ? { range: "custom" as const, from, to } : {}),
      ...(!custom && typeof key === "string" && key !== DEFAULT_RANGE && (RANGE_KEYS as readonly string[]).includes(key) ? { range: key as RangeChoice } : {}),
      ...(metrics.length > 0 && metrics.length < TREND_METRICS.length ? { m: metrics.join(",") } : {}),
      ...(typeof src === "string" && (TREND_SOURCES as readonly string[]).includes(src) ? { src: src as TrendSource } : {}),
      ...(typeof st === "string" && (ZONES as string[]).includes(st) ? { st: st as Zone } : {}),
    };
  },
  head: () => ({
    meta: [
      { title: "Vitals Trends — ArogyaSync" },
      { name: "description", content: "See blood pressure, glucose and watch values over any period from 24 hours to all time against WHO threshold bands, filter them, and inspect any single reading." },
      { property: "og:title", content: "Vitals Trends — ArogyaSync" },
      { property: "og:description", content: "Blood pressure and glucose trends against WHO threshold bands." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: TrendsPage,
  // Shown in place of the page only while its code is still arriving.
  pendingComponent: PageSkeleton,
});

type WatchSeries = "heartRate" | "spo2" | "steps" | "sleep";
const WATCH_KEYS: WatchSeries[] = ["heartRate", "spo2", "steps", "sleep"];
const WATCH_SERIES: Record<WatchSeries, { label: string; title: string; floor: number; ceiling: number; zoneOf?: (v: number) => Zone; formatY?: (v: number) => string }> = {
  heartRate: { label: "Heart rate", title: "Heart rate, bpm", floor: 50, ceiling: 110, zoneOf: heartRateZone },
  spo2: { label: "SpO2", title: "SpO2, %", floor: 90, ceiling: 100, zoneOf: (v) => METRICS.spo2.zone(v) },
  steps: { label: "Steps", title: "Daily steps", floor: 0, ceiling: 12000, formatY: (v) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v)) },
  sleep: { label: "Sleep", title: "Sleep, hours", floor: 0, ceiling: 10 },
};

const stamp = (r: Reading) => `${fmtStamp(new Date(r.t).toISOString())}${r.source === "manual" ? "" : `, ${TREND_SOURCE_LABEL[r.source]}`}`;

/** The clicked point's record as the detail panel reads it; a report's vitals are shown the same way as a logged reading. */
function inspectable(entry: Entry | undefined, gluType: GlucoseType): VitalsEntry | undefined {
  if (!entry || entry.kind === "vitals") return entry;
  const glucose = entry.metrics.find((m) => m.key === (gluType === "fasting" ? "fasting_glucose" : "pp_glucose"))?.value;
  return {
    id: entry.id,
    kind: "vitals",
    at: entry.at,
    note: `From the report "${entry.title}"`,
    ...(entry.systolic !== undefined ? { systolic: entry.systolic } : {}),
    ...(entry.diastolic !== undefined ? { diastolic: entry.diastolic } : {}),
    ...(entry.heartRate !== undefined ? { heartRate: entry.heartRate } : {}),
    ...(glucose !== undefined ? { glucose, glucoseType: gluType } : {}),
  };
}

function TrendsPage() {
  const { ready, entries, profile } = useHealth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const [bpId, setBpId] = useState<string>();
  const [gluId, setGluId] = useState<string>();
  const [gluType, setGluType] = useState<GlucoseType>("fasting");
  const [watchSeries, setWatchSeries] = useState<WatchSeries>("heartRate");
  // One "now" for the page, so the last 24 hours do not slide while it is being read.
  const [now] = useState(() => Date.now());
  const glu = useGlucose();

  const choice: RangeChoice = search.range ?? DEFAULT_RANGE;
  const filters = useMemo<TrendFilters>(() => ({ metrics: metricsOf(search.m), source: search.src ?? "all", status: search.st ?? "all" }), [search.m, search.src, search.st]);
  const readings = useMemo(() => trendReadings(entries, profile.sex), [entries, profile.sex]);
  const window = useMemo(
    () => rangeWindow(choice, now, { earliest: readings[0]?.t, from: search.from, to: search.to }),
    [choice, now, readings, search.from, search.to],
  );
  const shown = useMemo(() => filterReadings(readings, filters, window), [readings, filters, window]);
  const healthPoints = useMemo(() => overallHealthSeries(readings, { source: filters.source }, window), [readings, filters.source, window]);
  const ticksAs = tickFormat(choice, window);
  const period = rangeText(choice, window);

  const bpPoints = useMemo<TrendPoint[]>(
    () =>
      shown.flatMap((r) =>
        r.metric === "bp" ? [{ id: r.entryId, t: r.t, value: r.value, label: `${r.value}/${r.secondary ?? "–"} mmHg, ${stamp(r)}, ${ZONE_LABEL[systolicZone(r.value)]}` }] : [],
      ),
    [shown],
  );
  const gluPoints = useMemo<TrendPoint[]>(
    () =>
      shown.flatMap((r) =>
        r.metric === "glucose" && r.glucoseType === gluType
          ? [{ id: r.entryId, t: r.t, value: r.value, label: `${glu.show(r.value)} ${glu.label}, ${stamp(r)}, ${ZONE_LABEL[glucoseZone(r.value, gluType)]}` }]
          : [],
      ),
    [shown, gluType, glu],
  );
  const watchKeys = WATCH_KEYS.filter((key) => metricShown(filters, key));
  const series: WatchSeries | undefined = watchKeys.includes(watchSeries) ? watchSeries : watchKeys[0];
  const watchPoints = useMemo<TrendPoint[]>(
    () =>
      shown.flatMap((r) => {
        if (r.metric !== series) return [];
        const text = series === "heartRate" ? `${r.value} bpm` : series === "spo2" ? `SpO2 ${r.value}%` : series === "steps" ? `${r.value} steps` : `Sleep ${sleepText(Math.round(r.value * 60))}`;
        return [{ id: `${r.entryId}-${r.metric}`, t: r.t, value: r.value, label: `${text}, ${stamp(r)}` }];
      }),
    [shown, series],
  );

  if (!ready) return <PageSkeleton />;

  const go = (next: TrendsSearch) => void navigate({ to: ".", search: next, replace: true, resetScroll: false });
  const filterSearch = (f: TrendFilters): Pick<TrendsSearch, "m" | "src" | "st"> => ({
    ...(f.metrics.length > 0 && f.metrics.length < TREND_METRICS.length ? { m: f.metrics.join(",") } : {}),
    ...(f.source !== "all" ? { src: f.source } : {}),
    ...(f.status !== "all" ? { st: f.status } : {}),
  });
  const rangeSearch: Pick<TrendsSearch, "range" | "from" | "to"> = {
    ...(search.range ? { range: search.range } : {}),
    ...(search.from ? { from: search.from } : {}),
    ...(search.to ? { to: search.to } : {}),
  };
  const filtering = activeFilterCount(filters) > 0;

  const sys = shown.flatMap((r) => (r.metric === "bp" ? [r.value] : []));
  const count = (z: Zone) => sys.filter((v) => systolicZone(v) === z).length;
  const stats: { label: string; value: string; unit: string; zone?: Zone }[] = [
    { label: "Average systolic", value: sys.length ? String(Math.round(sys.reduce((a, b) => a + b, 0) / sys.length)) : "–", unit: "mmHg" },
    { label: "Highest", value: sys.length ? String(Math.max(...sys)) : "–", unit: "mmHg" },
    { label: "Normal readings", value: String(count("normal")), unit: `of ${sys.length}`, zone: "normal" },
    { label: "Borderline", value: String(count("borderline")), unit: `of ${sys.length}`, zone: "borderline" },
    { label: "Danger zone", value: String(count("danger")), unit: `of ${sys.length}`, zone: "danger" },
  ];
  const gt = GLUCOSE_THRESHOLDS[gluType];
  const ws = series ? WATCH_SERIES[series] : undefined;
  const chart = { window, ticksAs };

  return (
    <div>
      <PageHeader
        eyebrow="Spot risky trends early"
        title="Vitals trends"
        lead="Each point is one reading, coloured by the band it falls in. Click a point to see what was happening that day."
      />

      <RecordCoverage />
      <TrendFilterBar
        choice={choice}
        window={window}
        filters={filters}
        onRange={(key) => go({ ...(key === DEFAULT_RANGE ? {} : { range: key }), ...filterSearch(filters) })}
        onCustom={(from, to) => go({ range: "custom", from, to, ...filterSearch(filters) })}
        onFilters={(next) => go({ ...rangeSearch, ...filterSearch(next) })}
        onReset={() => go(rangeSearch)}
      />

      {shown.length === 0 ? (
        <section data-trends-empty className="surface grid justify-items-center gap-4 px-6 py-14 text-center">
          <div>
            <h2 className="heading text-xl">{choice === "all" ? (filtering ? "No readings match these filters" : "No readings yet") : `No readings ${choice === "custom" ? "from" : "in"} ${period}`}</h2>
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
              <button type="button" className={btnPrimary} onClick={() => go({ range: "all", ...filterSearch(filters) })}>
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
        <div className="grid gap-8 max-md:grid-cols-[minmax(0,1fr)]">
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
                  ? `Composite 0–100 trend across your recorded vitals, ${period}`
                  : `Highlighted over your Overall Health Points baseline, ${period}`
              }
              actions={
                filters.metrics.length > 0 ? (
                  <button
                    type="button"
                    onClick={() => go({ ...rangeSearch, ...filterSearch({ ...filters, metrics: [] }) })}
                    className={`${btnQuiet} h-8 px-3 text-xs max-md:h-10`}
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
            />
          </section>

          {metricShown(filters, "bp") && (
            <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-5">
              {stats.map((s) => (
                <div key={s.label} className="bg-card px-4 py-4 max-sm:last:col-span-2">
                  <dt className="text-xs text-muted-foreground">{s.label}</dt>
                  <dd className="mt-2 flex items-baseline gap-1.5">
                    <span className={`num text-2xl leading-none ${s.zone ? zoneText(s.zone) : ""}`}>{s.value}</span>
                    <span className="num text-[11px] text-muted-foreground">{s.unit}</span>
                  </dd>
                </div>
              ))}
            </dl>
          )}

          {metricShown(filters, "bp") && (
            <section className="surface min-w-0 p-5 sm:p-6" aria-labelledby="bp-chart-title">
              <SectionHeader
                id="bp-chart-title"
                className="mb-5"
                title="Systolic against WHO bands"
                subtitle={`Blood pressure, ${period}`}
                actions={
                  <BandLegend
                    items={[
                      { zone: "normal", range: "< 125" },
                      { zone: "borderline", range: "125–140" },
                      { zone: "danger", range: "> 140" },
                    ]}
                  />
                }
              />
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
                <div className="min-w-0">
                  <TrendChart points={bpPoints} thresholds={[125, 140]} zoneOf={systolicZone} {...chart} floor={100} ceiling={160} selectedId={bpId} onSelect={setBpId} height={340} />
                </div>
                <ReadingInspector entry={inspectable(entries.find((e) => e.id === bpId), gluType)} focus="bp" />
              </div>
            </section>
          )}

          {metricShown(filters, "glucose") && (
            <section className="surface min-w-0 p-5 sm:p-6" aria-labelledby="glu-chart-title">
              <SectionHeader
                id="glu-chart-title"
                className="mb-5"
                title={gluType === "fasting" ? "Fasting glucose" : "Glucose two hours after meals"}
                subtitle={`Blood glucose, ${period}`}
                actions={
                  <TactileRadio
                    label="Glucose timing"
                    value={gluType}
                    onChange={(next) => {
                      setGluType(next);
                      setGluId(undefined);
                    }}
                    options={[
                      { value: "fasting", label: "Fasting" },
                      { value: "post", label: "Post-Meal" },
                    ]}
                  />
                }
              />
              <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_17rem]">
                <div className="min-w-0">
                  <TrendChart
                    points={gluPoints}
                    thresholds={[gt.borderlineFrom, gt.dangerFrom]}
                    zoneOf={(v) => glucoseZone(v, gluType)}
                    formatY={glu.show}
                    {...chart}
                    floor={gt.borderlineFrom - 20}
                    ceiling={gt.dangerFrom + 20}
                    selectedId={gluId}
                    onSelect={setGluId}
                    height={280}
                  />
                  <div className="mt-4">
                    <BandLegend
                      items={[
                        { zone: "normal", range: `< ${glu.show(gt.borderlineFrom)} ${glu.label}` },
                        { zone: "borderline", range: `${glu.show(gt.borderlineFrom)}–${glu.show(gt.dangerFrom - 1)} ${glu.label}` },
                        { zone: "danger", range: `≥ ${glu.show(gt.dangerFrom)} ${glu.label}` },
                      ]}
                    />
                  </div>
                </div>
                <ReadingInspector entry={inspectable(entries.find((e) => e.id === gluId), gluType)} focus="glucose" />
              </div>
            </section>
          )}

          {series && ws && (
            <section className="surface min-w-0 p-5 sm:p-6" aria-labelledby="watch-chart-title">
              <SectionHeader
                id="watch-chart-title"
                className="mb-5"
                title={ws.title}
                subtitle={`${watchKeys.map((key) => WATCH_SERIES[key].label).join(", ")}, ${period}, including values from your watch`}
                actions={
                  watchKeys.length > 1 ? (
                    <TactileRadio
                      label="Watch value"
                      value={series}
                      onChange={setWatchSeries}
                      options={watchKeys.map((key) => ({ value: key, label: WATCH_SERIES[key].label }))}
                    />
                  ) : undefined
                }
              />
              <TrendChart
                points={watchPoints}
                {...chart}
                floor={ws.floor}
                ceiling={ws.ceiling}
                height={280}
                {...(ws.zoneOf ? { zoneOf: ws.zoneOf } : {})}
                {...(ws.formatY ? { formatY: ws.formatY } : {})}
              />
            </section>
          )}
        </div>
      )}
    </div>
  );
}
