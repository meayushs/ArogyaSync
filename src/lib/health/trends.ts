import { addMonths, format, startOfDay, startOfMonth } from "date-fns";
import type { Entry, GlucoseType, Sex, Zone } from "./types";
import { sleepHours } from "./watch";
import { METRICS, glucoseZone, heartRateZone, systolicZone } from "./zones";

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
    if (e.systolic !== undefined) add("bp", e.systolic, systolicZone(e.systolic), e.diastolic !== undefined ? { secondary: e.diastolic } : {});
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
