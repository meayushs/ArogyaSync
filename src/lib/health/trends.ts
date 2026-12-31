import { addMonths, format, startOfDay, startOfMonth } from "date-fns";
import type { HealthScoreSummary } from "./snapshot";
import type { Entry, GlucoseType, Sex, Zone } from "./types";
import { sleepHours } from "./watch";
import { BP_THRESHOLDS, GLUCOSE_THRESHOLDS, METRICS, bpZone, glucoseZone, heartRateZone } from "./zones";

/** Time ranges and filters of the Vitals Trends page. Pure, so the page, the charts and the tests agree. */

export const RANGE_KEYS = ["24h", "7d", "14d", "30d", "3m", "6m", "1y", "all"] as const;
export type RangeKey = (typeof RANGE_KEYS)[number];
export type RangeChoice = RangeKey | "custom";
export const DEFAULT_RANGE: RangeKey = "7d";
export const RANGE_LABEL: Record<RangeKey, string> = { "24h": "24H", "7d": "7D", "14d": "14D", "30d": "30D", "3m": "3M", "6m": "6M", "1y": "1Y", all: "All" };
const RANGE_TEXT: Record<RangeKey, string> = {
  "24h": "the last 24 hours",
  "7d": "the last 7 days",
  "14d": "the last 14 days",
  "30d": "the last 30 days",
  "3m": "the last 3 months",
  "6m": "the last 6 months",
  "1y": "the last year",
  all: "all time",
};

const DAY = 86_400_000;
const DAYS: Partial<Record<RangeKey, number>> = { "7d": 7, "14d": 14, "30d": 30 };
const MONTHS: Partial<Record<RangeKey, number>> = { "3m": 3, "6m": 6, "1y": 12 };

export interface TimeWindow {
  start: number;
  end: number;
}

const endOfToday = (now: number) => startOfDay(now).getTime() + DAY - 1;

/** A calendar day written as yyyy-MM-dd, or null when it is not a real day. */
export function parseDay(text: string | undefined): Date | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text ?? "");
  if (!m) return null;
  const date = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return date.getMonth() === Number(m[2]) - 1 && date.getDate() === Number(m[3]) ? date : null;
}
export const dayText = (date: Date | number) => format(date, "yyyy-MM-dd");

/** Why a custom range cannot be used, or null when it can. */
export function customRangeProblem(from: string | undefined, to: string | undefined, now = Date.now()): string | null {
  const a = parseDay(from);
  const b = parseDay(to);
  if (!a || !b) return "Choose both a From and a To date.";
  if (a.getTime() > b.getTime()) return "The From date must be on or before the To date.";
  if (b.getTime() > endOfToday(now)) return "The To date cannot be in the future.";
  return null;
}

/** The stretch of time a range covers. "All" starts at the earliest reading. */
export function rangeWindow(choice: RangeChoice, now: number, opts: { earliest?: number | undefined; from?: string | undefined; to?: string | undefined } = {}): TimeWindow {
  const end = endOfToday(now);
  if (choice === "custom") {
    const a = parseDay(opts.from);
    const b = parseDay(opts.to);
    if (a && b && a.getTime() <= b.getTime()) return { start: a.getTime(), end: b.getTime() + DAY - 1 };
    return rangeWindow(DEFAULT_RANGE, now);
  }
  if (choice === "24h") return { start: now - DAY, end: now };
  const days = DAYS[choice];
  if (days) return { start: startOfDay(now).getTime() - (days - 1) * DAY, end };
  const months = MONTHS[choice];
  if (months) return { start: startOfDay(addMonths(now, -months)).getTime(), end };
  const first = opts.earliest !== undefined && opts.earliest < now ? startOfDay(opts.earliest).getTime() : startOfDay(now).getTime() - 29 * DAY;
  // A lone day would leave the chart with no width.
  return { start: Math.min(first, startOfDay(now).getTime() - 6 * DAY), end };
}

export function rangeText(choice: RangeChoice, window: TimeWindow): string {
  if (choice !== "custom") return RANGE_TEXT[choice];
  return `${format(window.start, "d MMM yyyy")} to ${format(window.end, "d MMM yyyy")}`;
}

export type TickFormat = "HH:mm" | "MMM d" | "MMM yyyy";

/** Date labels: hours for a day, days up to about three months, months beyond. */
export function tickFormat(choice: RangeChoice, window: TimeWindow): TickFormat {
  if (choice === "24h") return "HH:mm";
  if (choice === "7d" || choice === "14d" || choice === "30d" || choice === "3m") return "MMM d";
  if (choice === "6m" || choice === "1y") return "MMM yyyy";
  // "All" and custom ranges follow their own length.
  const span = window.end - window.start;
  if (span <= 2 * DAY) return "HH:mm";
  return span <= 100 * DAY ? "MMM d" : "MMM yyyy";
}

/** Evenly spaced label positions, never more than `max`, each on a whole hour, day or month. */
export function axisTicks(window: TimeWindow, fmt: TickFormat, max: number): number[] {
  const ticks: number[] = [];
  const limit = Math.max(2, max);
  if (fmt === "MMM yyyy") {
    const months: number[] = [];
    for (let d = startOfMonth(window.start); d.getTime() <= window.end; d = addMonths(d, 1)) {
      if (d.getTime() >= window.start) months.push(d.getTime());
    }
    const step = Math.max(1, Math.ceil(months.length / limit));
    for (let i = months.length - 1; i >= 0; i -= step) ticks.unshift(months[i] ?? 0);
    return ticks;
  }
  const unit = fmt === "HH:mm" ? 3_600_000 : DAY;
  const count = Math.floor((window.end - window.start) / unit) + 1;
  const step = Math.max(1, Math.ceil(count / limit));
  if (fmt === "HH:mm") {
    const lastHour = Math.floor(window.end / unit) * unit;
    for (let t = lastHour; t >= window.start; t -= step * unit) ticks.unshift(t);
    return ticks;
  }
  // Day labels sit at midday so a point logged that day lines up with its label.
  for (let d = startOfDay(window.end).getTime(); d + DAY / 2 >= window.start; d -= step * DAY) ticks.unshift(d + DAY / 2);
  return ticks;
}

export const TREND_METRICS = ["bp", "glucose", "heartRate", "spo2", "steps", "sleep"] as const;
export type TrendMetric = (typeof TREND_METRICS)[number];
export const TREND_METRIC_LABEL: Record<TrendMetric, string> = { bp: "Blood pressure", glucose: "Glucose", heartRate: "Heart rate", spo2: "SpO2", steps: "Steps", sleep: "Sleep" };
export const TREND_METRIC_UNIT: Record<TrendMetric, string> = { bp: "mmHg", glucose: "mg/dL", heartRate: "bpm", spo2: "%", steps: "steps", sleep: "h" };

/** Theme-aligned accessible stroke colors for each overlaid metric line (all come from src/styles.css tokens). */
export const TREND_METRIC_COLOR: Record<TrendMetric, string> = {
  bp: "var(--primary)",
  heartRate: "var(--zone-danger)",
  spo2: "var(--royal)",
  glucose: "var(--zone-borderline)",
  steps: "var(--zone-normal)",
  sleep: "var(--moon)",
};

export type TrendCategoryId = "cardiovascular" | "metabolic" | "body_activity";
export interface TrendCategoryDef {
  id: TrendCategoryId;
  label: string;
  metrics: readonly TrendMetric[];
}

/** Every plotted Vitals Trends metric grouped into collapsible filter categories. */
export const TREND_METRIC_CATEGORIES: readonly TrendCategoryDef[] = [
  { id: "cardiovascular", label: "Cardiovascular", metrics: ["bp", "heartRate", "spo2"] },
  { id: "metabolic", label: "Metabolic & Sugar", metrics: ["glucose"] },
  { id: "body_activity", label: "Body & Activity", metrics: ["steps", "sleep"] },
];

export type CategoryCheckState = "all" | "some" | "none";

export function categorySelectionState(selected: readonly TrendMetric[], categoryMetrics: readonly TrendMetric[]): CategoryCheckState {
  const hits = categoryMetrics.filter((m) => selected.includes(m)).length;
  if (hits === 0) return "none";
  return hits === categoryMetrics.length ? "all" : "some";
}

/** Clicking a category parent checkbox selects all metrics in it, or clears them all when already checked. */
export function toggleCategory(current: readonly TrendMetric[], categoryMetrics: readonly TrendMetric[]): TrendMetric[] {
  const allChecked = categorySelectionState(current, categoryMetrics) === "all";
  const next = allChecked
    ? current.filter((m) => !categoryMetrics.includes(m))
    : [...new Set([...current, ...categoryMetrics])];
  return next.length === 0 || next.length === TREND_METRICS.length ? [] : TREND_METRICS.filter((m) => next.includes(m));
}

export const TREND_SOURCES = ["manual", "lab", "watch"] as const;
export type TrendSource = (typeof TREND_SOURCES)[number];
export const TREND_SOURCE_LABEL: Record<TrendSource | "all", string> = { all: "All", manual: "Manual", lab: "Lab Scan", watch: "Smartwatch" };
export const TREND_STATUS_LABEL: Record<Zone | "all", string> = { all: "All", normal: "Normal", borderline: "Borderline", danger: "Danger" };

export interface Reading {
  /** The record the value came from. */
  entryId: string;
  metric: TrendMetric;
  t: number;
  value: number;
  /** Diastolic, beside a systolic value. */
  secondary?: number;
  glucoseType?: GlucoseType;
  source: TrendSource;
  /** Left out for values with no band (steps and sleep). */
  zone?: Zone;
}

/** Every chartable value in the records: logged vitals, watch days, and the vitals found on scanned or typed reports. */
export function trendReadings(entries: Entry[], sex?: Sex): Reading[] {
  const out: Reading[] = [];
  for (const e of entries) {
    const t = new Date(e.at).getTime();
    if (!Number.isFinite(t)) continue;
    const source: TrendSource = e.kind === "vitals" ? (e.via === "watch" ? "watch" : "manual") : e.via === "manual" ? "manual" : "lab";
    const add = (metric: TrendMetric, value: number, zone: Zone | undefined, extra: Partial<Reading> = {}) =>
      out.push({ entryId: e.id, metric, t, value, source, ...(zone ? { zone } : {}), ...extra });
    if (e.systolic !== undefined) add("bp", e.systolic, bpZone(e.systolic, e.diastolic), e.diastolic !== undefined ? { secondary: e.diastolic } : {});
    if (e.heartRate !== undefined) add("heartRate", e.heartRate, heartRateZone(e.heartRate));
    if (e.kind === "vitals") {
      if (e.glucose !== undefined) {
        const glucoseType = e.glucoseType ?? "fasting";
        add("glucose", e.glucose, glucoseZone(e.glucose, glucoseType), { glucoseType });
      }
      if (e.spo2 !== undefined) add("spo2", e.spo2, METRICS.spo2.zone(e.spo2, sex));
      if (e.steps !== undefined) add("steps", e.steps, undefined);
      if (e.sleepMinutes !== undefined) add("sleep", sleepHours(e.sleepMinutes), undefined);
    } else {
      for (const m of e.metrics) {
        if (m.key === "fasting_glucose") add("glucose", m.value, glucoseZone(m.value, "fasting"), { glucoseType: "fasting" });
        if (m.key === "pp_glucose") add("glucose", m.value, glucoseZone(m.value, "post"), { glucoseType: "post" });
        if (m.key === "spo2") add("spo2", m.value, METRICS.spo2.zone(m.value, sex));
      }
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

export interface TrendFilters {
  /** Metrics to show; an empty list means all of them. */
  metrics: TrendMetric[];
  source: TrendSource | "all";
  status: Zone | "all";
}
export const NO_FILTERS: TrendFilters = { metrics: [], source: "all", status: "all" };

export const metricShown = (filters: TrendFilters, metric: TrendMetric) => filters.metrics.length === 0 || filters.metrics.includes(metric);

/** How many of the three filters differ from their defaults. */
export function activeFilterCount(filters: TrendFilters): number {
  const allMetrics = filters.metrics.length === 0 || filters.metrics.length === TREND_METRICS.length;
  return (allMetrics ? 0 : 1) + (filters.source === "all" ? 0 : 1) + (filters.status === "all" ? 0 : 1);
}

/** Count shown in the Filters trigger badge: individual selected metrics plus active Source/Status facets. */
export function selectedFilterCount(filters: TrendFilters): number {
  const metrics = filters.metrics.length === TREND_METRICS.length ? 0 : filters.metrics.length;
  return metrics + (filters.source === "all" ? 0 : 1) + (filters.status === "all" ? 0 : 1);
}

export interface HealthPoint {
  id: string;
  t: number;
  score: number;
  count: number;
  zone: Zone;
}

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

export function healthScoreZone(score: number): Zone {
  if (score >= 80) return "normal";
  if (score >= 60) return "borderline";
  return "danger";
}

/** Maps a single reading onto a 0–100 wellness score aligned with ArogyaSync's bands. */
export function readingHealthScore(r: Reading): number {
  if (r.metric === "steps") {
    if (r.value >= 8000) return 96;
    if (r.value >= 5000) return 82;
    if (r.value >= 3000) return 70;
    return 56;
  }
  if (r.metric === "sleep") {
    if (r.value >= 7 && r.value <= 9) return 96;
    if ((r.value >= 6 && r.value < 7) || (r.value > 9 && r.value <= 10)) return 82;
    if (r.value >= 5 && r.value < 6) return 66;
    return 48;
  }
  if (r.metric === "bp") {
    const zone = bpZone(r.value, r.secondary);
    if (zone === "normal") return Math.round(clamp(100 - Math.max(0, r.value - 108) * 0.8, 88, 100));
    if (zone === "borderline") {
      const span = Math.max(1, BP_THRESHOLDS.systolicDangerFrom - BP_THRESHOLDS.systolicBorderlineFrom);
      const sysOffset = Math.max(0, r.value - BP_THRESHOLDS.systolicBorderlineFrom);
      return Math.round(clamp(78 - (sysOffset / span) * 18, 60, 78));
    }
    return Math.round(clamp(56 - Math.max(0, r.value - BP_THRESHOLDS.systolicDangerFrom) * 1.1, 22, 56));
  }
  if (r.metric === "glucose") {
    const type = r.glucoseType ?? "fasting";
    const t = GLUCOSE_THRESHOLDS[type];
    if (r.value < t.borderlineFrom) return Math.round(clamp(98 - Math.max(0, r.value - (type === "fasting" ? 80 : 100)) * 0.45, 84, 98));
    if (r.value < t.dangerFrom) {
      const span = Math.max(1, t.dangerFrom - t.borderlineFrom);
      return Math.round(clamp(78 - ((r.value - t.borderlineFrom) / span) * 18, 60, 78));
    }
    return Math.round(clamp(56 - (r.value - t.dangerFrom) * 0.4, 20, 56));
  }
  if (r.metric === "heartRate") {
    if (r.zone === "normal") return Math.round(clamp(98 - Math.abs(r.value - 72) * 0.35, 86, 98));
    if (r.zone === "borderline") return 68;
    return 40;
  }
  if (r.metric === "spo2") {
    if (r.value >= 95) return Math.round(clamp(88 + (r.value - 95) * 2.4, 88, 100));
    if (r.value >= 90) return Math.round(clamp(62 + (r.value - 90) * 3, 62, 76));
    return 35;
  }
  return r.zone === "normal" ? 94 : r.zone === "borderline" ? 68 : 40;
}

/**
 * Overall Health Points curve (0–100) computed from real readings in the selected time window.
 * Deliberately ignores selected metric filters so it remains an honest reference line in the background.
 */
export function overallHealthSeries(
  readings: readonly Reading[],
  filters: Pick<TrendFilters, "source">,
  window: TimeWindow,
): HealthPoint[] {
  const hourly = window.end - window.start <= 2 * DAY;
  const buckets = new Map<string, { sumT: number; sumScore: number; count: number }>();

  for (const r of readings) {
    if (r.t < window.start || r.t > window.end) continue;
    if (filters.source !== "all" && r.source !== filters.source) continue;
    const key = hourly ? format(r.t, "yyyy-MM-dd-HH") : format(r.t, "yyyy-MM-dd");
    const bucket = buckets.get(key) ?? { sumT: 0, sumScore: 0, count: 0 };
    bucket.sumT += r.t;
    bucket.sumScore += readingHealthScore(r);
    bucket.count += 1;
    buckets.set(key, bucket);
  }

  return [...buckets.entries()]
    .map(([key, b]) => {
      const score = Math.round(b.sumScore / b.count);
      return { id: `hp-${key}`, t: Math.round(b.sumT / b.count), score, count: b.count, zone: healthScoreZone(score) };
    })
    .sort((a, b) => a.t - b.t);
}

export interface TrendInsightPayload {
  metricKeys: TrendMetric[];
  eyebrowMetric: string;
  rangeLabel: string;
  latestReading: string;
  latestTimestamp: number;
  seriesSummary: string;
  /** True when only one data point exists in the window; UI shows honest single-point copy instead of trend claims. */
  singlePoint?: boolean;
  pointDateLabel?: string;
}

const REFERENCE_HINT: Record<TrendMetric, string> = {
  bp: "< 120/80 mmHg normal, 120–139 / 80–89 borderline, ≥ 140/90 high",
  glucose: "fasting below 110 mg/dL, post-meal below 140 mg/dL",
  heartRate: "60–100 bpm resting",
  spo2: "95–100%",
  steps: "aim for 7,000–10,000 steps/day",
  sleep: "aim for 7–9 hours/night",
};

function directionOf(values: readonly number[]): "rising" | "falling" | "stable" {
  if (values.length < 2) return "stable";
  const first = values[0] ?? 0;
  const last = values[values.length - 1] ?? 0;
  const delta = last - first;
  const threshold = Math.max(1, Math.abs(first) * 0.03);
  if (delta > threshold) return "rising";
  if (delta < -threshold) return "falling";
  return "stable";
}

/**
 * Builds a concise, privacy-safe summary of the currently selected metric(s) and time window
 * for KayaSaiyam AI's single long insight card. Returns null when there are no readings to analyze.
 */
export function buildTrendInsightPayload(
  selectedMetrics: readonly TrendMetric[],
  shownReadings: readonly Reading[],
  healthPoints: readonly HealthPoint[],
  periodLabel: string,
  canonicalHealth?: HealthScoreSummary,
): TrendInsightPayload | null {
  if (selectedMetrics.length === 0) {
    if (healthPoints.length === 0) return null;
    const scores = healthPoints.map((p) => p.score);
    const latest = healthPoints[healthPoints.length - 1]!;
    const avg = Math.round(scores.reduce((a, b) => a + b, 0) / scores.length);
    const dir = directionOf(scores);
    const hasCanonical = canonicalHealth?.score !== null && canonicalHealth?.score !== undefined;
    const displayScore = hasCanonical ? `${canonicalHealth.score}%` : `${latest.score}/100`;
    const singlePoint = healthPoints.length === 1;
    const pointDateLabel = format(latest.t, "d MMM yyyy");
    // When a canonical Health Score exists, omit the separate per-day points score so AI copy never conflicts with Overview.
    const seriesSummary = hasCanonical
      ? `Canonical Overall Health Score: ${canonicalHealth.score}% (${canonicalHealth.zone ?? "normal"}; ${canonicalHealth.context}). Logged days in ${periodLabel}: ${healthPoints.length}${singlePoint ? ` (${pointDateLabel})` : `, direction ${dir}`}.`
      : `Overall Health Points (0–100 scale, 80+ normal, 60–79 borderline, below 60 danger) over ${periodLabel}: ${healthPoints.length} data points, latest ${latest.score}/100 (${latest.zone}), average ${avg}/100, min ${Math.min(...scores)}, max ${Math.max(...scores)}, direction ${dir}.`;
    return {
      metricKeys: [],
      eyebrowMetric: hasCanonical ? "Health Score" : "Overall Health Points",
      rangeLabel: periodLabel,
      latestReading: displayScore,
      latestTimestamp: latest.t,
      seriesSummary,
      ...(singlePoint ? { singlePoint: true, pointDateLabel } : {}),
    };
  }

  const lines: string[] = [];
  let latestTimestamp = 0;
  let latestReading = "";
  let totalPoints = 0;
  for (const metric of selectedMetrics) {
    const items = shownReadings.filter((r) => r.metric === metric).sort((a, b) => a.t - b.t);
    if (items.length === 0) continue;
    totalPoints += items.length;
    const values = items.map((r) => r.value);
    const last = items[items.length - 1]!;
    const avg = Math.round((values.reduce((a, b) => a + b, 0) / values.length) * 10) / 10;
    const dir = directionOf(values);
    const unit = TREND_METRIC_UNIT[metric];
    const normal = items.filter((r) => r.zone === "normal").length;
    const borderline = items.filter((r) => r.zone === "borderline").length;
    const danger = items.filter((r) => r.zone === "danger").length;
    const lastText =
      metric === "bp" ? `${last.value}/${last.secondary ?? "–"} mmHg` : `${last.value} ${unit}`;
    if (last.t >= latestTimestamp) {
      latestTimestamp = last.t;
      latestReading = selectedMetrics.length === 1 ? lastText : `${TREND_METRIC_LABEL[metric]} ${lastText}`;
    }
    const bandText =
      normal + borderline + danger > 0
        ? `, bands: ${normal} normal / ${borderline} borderline / ${danger} danger`
        : "";
    lines.push(
      `${TREND_METRIC_LABEL[metric]} (${REFERENCE_HINT[metric]}): ${items.length} readings, latest ${lastText}${last.zone ? ` (${last.zone})` : ""}, average ${avg} ${unit}, min ${Math.min(...values)}, max ${Math.max(...values)}, direction ${dir}${bandText}.`,
    );
  }

  if (lines.length === 0) return null;
  const singlePoint = totalPoints === 1;
  const pointDateLabel = singlePoint ? format(latestTimestamp, "d MMM yyyy") : undefined;
  return {
    metricKeys: [...selectedMetrics],
    eyebrowMetric: selectedMetrics.map((m) => TREND_METRIC_LABEL[m]).join(" & "),
    rangeLabel: periodLabel,
    latestReading,
    latestTimestamp,
    seriesSummary: `${lines.join(" ")} Window: ${periodLabel}.`,
    ...(singlePoint ? { singlePoint: true, ...(pointDateLabel ? { pointDateLabel } : {}) } : {}),
  };
}

/** Readings inside the window that pass every filter. A value with no band shows only when Status is All. */
export function filterReadings(readings: Reading[], filters: TrendFilters, window: TimeWindow): Reading[] {
  return readings.filter(
    (r) =>
      r.t >= window.start &&
      r.t <= window.end &&
      metricShown(filters, r.metric) &&
      (filters.source === "all" || r.source === filters.source) &&
      (filters.status === "all" || r.zone === filters.status),
  );
}

/** Tapping a metric chip: from "all", it narrows to that one; removing the last one returns to all. */
export function toggleMetric(current: TrendMetric[], metric: TrendMetric): TrendMetric[] {
  const all = current.length === 0 || current.length === TREND_METRICS.length;
  if (all) return [metric];
  const next = current.includes(metric) ? current.filter((m) => m !== metric) : [...current, metric];
  return next.length === TREND_METRICS.length ? [] : TREND_METRICS.filter((m) => next.includes(m));
}
