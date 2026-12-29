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

/**
 * The four Google Health data types that are read, each in the way that matches the Google Health app:
 * steps as Google's own daily totals, sleep as reconciled nights, heart rate and SpO2 as samples.
 * `time` is the field a read is limited by, on the wearer's own calendar.
 */
export const WATCH_TYPES = [
  { key: "heartRate", path: "heart-rate", read: "list", time: "heart_rate.sample_time.civil_time", pageSize: 10000, maxPages: 12 },
  { key: "spo2", path: "oxygen-saturation", read: "list", time: "oxygen_saturation.sample_time.civil_time", pageSize: 10000, maxPages: 3 },
  { key: "steps", path: "steps", read: "dailyRollUp", time: "", pageSize: 90, maxPages: 3 },
  { key: "sleep", path: "sleep", read: "reconcile", time: "sleep.interval.civil_end_time", pageSize: 25, maxPages: 3 },
] as const;
export type WatchType = (typeof WATCH_TYPES)[number]["key"];

const DAY_MS = 86_400_000;
const utcDay = (t: number) => new Date(t).toISOString().slice(0, 10);

/** A calendar day moved by whole days. */
export function shiftDay(date: string, by: number): string {
  return utcDay(Date.parse(`${date}T00:00:00Z`) + by * DAY_MS);
}

/** Today's date on this device's own clock, YYYY-MM-DD. */
export function localDay(now: Date): string {
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
}

/** Where and when the wearer is: their own calendar day and how far their clock is from UTC. */
export interface WearerClock {
  today: string;
  /** Minutes east of UTC. */
  offsetMinutes: number;
}

/**
 * The wearer's clock as sent by their device. A date that cannot be today anywhere on Earth,
 * or a missing one, falls back to the UTC day.
 */
export function wearerClock(given: { today?: unknown; offsetMinutes?: unknown } | undefined, now: Date): WearerClock {
  const utc = utcDay(now.getTime());
  const dateOk = typeof given?.today === "string" && [shiftDay(utc, -1), utc, shiftDay(utc, 1)].includes(given.today);
  const offset = given?.offsetMinutes;
  const offsetOk = typeof offset === "number" && Number.isInteger(offset) && Math.abs(offset) <= 14 * 60;
  return { today: dateOk ? (given?.today as string) : utc, offsetMinutes: dateOk && offsetOk ? offset : 0 };
}

/** The seven calendar days that are synced: the wearer's today and the six days before it. */
export interface WatchWindow {
  /** Oldest first. */
  days: string[];
  /** The first day, inclusive. */
  start: string;
  /** Tomorrow: the end of the window, exclusive. */
  end: string;
}

export function watchWindow(today: string): WatchWindow {
  const days = Array.from({ length: WATCH_DAYS }, (_, i) => shiftDay(today, i - (WATCH_DAYS - 1)));
  return { days, start: shiftDay(today, -(WATCH_DAYS - 1)), end: shiftDay(today, 1) };
}

const civilMidnight = (date: string) => {
  const [year = 0, month = 0, day = 0] = date.split("-").map(Number);
  return { date: { year, month, day }, time: { hours: 0, minutes: 0, seconds: 0 } };
};

/** The request for Google's daily totals: one total per calendar day, from the first day's midnight to tomorrow's. */
export function rollUpBody(window: WatchWindow, pageSize: number, pageToken?: string) {
  return {
    range: { start: civilMidnight(window.start), end: civilMidnight(window.end) },
    windowSizeDays: 1,
    pageSize,
    ...(pageToken ? { pageToken } : {}),
  };
}

/** Limits a read to the window, by the wearer's own calendar rather than UTC. */
export function civilFilter(field: string, window: WatchWindow) {
  return `${field} >= "${window.start}" AND ${field} < "${window.end}"`;
}

/** When a day that has only a daily total is dated: the end of that day on the wearer's clock, or now for today. */
export function dayStamp(date: string, clock: WearerClock, now: Date): number {
  return Math.min(now.getTime(), Date.parse(`${date}T23:59:59Z`) - clock.offsetMinutes * 60_000);
}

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
  /** True while `last` is only a stand-in from a daily total; the first timed value replaces it. */
  soft?: boolean;
}
export type WatchFold = Map<string, DayAcc>;

function dayOf(fold: WatchFold, date: string, t: number) {
  let acc = fold.get(date);
  if (!acc) fold.set(date, (acc = { last: t }));
  if (acc.soft) {
    acc.last = t;
    delete acc.soft;
  } else if (t > acc.last) acc.last = t;
  return acc;
}

/**
 * Adds one page of Google Health data points to the running totals. Only the per-day result is kept:
 * the latest heart rate and SpO2 of each day and the minutes asleep.
 * A point that cannot be read or sits outside a plausible range is skipped.
 * Steps are never added up from raw intervals, which overlap between devices; they come from addStepTotals.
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
    if (type !== "sleep") continue;
    const body = obj(p?.["sleep"]);
    const span = obj(body?.["interval"]);
    const start = stamp(span?.["startTime"]);
    const end = stamp(span?.["endTime"]);
    if (start === undefined || end === undefined || end < start) continue;
    // A night's sleep belongs to the day it ended on.
    const date = civilDay(span?.["civilEndTime"], span?.["endTime"], span?.["endUtcOffset"]);
    const minutes = num(obj(body?.["summary"])?.["minutesAsleep"]) ?? (end - start) / 60_000;
    if (!date || minutes <= 0) continue;
    const acc = dayOf(fold, date, end);
    acc.sleep = (acc.sleep ?? 0) + minutes;
    used += 1;
  }
  return used;
}

/**
 * Sets each day's step total from Google's daily totals, the same figures the Google Health app shows.
 * A total replaces whatever the day held, so reading the same day twice never adds to it.
 * A day with no total, or a total of 0, is left without steps.
 */
export function addStepTotals(fold: WatchFold, points: unknown, at: (date: string) => number): number {
  if (!Array.isArray(points)) return 0;
  let used = 0;
  for (const raw of points) {
    const p = obj(raw);
    const date = civilDay(p?.["civilStartTime"] ?? p?.["start"], undefined, undefined);
    const total = num(obj(p?.["steps"])?.["countSum"]);
    if (!date || total === undefined || total <= 0) continue;
    let acc = fold.get(date);
    if (!acc) fold.set(date, (acc = { last: at(date), soft: true }));
    acc.steps = Math.trunc(total);
    used += 1;
  }
  return used;
}

/** The days that hold at least one value, newest first; with `only`, just those calendar days. */
export function watchDays(fold: WatchFold, only?: readonly string[]): WatchDay[] {
  return [...fold.entries()]
    .filter(([date]) => !only || only.includes(date))
    .sort(([a], [b]) => (a < b ? 1 : -1))
    .slice(0, WATCH_DAYS + 1)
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

/**
 * How one watch day is written to its stored record: every value that was read replaces the stored one,
 * a value that was read and is absent is removed, and a value whose read failed (`kept`) is left as it was.
 */
export function watchDayWrite(day: WatchDay, kept: readonly WatchType[] = []) {
  const set: Record<string, number> = {};
  const unset: Record<string, ""> = {};
  for (const type of Object.keys(WATCH_FIELDS) as WatchType[]) {
    const field = WATCH_FIELDS[type];
    const value = day[field];
    if (value !== undefined) set[`panels.coreVitals.${field}`] = value;
    else if (!kept.includes(type)) unset[`panels.coreVitals.${field}`] = "";
  }
  return { set, unset };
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
    panels: { coreVitals, glycemic: {}, lipid: {}, liver: {}, kidney: {}, cbc: {}, thyroidVitamins: {}, ironProfile: {} },
    rawFileName: null,
    title: null,
    origin: null,
    note,
  };
}

/** The watch values a stored day can hold. */
export const WATCH_FIELDS: Record<WatchType, "heartRate" | "spo2" | "steps" | "sleepMinutes"> = { heartRate: "heartRate", spo2: "spo2", steps: "steps", sleep: "sleepMinutes" };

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
