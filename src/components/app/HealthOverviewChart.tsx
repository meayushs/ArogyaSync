import { format } from "date-fns";
import { useEffect, useId, useMemo, useState } from "react";
import { CartesianGrid, ComposedChart, Line, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { TimelineMarkerCluster } from "@/lib/health/timeline-markers";
import { useIsMobile } from "@/hooks/use-mobile";
import { useGlucose } from "@/lib/health/store";
import {
  TREND_METRIC_COLOR,
  TREND_METRIC_LABEL,
  TREND_METRIC_UNIT,
  axisTicks,
  type HealthPoint,
  type Reading,
  type TickFormat,
  type TimeWindow,
  type TrendMetric,
} from "@/lib/health/trends";
import type { GlucoseType, Zone } from "@/lib/health/types";
import { sleepText } from "@/lib/health/watch";
import { ZONE_COLOR, ZONE_LABEL, isRiskLabelMetric, zoneBadgeLabel } from "@/lib/health/zones";
import { cn } from "@/lib/utils";
import { zoneText } from "./ZoneBadge";

const NUM = "var(--font-num)";
const TICK = { fontSize: 11, fontWeight: 500, fontFamily: NUM, fill: "var(--muted-foreground)" } as const;

interface MergedRow {
  t: number;
  health?: number;
  healthCount?: number;
  healthZone?: Zone;
  bp?: number;
  bpDiastolic?: number;
  bpZone?: Zone;
  glucose?: number;
  glucoseType?: GlucoseType;
  glucoseZone?: Zone;
  heartRate?: number;
  heartRateZone?: Zone;
  spo2?: number;
  spo2Zone?: Zone;
  steps?: number;
  sleep?: number;
}

const DEFAULT_DOMAIN: Record<TrendMetric, [number, number]> = {
  bp: [95, 165],
  glucose: [70, 200],
  heartRate: [50, 110],
  spo2: [90, 100],
  steps: [0, 12000],
  sleep: [0, 10],
};

function domainForMetric(metric: TrendMetric, values: number[]): [number, number] {
  const [floor, ceiling] = DEFAULT_DOMAIN[metric];
  if (values.length === 0) return [floor, ceiling];
  const minVal = Math.min(floor, ...values);
  const maxVal = Math.max(ceiling, ...values);
  if (metric === "steps") {
    return [0, Math.ceil(maxVal / 1000) * 1000];
  }
  if (metric === "spo2") {
    return [Math.max(70, Math.floor(minVal - 1)), 100];
  }
  if (metric === "sleep") {
    return [0, Math.max(10, Math.ceil(maxVal))];
  }
  return [Math.floor(minVal / 10) * 10, Math.ceil(maxVal / 10) * 10];
}

function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    setReduced(mq.matches);
    const onChange = (e: MediaQueryListEvent) => setReduced(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return reduced;
}

function formatMetricValue(metric: TrendMetric, value: number, row: MergedRow, glu: { show: (v: number) => string; label: string }): string {
  if (metric === "bp") return `${value}/${row.bpDiastolic ?? "–"} mmHg`;
  if (metric === "glucose") {
    const kind = row.glucoseType === "post" ? " (Post-meal)" : row.glucoseType === "fasting" ? " (Fasting)" : "";
    return `${glu.show(value)} ${glu.label}${kind}`;
  }
  if (metric === "heartRate") return `${value} bpm`;
  if (metric === "spo2") return `${value}%`;
  if (metric === "steps") return `${value.toLocaleString("en-IN")} steps`;
  return sleepText(Math.round(value * 60));
}

function zoneOfRow(metric: TrendMetric, row: MergedRow): Zone | undefined {
  if (metric === "bp") return row.bpZone;
  if (metric === "glucose") return row.glucoseZone;
  if (metric === "heartRate") return row.heartRateZone;
  if (metric === "spo2") return row.spo2Zone;
  return undefined;
}

interface TooltipPayloadItem {
  dataKey?: string | number;
  payload?: MergedRow;
}

function ChartTooltip({
  active,
  payload,
  selectedMetrics,
  ticksAs,
  glu,
}: {
  active?: boolean;
  payload?: TooltipPayloadItem[];
  selectedMetrics: readonly TrendMetric[];
  ticksAs: TickFormat;
  glu: { show: (v: number) => string; label: string };
}) {
  if (!active || !payload?.length) return null;
  const row = payload[0]?.payload;
  if (!row) return null;

  const hasSelection = selectedMetrics.length > 0;
  const stamp = format(new Date(row.t), ticksAs === "HH:mm" ? "d MMM, HH:mm" : "d MMM yyyy");

  return (
    <div className="min-w-48 rounded-xl border bg-popover/95 px-3.5 py-2.5 text-popover-foreground shadow-pop backdrop-blur-sm max-sm:min-w-40 max-sm:max-w-[calc(100vw-4rem)]">
      <div className="num text-[11px] font-medium text-muted-foreground">{stamp}</div>

      {!hasSelection && row.health !== undefined && (
        <div className="mt-1.5 grid gap-1">
          <div className="flex items-center justify-between gap-4">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <span className="size-2 rounded-full bg-primary" />
              Health Points
            </span>
            <span className="num text-sm font-semibold">
              {row.health}
              <span className="ml-0.5 text-[11px] font-normal text-muted-foreground">/100</span>
            </span>
          </div>
          <div className="flex items-center justify-between gap-3 text-[11px]">
            <span className="text-muted-foreground">
              {row.healthCount ?? 1} {(row.healthCount ?? 1) === 1 ? "reading" : "readings"}
            </span>
            {row.healthZone && (
              <span className={cn("font-medium", zoneText(row.healthZone))}>
                {ZONE_LABEL[row.healthZone]}
              </span>
            )}
          </div>
        </div>
      )}

      {hasSelection && (
        <div className="mt-1.5 grid gap-2">
          {selectedMetrics.map((metric) => {
            const val = row[metric];
            if (val === undefined) return null;
            const zone = zoneOfRow(metric, row);
            return (
              <div key={metric} className="grid gap-0.5">
                <div className="flex items-center justify-between gap-4">
                  <span className="flex items-center gap-1.5 text-xs font-medium">
                    <span className="size-2 shrink-0 rounded-full" style={{ backgroundColor: TREND_METRIC_COLOR[metric] }} />
                    {TREND_METRIC_LABEL[metric]}
                  </span>
                  <span className="num text-xs font-semibold">{formatMetricValue(metric, val, row, glu)}</span>
                </div>
                {zone && (
                  <span className={cn("pl-3.5 text-[11px] font-medium", zoneText(zone))}>
                    {isRiskLabelMetric(metric) ? zoneBadgeLabel(zone, metric) : ZONE_LABEL[zone]}
                  </span>
                )}
              </div>
            );
          })}
          {row.health !== undefined && (
            <div className="mt-0.5 flex items-center justify-between gap-3 border-t pt-1.5 text-[11px] text-muted-foreground">
              <span>Ref: Health Points</span>
              <span className="num">{row.health}/100</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Hero Vitals Trends chart:
 * - Default view renders Overall Health Points (0–100) crisp in the foreground.
 * - When specific metrics are selected, Overall Health Points smoothly blurs into the background
 *   on its own hidden 0–100 Y-axis while highlighted metric lines draw sharply on top.
 */
export function HealthOverviewChart({
  healthPoints,
  readings,
  selectedMetrics,
  window,
  ticksAs,
  markers = [],
}: {
  healthPoints: readonly HealthPoint[];
  readings: readonly Reading[];
  selectedMetrics: readonly TrendMetric[];
  window: TimeWindow;
  ticksAs: TickFormat;
  markers?: readonly TimelineMarkerCluster[];
}) {
  const phone = useIsMobile();
  const reducedMotion = useReducedMotion();
  const glu = useGlucose();
  const filterId = useId().replace(/:/g, "");
  const blurFilterId = `health-blur-${filterId}`;

  const hasSelection = selectedMetrics.length > 0;
  const chartHeight = phone ? 250 : 320;
  const ticks = axisTicks(window, ticksAs, phone ? (ticksAs === "MMM yyyy" ? 3 : 4) : 7);

  const data = useMemo<MergedRow[]>(() => {
    const byTime = new Map<number, MergedRow>();
    const rowAt = (t: number) => {
      const existing = byTime.get(t);
      if (existing) return existing;
      const created: MergedRow = { t };
      byTime.set(t, created);
      return created;
    };

    for (const hp of healthPoints) {
      if (hp.t < window.start || hp.t > window.end) continue;
      const row = rowAt(hp.t);
      row.health = hp.score;
      row.healthCount = hp.count;
      row.healthZone = hp.zone;
    }

    if (hasSelection) {
      const wanted = new Set(selectedMetrics);
      for (const r of readings) {
        if (!wanted.has(r.metric) || r.t < window.start || r.t > window.end) continue;
        const row = rowAt(r.t);
        if (r.metric === "bp") {
          row.bp = r.value;
          if (r.secondary !== undefined) row.bpDiastolic = r.secondary;
          if (r.zone) row.bpZone = r.zone;
        } else if (r.metric === "glucose") {
          row.glucose = r.value;
          if (r.glucoseType) row.glucoseType = r.glucoseType;
          if (r.zone) row.glucoseZone = r.zone;
        } else if (r.metric === "heartRate") {
          row.heartRate = r.value;
          if (r.zone) row.heartRateZone = r.zone;
        } else if (r.metric === "spo2") {
          row.spo2 = r.value;
          if (r.zone) row.spo2Zone = r.zone;
        } else if (r.metric === "steps") {
          row.steps = r.value;
        } else if (r.metric === "sleep") {
          row.sleep = r.value;
        }
      }
    }

    return [...byTime.values()].sort((a, b) => a.t - b.t);
  }, [healthPoints, readings, selectedMetrics, hasSelection, window.start, window.end]);

  const domains = useMemo(() => {
    const out = {} as Record<TrendMetric, [number, number]>;
    for (const m of selectedMetrics) {
      const vals = data.flatMap((d) => (d[m] !== undefined ? [d[m]!] : []));
      out[m] = domainForMetric(m, vals);
    }
    return out;
  }, [data, selectedMetrics]);

  const primaryMetric = selectedMetrics[0];
  const secondaryMetric = selectedMetrics.length === 2 ? selectedMetrics[1] : undefined;

  const formatAxisTick = (metric: TrendMetric, v: number) => {
    if (metric === "glucose") return glu.show(v);
    if (metric === "steps") return v >= 1000 ? `${Math.round(v / 100) / 10}k` : String(v);
    return String(v);
  };

  if (data.length === 0) {
    return (
      <div style={{ height: chartHeight }} className="grid place-items-center rounded-xl border border-dashed text-sm text-muted-foreground">
        No readings in this period yet.
      </div>
    );
  }

  return (
    <div className="grid gap-4">
      <div
        role="img"
        aria-label={
          hasSelection
            ? `Trend chart comparing ${selectedMetrics.map((m) => TREND_METRIC_LABEL[m]).join(", ")} against Overall Health Points baseline (${data.length} points).`
            : `Overall Health Points trend chart showing ${data.length} recorded points from 0 to 100.`
        }
        data-health-overview-chart
        data-blurred-bg={hasSelection ? "true" : "false"}
        style={{ height: chartHeight }}
        className="w-full overflow-x-clip [&_.recharts-wrapper]:outline-hidden"
      >
        <ResponsiveContainer width="100%" height="100%">
          <ComposedChart data={data} margin={{ top: 10, right: secondaryMetric ? 4 : phone ? 18 : 10, bottom: 0, left: -8 }}>
            <defs>
              <filter id={blurFilterId} x="-10%" y="-10%" width="120%" height="120%">
                <feGaussianBlur stdDeviation="1.8" />
              </filter>
            </defs>

            <CartesianGrid stroke="var(--border)" strokeDasharray="3 4" vertical={false} />

            {markers.map((marker) => (
              <ReferenceLine
                key={marker.id}
                x={marker.t}
                yAxisId="health"
                stroke="var(--primary)"
                strokeDasharray="4 4"
                strokeOpacity={0.65}
              />
            ))}

            <XAxis
              dataKey="t"
              type="number"
              scale="time"
              domain={[window.start, window.end]}
              ticks={ticks}
              tickFormatter={(t: number) => format(new Date(t), ticksAs)}
              interval={0}
              axisLine={false}
              tickLine={false}
              tick={TICK}
              tickMargin={10}
            />

            {/* Independent 0–100 axis for Overall Health Points so metric scales never squash it */}
            <YAxis
              yAxisId="health"
              domain={[0, 100]}
              ticks={[0, 25, 50, 75, 100]}
              hide={hasSelection}
              axisLine={false}
              tickLine={false}
              tick={TICK}
              width={40}
            />

            {/* One independent axis per selected metric for smart dual/multi-scale readability */}
            {selectedMetrics.map((metric) => {
              const isLeft = metric === primaryMetric;
              const isRight = metric === secondaryMetric;
              const [dMin, dMax] = domains[metric];
              return (
                <YAxis
                  key={metric}
                  yAxisId={metric}
                  orientation={isRight ? "right" : "left"}
                  domain={[dMin, dMax]}
                  hide={!isLeft && !isRight}
                  tickFormatter={(v: number) => formatAxisTick(metric, v)}
                  axisLine={false}
                  tickLine={false}
                  tick={TICK}
                  width={isLeft || isRight ? 44 : 0}
                />
              );
            })}

            <Tooltip
              cursor={{ stroke: "var(--border)", strokeDasharray: "4 4", strokeWidth: 1 }}
              content={<ChartTooltip selectedMetrics={selectedMetrics} ticksAs={ticksAs} glu={glu} />}
            />

            {/* Background/Default: Overall Health Points (always lowest SVG z-index) */}
            <Line
              yAxisId="health"
              dataKey="health"
              name="Overall Health Points"
              type="monotone"
              connectNulls
              className="health-ref-line"
              stroke={hasSelection ? "var(--muted-foreground)" : "var(--primary)"}
              strokeOpacity={hasSelection ? 0.28 : 1}
              strokeWidth={hasSelection ? 2 : 2.5}
              style={{
                filter: hasSelection ? `url(#${blurFilterId})` : "none",
                transition: reducedMotion ? "none" : "filter 260ms cubic-bezier(0.22, 1, 0.36, 1)",
              }}
              isAnimationActive={!reducedMotion}
              animationDuration={380}
              animationEasing="ease-out"
              dot={
                hasSelection
                  ? false
                  : (raw: unknown) => {
                      const { cx, cy, payload } = raw as { cx?: number; cy?: number; payload?: MergedRow };
                      if (cx === undefined || cy === undefined || payload?.health === undefined) return <g key="hp-empty" />;
                      const dotColor = payload.healthZone ? ZONE_COLOR[payload.healthZone] : "var(--primary)";
                      return (
                        <circle
                          key={`hp-${payload.t}`}
                          cx={cx}
                          cy={cy}
                          r={phone ? 3.5 : 4}
                          fill={dotColor}
                          stroke="var(--card)"
                          strokeWidth={1.75}
                        />
                      );
                    }
              }
              activeDot={hasSelection ? false : { r: 6, fill: "var(--primary)", stroke: "var(--card)", strokeWidth: 2 }}
            />

            {/* Foreground: Highlighted selected metrics at full crispness */}
            {selectedMetrics.map((metric) => (
              <Line
                key={metric}
                yAxisId={metric}
                dataKey={metric}
                name={TREND_METRIC_LABEL[metric]}
                type="monotone"
                connectNulls
                className="metric-series-line"
                stroke={TREND_METRIC_COLOR[metric]}
                strokeWidth={2.5}
                strokeLinecap="round"
                isAnimationActive={!reducedMotion}
                animationDuration={380}
                animationEasing="ease-out"
                dot={(raw: unknown) => {
                  const { cx, cy, payload } = raw as { cx?: number; cy?: number; payload?: MergedRow };
                  if (cx === undefined || cy === undefined || !payload || payload[metric] === undefined) {
                    return <g key={`${metric}-empty`} />;
                  }
                  const zone = zoneOfRow(metric, payload);
                  return (
                    <circle
                      key={`${metric}-${payload.t}`}
                      cx={cx}
                      cy={cy}
                      r={phone ? 3.5 : 4}
                      fill={zone ? ZONE_COLOR[zone] : TREND_METRIC_COLOR[metric]}
                      stroke="var(--card)"
                      strokeWidth={1.75}
                    />
                  );
                }}
                activeDot={{ r: 6, fill: TREND_METRIC_COLOR[metric], stroke: "var(--card)", strokeWidth: 2 }}
              />
            ))}
          </ComposedChart>
        </ResponsiveContainer>
      </div>

      {/* Compact legend reflecting active state */}
      <ul className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
        <li
          className={cn(
            "inline-flex items-center gap-2 transition-opacity duration-200",
            hasSelection ? "text-muted-foreground opacity-65" : "font-medium text-foreground",
          )}
        >
          <span
            aria-hidden
            className="h-0.5 w-4 rounded-full"
            style={{
              backgroundColor: hasSelection ? "var(--muted-foreground)" : "var(--primary)",
              opacity: hasSelection ? 0.55 : 1,
            }}
          />
          Overall Health Points (0–100)
          {hasSelection && <span className="text-[11px] text-muted-foreground">· background</span>}
        </li>
        {selectedMetrics.map((metric) => (
          <li key={metric} className="inline-flex items-center gap-2 font-medium text-foreground">
            <span aria-hidden className="h-0.5 w-4 rounded-full" style={{ backgroundColor: TREND_METRIC_COLOR[metric] }} />
            <span>{TREND_METRIC_LABEL[metric]}</span>
            <span className="num text-[11px] font-normal text-muted-foreground">
              {metric === "glucose" ? glu.label : TREND_METRIC_UNIT[metric]}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
