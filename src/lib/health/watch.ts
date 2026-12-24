import type { Checkup } from "./rows";

/** The three read-only Google Health scopes the watch connection asks for. */
export const WATCH_SCOPES = [
  "https://www.googleapis.com/auth/googlehealth.health_metrics_and_measurements.readonly",
  "https://www.googleapis.com/auth/googlehealth.activity_and_fitness.readonly",
  "https://www.googleapis.com/auth/googlehealth.sleep.readonly",
] as const;

export const WATCH_DAYS = 7;
export const WATCH_NOTE = "Google Health";
export const SAMPLE_WATCH_NOTE = "Sample watch data";

/** The four Google Health data types that are read, with the field each one is filtered by. */
export const WATCH_TYPES = [
  { key: "heartRate", path: "heart-rate", time: "heart_rate.sample_time.physical_time", pageSize: 10000, maxPages: 12 },
  { key: "spo2", path: "oxygen-saturation", time: "oxygen_saturation.sample_time.physical_time", pageSize: 10000, maxPages: 3 },
  { key: "steps", path: "steps", time: "steps.interval.start_time", pageSize: 10000, maxPages: 6 },
  { key: "sleep", path: "sleep", time: "sleep.interval.end_time", pageSize: 25, maxPages: 3 },
] as const;
export type WatchType = (typeof WATCH_TYPES)[number]["key"];

/** One day of watch values. A value the watch did not record is absent, never 0. */
export interface WatchDay {
  /** The wearer's own calendar day, YYYY-MM-DD. */
  date: string;
  /** When the newest value of that day was taken. */
  at: string;
  heartRate?: number;
  spo2?: number;
  steps?: number;
  sleepMinutes?: number;
}

type Raw = Record<string, unknown>;
const obj = (v: unknown): Raw | undefined => (typeof v === "object" && v !== null ? (v as Raw) : undefined);
const num = (v: unknown) => {
  const n = typeof v === "string" || typeof v === "number" ? Number(v) : Number.NaN;
  return Number.isFinite(n) ? n : undefined;
};
const stamp = (v: unknown) => {
  const t = typeof v === "string" ? Date.parse(v) : Number.NaN;
  return Number.isNaN(t) ? undefined : t;
};
const two = (n: number) => String(n).padStart(2, "0");

/** The calendar day on the wearer's own clock: Google's civil date, or the time shifted by its UTC offset. */
function civilDay(civil: unknown, physical: unknown, offset: unknown): string | undefined {
  const d = obj(obj(civil)?.["date"]);
  const y = num(d?.["year"]);
  const m = num(d?.["month"]);
  const day = num(d?.["day"]);
  if (y && m && day) return `${y}-${two(m)}-${two(day)}`;
  const t = stamp(physical);
  if (t === undefined) return undefined;
  const secs = typeof offset === "string" ? Number.parseFloat(offset) : 0;
  return new Date(t + (Number.isFinite(secs) ? secs : 0) * 1000).toISOString().slice(0, 10);
}

interface DayAcc {
  hr?: { t: number; v: number };
  spo2?: { t: number; v: number };
  steps?: number;
  sleep?: number;
  last: number;
}
export type WatchFold = Map<string, DayAcc>;

function dayOf(fold: WatchFold, date: string, t: number) {
  let acc = fold.get(date);
  if (!acc) fold.set(date, (acc = { last: t }));
  if (t > acc.last) acc.last = t;
  return acc;
}

/**
 * Adds one page of Google Health data points to the running totals. Only the per-day result is kept:
 * the latest heart rate and SpO2 of each day, the day's step total and the minutes asleep.
 * A point that cannot be read or sits outside a plausible range is skipped.
 */
export function addWatchPoints(fold: WatchFold, type: WatchType, points: unknown): number {
  if (!Array.isArray(points)) return 0;
  let used = 0;
  for (const raw of points) {
    const p = obj(raw);
    if (type === "heartRate" || type === "spo2") {
      const body = obj(p?.[type === "heartRate" ? "heartRate" : "oxygenSaturation"]);
      const time = obj(body?.["sampleTime"]);
      const t = stamp(time?.["physicalTime"]);
      const date = civilDay(time?.["civilTime"], time?.["physicalTime"], time?.["utcOffset"]);
      const v = num(body?.[type === "heartRate" ? "beatsPerMinute" : "percentage"]);
      if (t === undefined || !date || v === undefined) continue;
      if (type === "heartRate" ? v < 30 || v > 220 : v < 50 || v > 100) continue;
      const acc = dayOf(fold, date, t);
      const slot = type === "heartRate" ? "hr" : "spo2";
      const held = acc[slot];
      if (!held || t > held.t) acc[slot] = { t, v: Math.round(v) };
      used += 1;
      continue;
    }
    const body = obj(p?.[type]);
    const span = obj(body?.["interval"]);
    const start = stamp(span?.["startTime"]);
    const end = stamp(span?.["endTime"]);
    if (start === undefined || end === undefined || end < start) continue;
    if (type === "steps") {
      const date = civilDay(span?.["civilStartTime"], span?.["startTime"], span?.["startUtcOffset"]);
      const count = num(body?.["count"]);
      if (!date || count === undefined || count < 0) continue;
      const acc = dayOf(fold, date, end);
      acc.steps = (acc.steps ?? 0) + count;
    } else {
      // A night's sleep belongs to the day it ended on.
      const date = civilDay(span?.["civilEndTime"], span?.["endTime"], span?.["endUtcOffset"]);
      const minutes = num(obj(body?.["summary"])?.["minutesAsleep"]) ?? (end - start) / 60_000;
      if (!date || minutes <= 0) continue;
      const acc = dayOf(fold, date, end);
      acc.sleep = (acc.sleep ?? 0) + minutes;
    }
    used += 1;
  }
  return used;
}

/** The days that hold at least one value, newest first. */
export function watchDays(fold: WatchFold, limit = WATCH_DAYS + 1): WatchDay[] {
  return [...fold.entries()]
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, limit)
    .flatMap(([date, acc]) => {
      const steps = acc.steps !== undefined && acc.steps <= 200_000 ? Math.round(acc.steps) : undefined;
      const sleep = acc.sleep !== undefined ? Math.min(1440, Math.round(acc.sleep)) : undefined;
      const day: WatchDay = {
        date,
        at: new Date(acc.last).toISOString(),
        ...(acc.hr ? { heartRate: acc.hr.v } : {}),
        ...(acc.spo2 ? { spo2: acc.spo2.v } : {}),
        ...(steps !== undefined ? { steps } : {}),
        ...(sleep !== undefined ? { sleepMinutes: sleep } : {}),
      };
      return day.heartRate === undefined && day.spo2 === undefined && steps === undefined && sleep === undefined ? [] : [day];
    });
}

const SAMPLE: [heartRate: number, spo2: number, steps: number, sleepMinutes: number][] = [
  [72, 98, 8432, 432],
  [69, 97, 6120, 398],
  [75, 98, 10254, 455],
  [71, 96, 7310, 371],
  [78, 99, 5480, 410],
  [70, 97, 9105, 446],
  [74, 98, 7764, 424],
];

/** Seven days of made-up watch values ending today, for trying the app without a watch. */
export function sampleWatchWeek(now: Date): WatchDay[] {
  return SAMPLE.map(([heartRate, spo2, steps, sleepMinutes], i) => {
    const at = new Date(now.getTime() - i * 86_400_000);
    return { date: at.toISOString().slice(0, 10), at: at.toISOString(), heartRate, spo2, steps, sleepMinutes };
  });
}

/** One watch day as a stored checkup. */
export function checkupFromWatchDay(id: string, day: WatchDay, note: string): Checkup {
  const coreVitals: Record<string, number> = {};
  if (day.heartRate !== undefined) coreVitals["heartRate"] = day.heartRate;
  if (day.spo2 !== undefined) coreVitals["spo2"] = day.spo2;
  if (day.steps !== undefined) coreVitals["steps"] = day.steps;
  if (day.sleepMinutes !== undefined) coreVitals["sleepMinutes"] = day.sleepMinutes;
  return {
    id,
    recordedAt: day.at,
    source: "watch",
    kind: "vitals",
    panels: { coreVitals, glycemic: {}, lipid: {}, liver: {}, kidney: {}, cbc: {}, thyroidVitamins: {} },
    rawFileName: null,
    title: null,
    origin: null,
    note,
  };
}

/** Minutes asleep as hours and minutes, for example "7 h 12 min". */
export function sleepText(minutes: number) {
  const m = Math.round(minutes);
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}

/** Minutes asleep as hours with one decimal, for charts and the panel table. */
export function sleepHours(minutes: number) {
  return Math.round(minutes / 6) / 10;
}

export type WatchPart = "ok" | "empty" | "failed";
export type WatchFailure = "not_configured" | "unavailable" | "not_connected" | "reconnect" | "google";
