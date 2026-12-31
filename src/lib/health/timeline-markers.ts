import { z } from "zod";
import type { Medication } from "./medications";

/**
 * Pure medicine & habit timeline markers and exact Before/After average calculations.
 * Markers strictly reflect timing alongside readings — never proof of causality.
 */

export const MARKER_DISCLAIMER =
  "Timeline marker — shows timing alongside readings, not proof of cause.";

export const TIMELINE_EVENT_KINDS = [
  "medication_start",
  "medication_stop",
  "dose_change",
  "habit",
] as const;
export type TimelineEventKind = (typeof TIMELINE_EVENT_KINDS)[number];

export interface TimelineEvent {
  id: string;
  kind: TimelineEventKind;
  label: string;
  detail: string;
  eventDate: string; // YYYY-MM-DD
  medicationId?: string | null;
}

export const createTimelineEventSchema = z
  .object({
    kind: z.enum(TIMELINE_EVENT_KINDS),
    label: z.string().trim().min(1).max(80),
    detail: z.string().trim().max(160).default(""),
    eventDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
    medicationId: z.string().uuid().nullable().optional(),
    profileId: z.string().uuid().optional(),
  })
  .strict();

export type CreateTimelineEventInput = z.infer<typeof createTimelineEventSchema>;

export interface TimelineMarkerCluster {
  id: string;
  t: number;
  dateLabel: string;
  events: TimelineEvent[];
}

export interface WindowAverage {
  mean: number;
  count: number;
  startTs: number;
  endTs: number;
}

export interface BeforeAfterComparison {
  before: WindowAverage | null;
  after: WindowAverage | null;
  delta: number | null;
}

export function eventTimestamp(eventDate: string): number {
  const parsed = Date.parse(`${eventDate}T12:00:00Z`);
  return Number.isFinite(parsed) ? parsed : 0;
}

/** Derives automatic medication start markers from saved Smart Pill Reminders schedules. */
export function deriveMedicationEvents(medications: readonly Medication[]): TimelineEvent[] {
  const out: TimelineEvent[] = [];
  for (const m of medications) {
    if (m.startDate && /^\d{4}-\d{2}-\d{2}$/.test(m.startDate)) {
      out.push({
        id: `med-start:${m.id}`,
        kind: "medication_start",
        label: `Started ${m.name} ${m.dosage}`.trim(),
        detail: `${m.times.length}x daily · ${m.mealTiming}`,
        eventDate: m.startDate,
        medicationId: m.id,
      });
    }
  }
  return out;
}

/** Merges stored timeline events with derived medication starts without duplicating the same med/date. */
export function mergeTimelineEvents(
  stored: readonly TimelineEvent[],
  derived: readonly TimelineEvent[],
): TimelineEvent[] {
  const seen = new Set(stored.map((e) => `${e.kind}:${e.medicationId ?? e.label.toLowerCase()}:${e.eventDate}`));
  const merged = [...stored];
  for (const d of derived) {
    const k = `${d.kind}:${d.medicationId ?? d.label.toLowerCase()}:${d.eventDate}`;
    if (seen.has(k)) continue;
    seen.add(k);
    merged.push(d);
  }
  return merged.sort((a, b) => a.eventDate.localeCompare(b.eventDate));
}

/** Groups nearby markers inside the active time window so vertical dashed lines & labels never collide. */
export function clusterTimelineMarkers(
  events: readonly TimelineEvent[],
  windowStart: number,
  windowEnd: number,
): TimelineMarkerCluster[] {
  const span = Math.max(86_400_000, windowEnd - windowStart);
  const thresholdMs = span * 0.035;
  const visible = events
    .map((event) => ({ event, t: eventTimestamp(event.eventDate) }))
    .filter((x) => x.t >= windowStart && x.t <= windowEnd)
    .sort((a, b) => a.t - b.t);

  const clusters: TimelineMarkerCluster[] = [];
  for (const item of visible) {
    const prev = clusters.at(-1);
    if (prev && item.t - prev.t <= thresholdMs) {
      prev.events.push(item.event);
    } else {
      clusters.push({
        id: `mk-${item.event.eventDate}-${clusters.length}`,
        t: item.t,
        dateLabel: item.event.eventDate,
        events: [item.event],
      });
    }
  }
  return clusters;
}

/**
 * Exact Before vs. After averages around a timeline event timestamp.
 * Returns null side + null delta whenever a side has 0 readings (never NaN or misleading 0).
 */
export function computeBeforeAfterStats(
  readings: readonly { t: number; value: number }[],
  eventTs: number,
): BeforeAfterComparison {
  const valid = readings.filter((r) => Number.isFinite(r.t) && Number.isFinite(r.value));
  const beforeList = valid.filter((r) => r.t < eventTs).sort((a, b) => a.t - b.t);
  const afterList = valid.filter((r) => r.t >= eventTs).sort((a, b) => a.t - b.t);

  const statsOf = (list: readonly { t: number; value: number }[]): WindowAverage | null => {
    if (list.length === 0) return null;
    const mean = Math.round((list.reduce((s, r) => s + r.value, 0) / list.length) * 10) / 10;
    return {
      mean,
      count: list.length,
      startTs: list[0]!.t,
      endTs: list[list.length - 1]!.t,
    };
  };

  const before = statsOf(beforeList);
  const after = statsOf(afterList);
  const delta =
    before && after ? Math.round((after.mean - before.mean) * 10) / 10 : null;
  return { before, after, delta };
}
