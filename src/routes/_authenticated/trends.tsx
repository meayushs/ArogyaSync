import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { PageHeader, PageSkeleton } from "@/components/app/AppShell";
import { SectionHeader } from "@/components/app/SectionHeader";
import { ReadingInspector } from "@/components/app/ReadingInspector";
import { BandLegend, TrendChart, type TrendPoint } from "@/components/app/TrendChart";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { TactileSlider } from "@/components/craft/TactileSlider";
import { fmtStamp } from "@/lib/health/format";
import { isVitals, withinDays } from "@/lib/health/snapshot";
import { useGlucose, useHealth } from "@/lib/health/store";
import type { GlucoseType, Zone } from "@/lib/health/types";
import { sleepHours, sleepText } from "@/lib/health/watch";
import { GLUCOSE_THRESHOLDS, METRICS, ZONE_LABEL, glucoseZone, heartRateZone, systolicZone } from "@/lib/health/zones";
import { zoneText } from "@/components/app/ZoneBadge";

const RANGES = [7, 14, 21, 30] as const;
type RangeParam = "14d" | "21d" | "30d";

export const Route = createFileRoute("/_authenticated/trends")({
  validateSearch: (search: Record<string, unknown>): { range?: RangeParam } => {
    const range = search["range"];
    return range === "14d" || range === "21d" || range === "30d" ? { range } : {};
  },
  head: () => ({
    meta: [
      { title: "Vitals Trends — ArogyaSync" },
      { name: "description", content: "See blood pressure and glucose over 7 or 30 days against WHO threshold bands, and inspect any single reading." },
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
const WATCH_SERIES: Record<WatchSeries, { label: string; title: string; floor: number; ceiling: number; zoneOf?: (v: number) => Zone; formatY?: (v: number) => string }> = {
  heartRate: { label: "Heart rate", title: "Heart rate, bpm", floor: 50, ceiling: 110, zoneOf: heartRateZone },
  spo2: { label: "SpO2", title: "SpO2, %", floor: 90, ceiling: 100, zoneOf: (v) => METRICS.spo2.zone(v) },
  steps: { label: "Steps", title: "Daily steps", floor: 0, ceiling: 12000, formatY: (v) => (v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v)) },
  sleep: { label: "Sleep", title: "Sleep, hours", floor: 0, ceiling: 10 },
};

function TrendsPage() {
  const { ready, entries } = useHealth();
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  const days = search.range ? Number.parseInt(search.range, 10) : 7;
  const stop = Math.max(0, RANGES.indexOf(days as (typeof RANGES)[number]));
  const [bpId, setBpId] = useState<string>();
  const [gluId, setGluId] = useState<string>();
  const [gluType, setGluType] = useState<GlucoseType>("fasting");
  const [watchSeries, setWatchSeries] = useState<WatchSeries>("heartRate");
  const glu = useGlucose();

  const vitals = useMemo(() => entries.filter(isVitals), [entries]);
  const bpPoints = useMemo<TrendPoint[]>(
    () =>
      vitals.flatMap((v) =>
        v.systolic !== undefined
          ? [{
              id: v.id,
              t: new Date(v.at).getTime(),
              value: v.systolic,
              label: `${v.systolic}/${v.diastolic ?? "–"} mmHg, ${fmtStamp(v.at)}, ${ZONE_LABEL[systolicZone(v.systolic)]}`,
            }]
          : [],
      ),
    [vitals],
  );
  const gluPoints = useMemo<TrendPoint[]>(
    () =>
      vitals.flatMap((v) =>
        v.glucose !== undefined && (v.glucoseType ?? "fasting") === gluType
          ? [{ id: v.id, t: new Date(v.at).getTime(), value: v.glucose, label: `${glu.show(v.glucose)} ${glu.label}, ${fmtStamp(v.at)}, ${ZONE_LABEL[glucoseZone(v.glucose, gluType)]}` }]
          : [],
      ),
    [vitals, gluType, glu],
  );

  const watchPoints = useMemo<TrendPoint[]>(
    () =>
      vitals.flatMap((v) => {
        const when = `${fmtStamp(v.at)}${v.via === "watch" ? ", from watch" : ""}`;
        const point = (value: number, text: string): TrendPoint[] => [{ id: v.id, t: new Date(v.at).getTime(), value, label: `${text}, ${when}` }];
        if (watchSeries === "heartRate") return v.heartRate !== undefined ? point(v.heartRate, `${v.heartRate} bpm`) : [];
        if (watchSeries === "spo2") return v.spo2 !== undefined ? point(v.spo2, `SpO2 ${v.spo2}%`) : [];
        if (watchSeries === "steps") return v.steps !== undefined ? point(v.steps, `${v.steps} steps`) : [];
        return v.sleepMinutes !== undefined ? point(sleepHours(v.sleepMinutes), `Sleep ${sleepText(v.sleepMinutes)}`) : [];
      }),
    [vitals, watchSeries],
  );
  const ws = WATCH_SERIES[watchSeries];

  if (!ready) return <PageSkeleton />;

  const inRange = withinDays(vitals, days).filter(isVitals);
  const sys = inRange.flatMap((v) => (v.systolic !== undefined ? [v.systolic] : []));
  const count = (z: Zone) => sys.filter((s) => systolicZone(s) === z).length;
  const stats: { label: string; value: string; unit: string; zone?: Zone }[] = [
    { label: "Average systolic", value: sys.length ? String(Math.round(sys.reduce((a, b) => a + b, 0) / sys.length)) : "–", unit: "mmHg" },
    { label: "Highest", value: sys.length ? String(Math.max(...sys)) : "–", unit: "mmHg" },
    { label: "Normal readings", value: String(count("normal")), unit: `of ${sys.length}`, zone: "normal" },
    { label: "Borderline", value: String(count("borderline")), unit: `of ${sys.length}`, zone: "borderline" },
    { label: "Danger zone", value: String(count("danger")), unit: `of ${sys.length}`, zone: "danger" },
  ];
  const gt = GLUCOSE_THRESHOLDS[gluType];

  return (
    <div>
      <PageHeader
        eyebrow="Spot risky trends early"
        title="Vitals trends"
        lead="Each point is one reading, coloured by the band it falls in. Click a point to see what was happening that day."
        aside={
          <div className="w-full rounded-2xl border bg-card px-4 pb-2.5 pt-3 shadow-card md:w-72">
            <div className="flex items-baseline justify-between gap-3 text-xs">
              <span className="text-muted-foreground">Time range</span>
              <span className="num font-semibold">Last {days} days</span>
            </div>
            <TactileSlider
              className="mt-1.5"
              label="Time range"
              value={stop}
              min={0}
              max={RANGES.length - 1}
              valueText={`Last ${days} days`}
              onChange={(next) => {
                const picked = RANGES[next] ?? 7;
                void navigate({ to: ".", search: picked === 7 ? {} : { range: `${picked}d` as RangeParam }, replace: true, resetScroll: false });
              }}
            />
            <div aria-hidden className="num mt-1 flex justify-between px-1.5 text-[11px] font-medium text-muted-foreground">
              {RANGES.map((d) => (
                <span key={d} className={d === days ? "text-foreground" : ""}>
                  {d}
                </span>
              ))}
            </div>
          </div>
        }
      />

      <dl className="mb-8 grid grid-cols-2 gap-px overflow-hidden rounded-2xl border bg-border sm:grid-cols-5">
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

      <section className="surface p-5 sm:p-6" aria-labelledby="bp-chart-title">
        <SectionHeader
          id="bp-chart-title"
          className="mb-5"
          title="Systolic against WHO bands"
          subtitle={`Blood pressure over the last ${days} days`}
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
            <TrendChart points={bpPoints} thresholds={[125, 140]} zoneOf={systolicZone} days={days} floor={100} ceiling={160} selectedId={bpId} onSelect={setBpId} height={340} />
          </div>
          <ReadingInspector entry={vitals.find((v) => v.id === bpId)} focus="bp" />
        </div>
      </section>

      <section className="surface mt-8 p-5 sm:p-6" aria-labelledby="glu-chart-title">
        <SectionHeader
          id="glu-chart-title"
          className="mb-5"
          title={gluType === "fasting" ? "Fasting glucose" : "Glucose two hours after meals"}
          subtitle={`Blood glucose over the last ${days} days`}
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
              days={days}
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
          <ReadingInspector entry={vitals.find((v) => v.id === gluId)} focus="glucose" />
        </div>
      </section>

      <section className="surface mt-8 p-5 sm:p-6" aria-labelledby="watch-chart-title">
        <SectionHeader
          id="watch-chart-title"
          className="mb-5"
          title={ws.title}
          subtitle={`Heart rate, SpO2, steps and sleep over the last ${days} days, including values from your watch`}
          actions={
            <TactileRadio
              label="Watch value"
              value={watchSeries}
              onChange={setWatchSeries}
              options={(Object.keys(WATCH_SERIES) as WatchSeries[]).map((key) => ({ value: key, label: WATCH_SERIES[key].label }))}
            />
          }
        />
        <TrendChart
          points={watchPoints}
          days={days}
          floor={ws.floor}
          ceiling={ws.ceiling}
          height={280}
          {...(ws.zoneOf ? { zoneOf: ws.zoneOf } : {})}
          {...(ws.formatY ? { formatY: ws.formatY } : {})}
        />
      </section>
    </div>
  );
}
