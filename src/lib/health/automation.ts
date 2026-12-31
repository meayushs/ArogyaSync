import { z } from "zod";
import { dateShift, quietAt, scheduledOn, type DoseLog, type Medication } from "./medications";
import type { Entry, MetricKey, Sex } from "./types";
import { METRICS } from "./zones";

/**
 * Pure domain logic for ArogyaSync's 6 automated set-and-forget features.
 * Shared across Cloudflare Worker Cron Triggers, server functions, React UI, and Vitest.
 */

export const DEFAULT_TIMEZONE = "Asia/Kolkata";

export const ALERT_CHANNELS = ["in_app", "telegram", "whatsapp", "email", "webhook"] as const;
export type AlertChannel = (typeof ALERT_CHANNELS)[number];

export const MEAL_FALLBACK_TIME: Record<"breakfast" | "lunch" | "dinner", string> = {
  breakfast: "10:00",
  lunch: "15:00",
  dinner: "21:30",
};

// ---------------- 1. Timezone helpers & Auto-Escalation Dose Ladder ----------------

const TIMEZONE_ALIAS_MAP: Record<string, string> = {
  "asia/calcutta": "Asia/Kolkata",
  "asia/saigon": "Asia/Ho_Chi_Minh",
  "asia/katmandu": "Asia/Kathmandu",
  "asia/rangoon": "Asia/Yangon",
  "asia/dacca": "Asia/Dhaka",
  "asia/thimbu": "Asia/Thimphu",
  "asia/ulan_bator": "Asia/Ulaanbaatar",
  "asia/macao": "Asia/Macau",
  "asia/chongqing": "Asia/Shanghai",
  "asia/harbin": "Asia/Shanghai",
  "asia/kashgar": "Asia/Shanghai",
  "europe/kiev": "Europe/Kyiv",
  "europe/uzhgorod": "Europe/Kyiv",
  "europe/zaporozhye": "Europe/Kyiv",
  "us/eastern": "America/New_York",
  "us/central": "America/Chicago",
  "us/mountain": "America/Denver",
  "us/pacific": "America/Los_Angeles",
  "us/alaska": "America/Anchorage",
  "us/hawaii": "Pacific/Honolulu",
  "etc/utc": "UTC",
  "etc/gmt": "UTC",
  gmt: "UTC",
  utc: "UTC",
};

/** Normalizes legacy IANA timezone aliases to their canonical identifier (e.g. Asia/Calcutta -> Asia/Kolkata). */
export function canonicalTimezone(tz: string | null | undefined): string {
  if (!tz || typeof tz !== "string") return DEFAULT_TIMEZONE;
  const trimmed = tz.trim();
  if (!trimmed) return DEFAULT_TIMEZONE;
  const aliased = TIMEZONE_ALIAS_MAP[trimmed.toLowerCase()];
  if (aliased) return aliased;
  try {
    const resolved = new Intl.DateTimeFormat("en-US", { timeZone: trimmed }).resolvedOptions().timeZone;
    return TIMEZONE_ALIAS_MAP[resolved.toLowerCase()] ?? resolved;
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export function isSameTimezone(a: string | null | undefined, b: string | null | undefined): boolean {
  return canonicalTimezone(a) === canonicalTimezone(b);
}

export function safeTimezone(tz: string | null | undefined): string {
  return canonicalTimezone(tz);
}

export function detectBrowserTimezone(): string {
  try {
    return canonicalTimezone(Intl.DateTimeFormat().resolvedOptions().timeZone);
  } catch {
    return DEFAULT_TIMEZONE;
  }
}

export interface LocalWallClock {
  date: string; // YYYY-MM-DD
  time: string; // HH:mm
  minutes: number; // 0..1439
}

/** Converts any UTC instant to the user's local wall-clock date/time in an IANA timezone. */
export function wallClockInZone(instant: Date, timeZone: string): LocalWallClock {
  const tz = safeTimezone(timeZone);
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: tz,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  }).formatToParts(instant);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "00";
  const rawHour = Number(get("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get("minute"));
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    time: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
    minutes: hour * 60 + minute,
  };
}

/** Signed timezone offset delta (toTz - fromTz) in minutes at a given instant (DST-safe). */
export function timezoneOffsetDeltaMinutes(fromTz: string, toTz: string, at: Date = new Date()): number {
  const a = wallClockInZone(at, fromTz);
  const b = wallClockInZone(at, toTz);
  const dayDiff = Math.round(
    (Date.parse(`${b.date}T12:00:00Z`) - Date.parse(`${a.date}T12:00:00Z`)) / 86_400_000,
  );
  return dayDiff * 1440 + (b.minutes - a.minutes);
}

/** Shifts HH:mm times by deltaMinutes wrapping cleanly modulo 24h (rounded to nearest 5 min). */
export function shiftTimesByOffset(times: readonly string[], deltaMinutes: number): string[] {
  const rounded = Math.round(deltaMinutes / 5) * 5;
  const out: string[] = [];
  for (const t of times) {
    const [h, m] = t.split(":").map(Number);
    if (!Number.isFinite(h) || !Number.isFinite(m)) continue;
    const total = (((h ?? 0) * 60 + (m ?? 0) + rounded) % 1440 + 1440) % 1440;
    const nh = Math.floor(total / 60);
    const nm = total % 60;
    const fmt = `${String(nh).padStart(2, "0")}:${String(nm).padStart(2, "0")}`;
    if (!out.includes(fmt)) out.push(fmt);
  }
  return out.length ? out : [...times];
}

export type EscalationTier = 0 | 15 | 45;

export function escalationDeliveryId(
  userId: string,
  medicationId: string,
  scheduledDate: string,
  scheduledTime: string,
  tier: EscalationTier,
): string {
  return `${userId}:${medicationId}:${scheduledDate}:${scheduledTime}:t${tier}`;
}

export interface EscalationCandidate {
  medicationId: string;
  medicationName: string;
  dosage: string;
  scheduledDate: string;
  scheduledTime: string;
  minutesLate: number;
  tier: EscalationTier;
}

/**
 * Evaluates due unlogged doses against the T+0 / T+15m / T+45m escalation ladder.
 * Correctly handles midnight wrap-around (e.g., 23:45 dose checked at 00:30 local time),
 * snoozes, quiet hours, paused/PRN meds, and doses already marked taken/skipped.
 */
export function evaluateEscalations(params: {
  medications: readonly Medication[];
  logs: readonly DoseLog[];
  now: Date;
  timeZone: string;
  quietStart: string;
  quietEnd: string;
}): EscalationCandidate[] {
  const local = wallClockInZone(params.now, params.timeZone);
  if (quietAt(local.time, params.quietStart, params.quietEnd)) return [];

  const yesterday = dateShift(local.date, -1);
  const candidates: EscalationCandidate[] = [];

  for (const med of params.medications) {
    if (med.paused || med.isPrn) continue;
    for (const day of [yesterday, local.date]) {
      if (!scheduledOn(med, day)) continue;
      for (const scheduledTime of med.times) {
        const [sh, sm] = scheduledTime.split(":").map(Number);
        if (!Number.isFinite(sh) || !Number.isFinite(sm)) continue;
        const schedMin = (sh ?? 0) * 60 + (sm ?? 0);
        const minutesLate =
          day === local.date ? local.minutes - schedMin : local.minutes + (1440 - schedMin);
        if (minutesLate < 0 || minutesLate > 180) continue;

        const log = params.logs.find(
          (l) => l.medicationId === med.id && l.date === day && l.time === scheduledTime,
        );
        if (log?.status === "taken" || log?.status === "skipped") continue;
        if (log?.snoozedUntil && new Date(log.snoozedUntil).getTime() > params.now.getTime()) {
          continue;
        }

        const tier: EscalationTier = minutesLate >= 45 ? 45 : minutesLate >= 15 ? 15 : 0;
        candidates.push({
          medicationId: med.id,
          medicationName: med.name,
          dosage: med.dosage,
          scheduledDate: day,
          scheduledTime,
          minutesLate,
          tier,
        });
      }
    }
  }
  return candidates;
}

// ---------------- 2. Stock Tracking & Refill Projections ----------------

export interface StockProjection {
  tracking: boolean;
  stockCount: number | null;
  dailyUnits: number;
  daysLeft: number | null;
  runOutDate: string | null;
  lowStock: boolean;
  outOfStock: boolean;
  expiryStatus: "none" | "ok" | "soon" | "expired" | "invalid";
  daysToExpiry: number | null;
}

export function projectStockStatus(
  med: Pick<Medication, "stockCount" | "unitsPerDose" | "lowStockDays" | "times" | "paused" | "isPrn" | "expiryDate">,
  today: string,
): StockProjection {
  // Validate expiry date independently of stock count.
  let expiryStatus: StockProjection["expiryStatus"] = "none";
  let daysToExpiry: number | null = null;
  if (med.expiryDate) {
    const valid = /^\d{4}-\d{2}-\d{2}$/.test(med.expiryDate);
    const expMs = valid ? Date.parse(`${med.expiryDate}T12:00:00Z`) : Number.NaN;
    const todayMs = Date.parse(`${today}T12:00:00Z`);
    if (!valid || Number.isNaN(expMs) || Number.isNaN(todayMs)) {
      expiryStatus = "invalid";
    } else {
      daysToExpiry = Math.round((expMs - todayMs) / 86_400_000);
      expiryStatus = daysToExpiry < 0 ? "expired" : daysToExpiry <= 14 ? "soon" : "ok";
    }
  }

  if (med.stockCount === null || med.stockCount === undefined || !Number.isFinite(med.stockCount)) {
    return {
      tracking: false,
      stockCount: null,
      dailyUnits: 0,
      daysLeft: null,
      runOutDate: null,
      lowStock: false,
      outOfStock: false,
      expiryStatus,
      daysToExpiry,
    };
  }

  const safeStock = Math.max(0, med.stockCount);
  const units = Math.max(0.25, med.unitsPerDose ?? 1);
  const outOfStock = safeStock <= 0;

  // Never divide by zero for paused, PRN (as-needed), or timeless schedules.
  if (med.paused || med.isPrn || med.times.length === 0) {
    return {
      tracking: true,
      stockCount: safeStock,
      dailyUnits: 0,
      daysLeft: null,
      runOutDate: null,
      lowStock: outOfStock,
      outOfStock,
      expiryStatus,
      daysToExpiry,
    };
  }

  const dailyUnits = med.times.length * units;
  const daysLeft = Math.floor(safeStock / dailyUnits);
  const threshold = med.lowStockDays ?? 5;
  return {
    tracking: true,
    stockCount: safeStock,
    dailyUnits,
    daysLeft,
    runOutDate: dateShift(today, daysLeft),
    lowStock: daysLeft <= threshold,
    outOfStock,
    expiryStatus,
    daysToExpiry,
  };
}

/** Formats a clean plain-text pharmacy refill list for one-click copy/share. */
export function buildRefillListText(
  medications: readonly Medication[],
  today: string,
): string {
  const flagged = medications
    .map((m) => ({ m, s: projectStockStatus(m, today) }))
    .filter(({ s }) => s.lowStock || s.expiryStatus === "expired" || s.expiryStatus === "soon");
  if (flagged.length === 0) return "";
  const lines = [`ArogyaSync Refill List (${today})`];
  for (const { m, s } of flagged) {
    const reasons: string[] = [];
    if (s.outOfStock) reasons.push("out of stock");
    else if (s.lowStock && s.daysLeft !== null) reasons.push(`${s.stockCount} left (~${s.daysLeft}d)`);
    if (s.expiryStatus === "expired") reasons.push(`expired ${m.expiryDate}`);
    else if (s.expiryStatus === "soon") reasons.push(`expires ${m.expiryDate}`);
    lines.push(`- ${m.name} (${m.dosage}): ${reasons.join(", ")}`);
  }
  lines.push("Verify quantities and prescription with your pharmacist.");
  return lines.join("\n");
}

// ---------------- 3. Meal-Anchored Fire Time ----------------

export function mealAnchorFireAt(recordedAtIso: string, offsetMinutes = 20): string {
  const baseMs = Date.parse(recordedAtIso);
  const safeBase = Number.isFinite(baseMs) ? baseMs : Date.now();
  const safeOffset = Math.min(120, Math.max(0, Math.round(offsetMinutes)));
  return new Date(safeBase + safeOffset * 60_000).toISOString();
}

// ---------------- 4. Adaptive Timing ("Snooze Drift" Learning) ----------------

export interface DriftSuggestion {
  key: string; // `${medicationId}:${scheduledTime}`
  medicationId: string;
  medicationName: string;
  scheduledTime: string;
  suggestedTime: string;
  medianOffsetMinutes: number;
  sampleCount: number;
}

/** Signed circular difference (actualMin - schedMin) inside [-720, +720] for midnight wrap-around safety. */
export function circularMinuteDiff(scheduledMinutes: number, actualMinutes: number): number {
  let diff = actualMinutes - scheduledMinutes;
  while (diff > 720) diff -= 1440;
  while (diff < -720) diff += 1440;
  return diff;
}

export function medianOf(values: readonly number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1
    ? (sorted[mid] ?? 0)
    : Math.round(((sorted[mid - 1] ?? 0) + (sorted[mid] ?? 0)) / 2);
}

/**
 * Learns consistent late/early logging habits via median offset over a rolling 7-day window.
 * Strictly skips meal-anchored, PRN, paused meds, < 5 samples, and recently dismissed slots.
 */
export function computeDriftSuggestions(params: {
  medications: readonly Medication[];
  logs: readonly DoseLog[];
  now: Date;
  timeZone: string;
  dismissals?: Record<string, string>;
  minSamples?: number;
  minShiftMinutes?: number;
}): DriftSuggestion[] {
  const minSamples = params.minSamples ?? 5;
  const minShift = params.minShiftMinutes ?? 20;
  const localToday = wallClockInZone(params.now, params.timeZone).date;
  const cutoffDate = dateShift(localToday, -6);
  const dismissals = params.dismissals ?? {};
  const suggestions: DriftSuggestion[] = [];

  for (const med of params.medications) {
    if (med.paused || med.isPrn || med.mealAnchor) continue;
    for (const scheduledTime of med.times) {
      const key = `${med.id}:${scheduledTime}`;
      const dismissedUntil = dismissals[key];
      if (dismissedUntil && Date.parse(dismissedUntil) > params.now.getTime()) continue;

      const [sh, sm] = scheduledTime.split(":").map(Number);
      if (!Number.isFinite(sh) || !Number.isFinite(sm)) continue;
      const schedMin = (sh ?? 0) * 60 + (sm ?? 0);

      const offsets: number[] = [];
      for (const log of params.logs) {
        if (
          log.medicationId !== med.id ||
          log.time !== scheduledTime ||
          log.status !== "taken" ||
          !log.takenAt ||
          log.date < cutoffDate ||
          log.date > localToday
        ) {
          continue;
        }
        const takenMs = Date.parse(log.takenAt);
        if (!Number.isFinite(takenMs)) continue;
        const actualMin = wallClockInZone(new Date(takenMs), params.timeZone).minutes;
        const diff = circularMinuteDiff(schedMin, actualMin);
        // Ignore implausible >3h outliers (e.g., forgot to tap Taken until evening).
        if (Math.abs(diff) <= 180) offsets.push(diff);
      }

      if (offsets.length < minSamples) continue;
      const medOffset = medianOf(offsets);
      if (Math.abs(medOffset) < minShift) continue;

      // Round shift cleanly to 5-minute step.
      const shiftedMin = (((schedMin + Math.round(medOffset / 5) * 5) % 1440) + 1440) % 1440;
      const suggestedTime = `${String(Math.floor(shiftedMin / 60)).padStart(2, "0")}:${String(shiftedMin % 60).padStart(2, "0")}`;
      if (suggestedTime === scheduledTime) continue;

      suggestions.push({
        key,
        medicationId: med.id,
        medicationName: med.name,
        scheduledTime,
        suggestedTime,
        medianOffsetMinutes: medOffset,
        sampleCount: offsets.length,
      });
    }
  }
  return suggestions;
}

// ---------------- 5. Weekly Health Digest ----------------

export interface WeeklyDigestStats {
  weekStart: string;
  weekEnd: string;
  dosesTaken: number;
  dosesScheduled: number;
  adherencePercent: number | null;
  mealsLogged: number;
  mealDays: number;
  avgDailyCalories: number | null;
  topMissWindow: "Morning" | "Afternoon" | "Evening" | "Night" | null;
}

/** Anonymized numeric-only payload sent to Groq (ZERO name, email, userId, phone, or notes). */
export function buildAnonymizedDigestPayload(stats: WeeklyDigestStats) {
  return {
    periodDays: 7,
    dosesTaken: stats.dosesTaken,
    dosesScheduled: stats.dosesScheduled,
    adherencePercent: stats.adherencePercent,
    mealsLogged: stats.mealsLogged,
    mealDays: stats.mealDays,
    avgDailyCalories: stats.avgDailyCalories,
    topMissWindow: stats.topMissWindow,
  };
}

export const digestBulletsSchema = z
  .object({
    bullets: z.array(z.string().trim().min(5).max(200)).length(3),
  })
  .strict();

/** Deterministic 3-bullet fallback when Groq fails, times out, or returns malformed JSON. */
export function deterministicDigestBullets(stats: WeeklyDigestStats): [string, string, string] {
  const b1 =
    stats.dosesScheduled > 0
      ? `Pill adherence: ${stats.dosesTaken} of ${stats.dosesScheduled} scheduled doses logged (${stats.adherencePercent ?? 0}%).`
      : "No scheduled pill doses were tracked this week.";
  const b2 =
    stats.mealDays > 0
      ? `Nutrition logging: ${stats.mealsLogged} meal(s) across ${stats.mealDays} day(s), averaging ${stats.avgDailyCalories ?? 0} kcal per logged day.`
      : "No meals were logged this week — even one entry a day helps surface trends.";
  const b3 = stats.topMissWindow
    ? `Common missed window: ${stats.topMissWindow}. Consider adjusting reminders or anchoring after-food doses to meals.`
    : "No recurring miss window detected this week. Keep following your care plan.";
  return [b1, b2, b3];
}

// ---------------- 6. Auto-Tracked Lab Trend Watcher ----------------

export const extractedBiomarkerSchema = z
  .object({
    metricKey: z.string().trim().min(1).max(60),
    label: z.string().trim().min(1).max(80),
    rawValue: z.number().finite(),
    rawUnit: z.string().trim().max(30).default(""),
    normalizedValue: z.number().finite(),
    normalizedUnit: z.string().trim().max(30).default(""),
    converted: z.boolean().default(false),
    unitWarning: z.string().trim().max(120).optional(),
    refRange: z.string().trim().max(60).optional(),
  })
  .strict();

export type ExtractedBiomarker = z.infer<typeof extractedBiomarkerSchema>;

/** Normalizes alternate lab units explicitly (e.g., mmol/L -> mg/dL) and flags unknowns. */
export function normalizeBiomarkerValue(
  metricKey: string,
  rawValue: number,
  rawUnit: string,
): { value: number; unit: string; converted: boolean; warning?: string } {
  const unit = rawUnit.trim().toLowerCase().replace(/\s+/g, "");
  const known = METRICS[metricKey as MetricKey];
  if (!known) return { value: rawValue, unit: rawUnit.trim(), converted: false };

  const target = known.unit;
  const targetNorm = target.toLowerCase().replace(/\s+/g, "");
  if (!unit || unit === targetNorm) {
    return { value: rawValue, unit: target, converted: false };
  }

  if ((metricKey === "fasting_glucose" || metricKey === "pp_glucose") && unit === "mmol/l") {
    return { value: Math.round(rawValue * 18.016), unit: "mg/dL", converted: true };
  }
  if (
    (metricKey === "total_cholesterol" || metricKey === "ldl" || metricKey === "hdl") &&
    unit === "mmol/l"
  ) {
    return { value: Math.round(rawValue * 38.67), unit: "mg/dL", converted: true };
  }
  if (metricKey === "triglycerides" && unit === "mmol/l") {
    return { value: Math.round(rawValue * 88.57), unit: "mg/dL", converted: true };
  }
  if (metricKey === "hemoglobin" && unit === "g/l") {
    return { value: Math.round((rawValue / 10) * 10) / 10, unit: "g/dL", converted: true };
  }

  return {
    value: rawValue,
    unit: rawUnit.trim(),
    converted: false,
    warning: `Printed unit "${rawUnit.trim()}" differs from standard "${target}" — verify before saving.`,
  };
}

export interface LabSnapshotRecord {
  id: string;
  reportDate: string;
  title: string;
  biomarkers: ExtractedBiomarker[];
}

/** Derives lab trend snapshots from saved lab checkups so existing reports appear in LabTrendWatcher automatically. */
export function deriveLabSnapshotsFromEntries(
  entries: readonly Entry[],
  sex?: Sex,
): LabSnapshotRecord[] {
  const out: LabSnapshotRecord[] = [];
  for (const e of entries) {
    if (e.kind !== "lab") continue;
    const biomarkers: ExtractedBiomarker[] = e.metrics.map((m) => {
      const ref = METRICS[m.key];
      return {
        metricKey: m.key,
        label: ref.label,
        rawValue: m.value,
        rawUnit: ref.unit,
        normalizedValue: m.value,
        normalizedUnit: ref.unit,
        converted: false,
        refRange: ref.targetFor(sex),
      };
    });
    if (e.systolic !== undefined) {
      biomarkers.push({
        metricKey: "bp_systolic",
        label: "BP Systolic",
        rawValue: e.systolic,
        rawUnit: "mmHg",
        normalizedValue: e.systolic,
        normalizedUnit: "mmHg",
        converted: false,
        refRange: "< 120/80",
      });
    }
    if (biomarkers.length === 0) continue;
    const reportDate = /^\d{4}-\d{2}-\d{2}/.test(e.at) ? e.at.slice(0, 10) : new Date(e.at).toISOString().slice(0, 10);
    out.push({
      id: `entry:${e.id}`,
      reportDate,
      title: e.title || "Lab report",
      biomarkers,
    });
  }
  return out;
}

/** Combines saved lab_report_snapshots rows with checkup-derived lab entries without duplicating the same report. */
export function mergeLabSnapshots(
  stored: readonly LabSnapshotRecord[],
  derived: readonly LabSnapshotRecord[],
): LabSnapshotRecord[] {
  const signature = (s: LabSnapshotRecord) =>
    `${s.reportDate}|${[...s.biomarkers].map((b) => `${b.metricKey}:${b.normalizedValue}`).sort().join(",")}`;
  const titleKey = (s: LabSnapshotRecord) => `${s.reportDate}|${s.title.trim().toLowerCase()}`;
  const seenSig = new Set(stored.map(signature));
  const seenTitle = new Set(stored.map(titleKey));
  const merged = [...stored];
  for (const d of derived) {
    if (seenSig.has(signature(d)) || seenTitle.has(titleKey(d))) continue;
    seenSig.add(signature(d));
    seenTitle.add(titleKey(d));
    merged.push(d);
  }
  return merged;
}

export interface BiomarkerDelta {
  metricKey: string;
  label: string;
  latestValue: number;
  latestUnit: string;
  latestDate: string;
  previousValue: number | null;
  delta: number | null;
  daysSinceLatest: number;
  retestDue: boolean;
  retestIntervalDays: number;
  zone: "normal" | "borderline" | "danger" | null;
  series: { date: string; value: number }[];
}

const RETEST_DAYS: Partial<Record<string, number>> = {
  hba1c: 90,
  fasting_glucose: 90,
  total_cholesterol: 180,
  ldl: 180,
  hdl: 180,
  triglycerides: 180,
  tsh: 180,
  vitamin_d: 180,
  vitamin_b12: 180,
};

/** Computes time-series points, deltas vs prior report, and overdue retest tracking prompts. */
export function computeLabDeltas(
  snapshots: readonly LabSnapshotRecord[],
  today: string,
  sex?: "female" | "male",
): BiomarkerDelta[] {
  const byMetric = new Map<string, { label: string; unit: string; points: { date: string; value: number }[] }>();
  const ordered = [...snapshots].sort((a, b) => a.reportDate.localeCompare(b.reportDate));

  for (const snap of ordered) {
    for (const b of snap.biomarkers) {
      const entry = byMetric.get(b.metricKey) ?? {
        label: b.label,
        unit: b.normalizedUnit || b.rawUnit,
        points: [],
      };
      entry.points.push({ date: snap.reportDate, value: b.normalizedValue });
      byMetric.set(b.metricKey, entry);
    }
  }

  const todayMs = Date.parse(`${today}T12:00:00Z`);
  const out: BiomarkerDelta[] = [];

  for (const [metricKey, { label, unit, points }] of byMetric.entries()) {
    const latest = points.at(-1);
    if (!latest) continue;
    const prev = points.length >= 2 ? points.at(-2) : null;
    const latestMs = Date.parse(`${latest.date}T12:00:00Z`);
    const daysSinceLatest = Number.isNaN(latestMs) || Number.isNaN(todayMs)
      ? 0
      : Math.max(0, Math.round((todayMs - latestMs) / 86_400_000));
    const retestIntervalDays = RETEST_DAYS[metricKey] ?? 365;
    const ref = METRICS[metricKey as MetricKey];
    const zone = ref ? ref.zone(latest.value, sex) : null;

    out.push({
      metricKey,
      label,
      latestValue: latest.value,
      latestUnit: unit,
      latestDate: latest.date,
      previousValue: prev ? prev.value : null,
      delta: prev ? Math.round((latest.value - prev.value) * 100) / 100 : null,
      daysSinceLatest,
      retestDue: daysSinceLatest >= retestIntervalDays,
      retestIntervalDays,
      zone,
      series: points,
    });
  }

  return out.sort((a, b) => Number(b.retestDue) - Number(a.retestDue) || a.label.localeCompare(b.label));
}
