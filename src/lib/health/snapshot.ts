import type { DocEntry, Entry, MetricKey, VitalsEntry, Zone } from "./types";
import { METRICS, glucoseZone, systolicZone, worstZone } from "./zones";

export function isVitals(e: Entry): e is VitalsEntry {
  return e.kind === "vitals";
}
export function isDoc(e: Entry): e is DocEntry {
  return e.kind !== "vitals";
}

export function sortDesc<T extends { at: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => b.at.localeCompare(a.at));
}

export interface Snapshot {
  bp?: { systolic: number; diastolic?: number; at: string; zone: Zone };
  fasting?: { value: number; at: string; zone: Zone };
  post?: { value: number; at: string; zone: Zone };
  heartRate?: { value: number; at: string };
  labs: Partial<Record<MetricKey, { value: number; at: string; zone: Zone }>>;
  /** Share of systolic readings in the last 7 days that were in the normal band. */
  normalShare7d: number;
  bpCount7d: number;
  avgSystolic7d?: number;
  avgFasting7d?: number;
  avgPost7d?: number;
  avgHeartRate7d?: number;
  overall: Zone;
}

function avg(values: number[]) {
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : undefined;
}

export function withinDays(entries: Entry[], days: number, now = Date.now()) {
  const from = now - days * 86_400_000;
  return entries.filter((e) => new Date(e.at).getTime() >= from);
}

export function buildSnapshot(entries: Entry[], now = Date.now()): Snapshot {
  const vitals = sortDesc(entries.filter(isVitals));
  const docs = sortDesc(entries.filter(isDoc));
  const snap: Snapshot = { labs: {}, normalShare7d: 0, bpCount7d: 0, overall: "normal" };

  const bp = vitals.find((v) => v.systolic !== undefined);
  if (bp?.systolic !== undefined) {
    snap.bp = {
      systolic: bp.systolic,
      at: bp.at,
      zone: systolicZone(bp.systolic),
      ...(bp.diastolic !== undefined ? { diastolic: bp.diastolic } : {}),
    };
  }
  const fasting = vitals.find((v) => v.glucose !== undefined && v.glucoseType === "fasting");
  if (fasting?.glucose !== undefined) {
    snap.fasting = { value: fasting.glucose, at: fasting.at, zone: glucoseZone(fasting.glucose, "fasting") };
  }
  const post = vitals.find((v) => v.glucose !== undefined && v.glucoseType === "post");
  if (post?.glucose !== undefined) {
    snap.post = { value: post.glucose, at: post.at, zone: glucoseZone(post.glucose, "post") };
  }
  const hr = vitals.find((v) => v.heartRate !== undefined);
  if (hr?.heartRate !== undefined) snap.heartRate = { value: hr.heartRate, at: hr.at };

  for (const doc of docs) {
    for (const m of doc.metrics) {
      if (!snap.labs[m.key]) {
        snap.labs[m.key] = { value: m.value, at: doc.at, zone: METRICS[m.key].zone(m.value) };
      }
    }
  }

  const week = withinDays(vitals, 7, now).filter(isVitals);
  const sys = week.flatMap((v) => (v.systolic !== undefined ? [v.systolic] : []));
  snap.bpCount7d = sys.length;
  snap.normalShare7d = sys.length ? sys.filter((s) => systolicZone(s) === "normal").length / sys.length : 0;
  const a1 = avg(sys);
  if (a1 !== undefined) snap.avgSystolic7d = a1;
  const a2 = avg(week.flatMap((v) => (v.glucose !== undefined && v.glucoseType === "fasting" ? [v.glucose] : [])));
  if (a2 !== undefined) snap.avgFasting7d = a2;
  const a3 = avg(week.flatMap((v) => (v.glucose !== undefined && v.glucoseType === "post" ? [v.glucose] : [])));
  if (a3 !== undefined) snap.avgPost7d = a3;
  const a4 = avg(week.flatMap((v) => (v.heartRate !== undefined ? [v.heartRate] : [])));
  if (a4 !== undefined) snap.avgHeartRate7d = a4;

  snap.overall = snap.bp ? snap.bp.zone : worstZone([snap.fasting?.zone ?? "normal", snap.post?.zone ?? "normal"]);
  return snap;
}

/** Compact, non-identifying context line sent with a question. */
export function snapshotSummary(s: Snapshot): string {
  const parts: string[] = [];
  if (s.bp) parts.push(`Latest BP ${s.bp.systolic}/${s.bp.diastolic ?? "?"} mmHg (${s.bp.zone})`);
  if (s.fasting) parts.push(`fasting glucose ${s.fasting.value} mg/dL (${s.fasting.zone})`);
  if (s.post) parts.push(`post-meal glucose ${s.post.value} mg/dL (${s.post.zone})`);
  if (s.heartRate) parts.push(`heart rate ${s.heartRate.value} bpm`);
  for (const [key, v] of Object.entries(s.labs)) {
    if (v) parts.push(`${METRICS[key as MetricKey].label} ${v.value} ${METRICS[key as MetricKey].unit} (${v.zone})`);
  }
  return parts.join("; ");
}
