import { fmtDate } from "./format";
import type { OcrBoundingBox } from "./ocr-boxes";
import type { DocEntry, Entry, MetricGroup, MetricKey, Sex, StandardSource, VitalsEntry, Zone } from "./types";
import { sleepHours } from "./watch";
import { GROUPS, GROUP_METRICS, METRICS, SHARED_PANEL_METRICS, bpZone, glucoseZone, heartRateZone } from "./zones";

export function isVitals(e: Entry): e is VitalsEntry {
  return e.kind === "vitals";
}
export function isDoc(e: Entry): e is DocEntry {
  return e.kind !== "vitals";
}

export function sortDesc<T extends { at: string }>(list: T[]): T[] {
  return [...list].sort((a, b) => new Date(b.at).getTime() - new Date(a.at).getTime());
}

export interface Snapshot {
  bp?: { systolic: number; diastolic?: number; at: string; zone: Zone };
  fasting?: { value: number; at: string; zone: Zone };
  post?: { value: number; at: string; zone: Zone };
  heartRate?: { value: number; at: string; zone: Zone };
  /** Latest day's step count and minutes asleep, from a watch. */
  steps?: { value: number; at: string };
  sleep?: { minutes: number; at: string };
  /** Latest value of every metric, from lab reports and from logged SpO2 and BMI. */
  labs: Partial<Record<MetricKey, { value: number; at: string; zone: Zone }>>;
  /** Share of systolic readings in the last 7 days that were in the normal band. */
  normalShare7d: number;
  bpCount7d: number;
  avgSystolic7d?: number;
  avgFasting7d?: number;
  avgPost7d?: number;
  avgHeartRate7d?: number;
}

function avg(values: number[]) {
  return values.length ? Math.round(values.reduce((a, b) => a + b, 0) / values.length) : undefined;
}

export function withinDays(entries: Entry[], days: number, now = Date.now()) {
  const from = now - days * 86_400_000;
  return entries.filter((e) => new Date(e.at).getTime() >= from);
}

export function buildSnapshot(entries: Entry[], now = Date.now(), sex?: Sex): Snapshot {
  const allDesc = sortDesc(entries);
  const vitals = allDesc.filter(isVitals);
  const snap: Snapshot = { labs: {}, normalShare7d: 0, bpCount7d: 0 };

  // Blood pressure can come from a home reading, a watch, or a lab report/prescription.
  const bp = allDesc.find((v) => v.systolic !== undefined);
  if (bp?.systolic !== undefined) {
    snap.bp = {
      systolic: bp.systolic,
      at: bp.at,
      zone: bpZone(bp.systolic, bp.diastolic),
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
  // Heart rate can come from a home reading or from a lab report.
  const hr = allDesc.find((v) => v.heartRate !== undefined);
  if (hr?.heartRate !== undefined) snap.heartRate = { value: hr.heartRate, at: hr.at, zone: heartRateZone(hr.heartRate) };

  const stepped = vitals.find((v) => v.steps !== undefined);
  if (stepped?.steps !== undefined) snap.steps = { value: stepped.steps, at: stepped.at };
  const slept = vitals.find((v) => v.sleepMinutes !== undefined);
  if (slept?.sleepMinutes !== undefined) snap.sleep = { minutes: slept.sleepMinutes, at: slept.at };

  // Newest first across every record, so the latest value of each metric wins.
  for (const e of allDesc) {
    const found: { key: MetricKey; value: number }[] = isVitals(e)
      ? [
          ...(e.spo2 !== undefined ? [{ key: "spo2" as const, value: e.spo2 }] : []),
          ...(e.bmi !== undefined ? [{ key: "bmi" as const, value: e.bmi }] : []),
        ]
      : e.metrics;
    for (const m of found) {
      const ref = METRICS[m.key];
      if (ref && !snap.labs[m.key]) snap.labs[m.key] = { value: m.value, at: e.at, zone: ref.zone(m.value, sex) };
    }
  }

  const weekAll = withinDays(allDesc, 7, now);
  const weekVitals = weekAll.filter(isVitals);
  const bpWeek = weekAll.filter((v) => v.systolic !== undefined);
  const sys = bpWeek.map((v) => v.systolic!);
  snap.bpCount7d = bpWeek.length;
  snap.normalShare7d = bpWeek.length ? bpWeek.filter((v) => bpZone(v.systolic!, v.diastolic) === "normal").length / bpWeek.length : 0;
  const a1 = avg(sys);
  if (a1 !== undefined) snap.avgSystolic7d = a1;
  const a2 = avg(weekVitals.flatMap((v) => (v.glucose !== undefined && v.glucoseType === "fasting" ? [v.glucose] : [])));
  if (a2 !== undefined) snap.avgFasting7d = a2;
  const a3 = avg(weekVitals.flatMap((v) => (v.glucose !== undefined && v.glucoseType === "post" ? [v.glucose] : [])));
  if (a3 !== undefined) snap.avgPost7d = a3;
  const a4 = avg(weekVitals.flatMap((v) => (v.heartRate !== undefined ? [v.heartRate] : [])));
  if (a4 !== undefined) snap.avgHeartRate7d = a4;

  return snap;
}

export interface PanelRow {
  id: string;
  label: string;
  short: string;
  unit: string;
  range: string;
  standardSource?: StandardSource;
  value?: string;
  zone?: Zone;
  at?: string;
}

/** Every metric of a panel with its latest value, in display order. Rows without a value stay in the list. */
export function panelRows(s: Snapshot, group: MetricGroup, sex?: Sex): PanelRow[] {
  const rows: PanelRow[] = [];
  if (group === "vitals") {
    rows.push({
      id: "bp",
      label: "Blood pressure",
      short: "BP",
      unit: "mmHg",
      range: "< 120/80",
      ...(s.bp ? { value: `${s.bp.systolic}/${s.bp.diastolic ?? "–"}`, zone: s.bp.zone, at: s.bp.at } : {}),
    });
    rows.push({
      id: "heart_rate",
      label: "Heart rate",
      short: "HR",
      unit: "bpm",
      range: "60–100",
      ...(s.heartRate ? { value: String(s.heartRate.value), zone: s.heartRate.zone, at: s.heartRate.at } : {}),
    });
  }
  const keys = [...GROUP_METRICS[group], ...(SHARED_PANEL_METRICS[group] ?? [])];
  for (const key of keys) {
    const ref = METRICS[key];
    let latest = s.labs[key];
    // Home glucose readings count toward the glycemic panel when they are newer than the last report.
    const home = key === "fasting_glucose" ? s.fasting : key === "pp_glucose" ? s.post : undefined;
    if (home && (!latest || new Date(home.at).getTime() > new Date(latest.at).getTime())) latest = home;
    rows.push({
      id: key,
      label: ref.label,
      short: ref.short,
      unit: ref.unit,
      range: ref.targetFor(sex),
      standardSource: ref.standardSource,
      ...(latest ? { value: String(latest.value), zone: latest.zone, at: latest.at } : {}),
    });
  }
  if (group === "vitals") {
    // Watch values with no reference band of their own: shown, but never counted as in or out of range.
    rows.push({
      id: "steps",
      label: "Daily steps",
      short: "Steps",
      unit: "steps",
      range: "–",
      ...(s.steps ? { value: String(s.steps.value), at: s.steps.at } : {}),
    });
    rows.push({
      id: "sleep",
      label: "Sleep",
      short: "Sleep",
      unit: "h",
      range: "7–9",
      ...(s.sleep ? { value: String(sleepHours(s.sleep.minutes)), at: s.sleep.at } : {}),
    });
  }
  return rows;
}

export interface PanelSummary {
  group: MetricGroup;
  label: string;
  rows: PanelRow[];
  measured: number;
  inRange: number;
  /** Worst band among measured values; absent when nothing in the panel has been recorded. */
  zone?: Zone;
  at?: string;
}

/** Escalates a panel to danger when 0% of its measured markers are in range or any marker is in danger. */
export function panelZone(measured: readonly PanelRow[]): Zone | undefined {
  if (measured.length === 0) return undefined;
  const inRange = measured.filter((r) => r.zone === "normal").length;
  if (inRange === 0 || measured.some((r) => r.zone === "danger")) return "danger";
  if (inRange < measured.length) return "borderline";
  return "normal";
}

export function panelSummaries(s: Snapshot, sex?: Sex): PanelSummary[] {
  return GROUPS.map((g) => {
    const rows = panelRows(s, g.key, sex);
    const measured = rows.filter((r) => r.zone !== undefined);
    const at = measured.map((r) => r.at ?? "").sort().at(-1);
    const zone = panelZone(measured);
    return {
      group: g.key,
      label: g.label,
      rows,
      measured: measured.length,
      inRange: measured.filter((r) => r.zone === "normal").length,
      ...(zone ? { zone } : {}),
      ...(at ? { at } : {}),
    };
  });
}

export interface HealthScoreSummary {
  /** Rounded 0–100 score, or null until a blood report has been entered. */
  score: number | null;
  /** Clinical band; null until a blood report is entered so the UI shows a calm neutral state instead of red danger. */
  zone: Zone | null;
  /** True when at least one blood/lab report with measured markers has been entered. */
  hasBloodReport: boolean;
  /** True when BMI is the sole recorded metric (e.g. immediately after sign-up onboarding). */
  bmiOnly: boolean;
  /** Short status label for the pill badge. */
  label: string;
  /** Brief helper text explaining what the score reflects. */
  context: string;
}

const clampScore = (n: number, min: number, max: number) => Math.max(min, Math.min(max, n));

/** Graded 0–100 score from BMI alone so a single borderline/high BMI never shows 0%. */
export function bmiBaselineScore(bmi: number): { score: number; zone: Zone } {
  const zone = METRICS.bmi.zone(bmi);
  if (zone === "normal") {
    const dist = Math.abs(bmi - 21.7);
    return { score: Math.round(clampScore(98 - dist * 3, 88, 98)), zone };
  }
  if (zone === "borderline") {
    const dist = bmi < 18.5 ? 18.5 - bmi : bmi - 24.9;
    return { score: Math.round(clampScore(78 - dist * 2.6, 65, 78)), zone };
  }
  const dist = bmi < 16 ? 16 - bmi : bmi - 30;
  return { score: Math.round(clampScore(55 - dist * 1.2, 40, 55)), zone };
}

/**
 * Computes a clinically sensible Overall Health Score (0–100) from measured panel rows.
 * - 0 readings -> `score: null` ("No data yet")
 * - No blood report yet (e.g. BMI only after onboarding, or home vitals only) -> `score: null` ("Add report")
 * - With a blood report -> weighted band scoring (Normal 100, Borderline 40, Danger 0);
 *   status caps to Borderline whenever any value is danger, any recorded panel has 0% in range, or <85% are in range.
 */
export function computeHealthScore(
  panels: readonly PanelSummary[],
  _snapshot: Snapshot,
  entries?: readonly Entry[],
): HealthScoreSummary {
  const measuredRows = panels.flatMap((p) => p.rows.filter((r) => r.zone !== undefined));
  const total = measuredRows.length;
  if (total === 0) {
    return {
      score: null,
      zone: null,
      hasBloodReport: false,
      bmiOnly: false,
      label: "No data yet",
      context: "Add a blood report to see your overall health score.",
    };
  }

  const bmiOnly = total === 1 && measuredRows[0]?.id === "bmi";
  const hasBloodReport = entries
    ? entries.some((e) => e.kind === "lab" && e.metrics.length > 0)
    : panels.some((p) => p.group !== "vitals" && p.measured > 0);

  if (!hasBloodReport) {
    return {
      score: null,
      zone: null,
      hasBloodReport: false,
      bmiOnly,
      label: "Add report",
      context: bmiOnly
        ? "BMI alone doesn't determine your overall health. Add a blood report to see your score."
        : "Add a blood report to see your overall health score.",
    };
  }

  const points = measuredRows.reduce(
    (sum, r) => sum + (r.zone === "normal" ? 100 : r.zone === "borderline" ? 40 : 0),
    0,
  );
  const inRange = measuredRows.filter((r) => r.zone === "normal").length;
  const dangerCount = measuredRows.filter((r) => r.zone === "danger").length;
  const zeroInRangePanels = panels.filter((p) => p.measured > 0 && p.inRange === 0).length;
  const score = Math.round(points / total);
  const zone: Zone =
    score < 60 || dangerCount >= 3
      ? "danger"
      : score < 85 || dangerCount > 0 || zeroInRangePanels > 0 || inRange / total < 0.85
        ? "borderline"
        : "normal";
  return {
    score,
    zone,
    hasBloodReport: true,
    bmiOnly: false,
    label: zone === "normal" ? "Normal" : zone === "borderline" ? "Borderline" : "High",
    context: `${inRange} of ${total} recorded values within normal range.`,
  };
}

export interface ScoreBreakdown {
  score: number | null;
  zone: Zone | null;
  label: string;
  inRange: number;
  borderline: number;
  danger: number;
  total: number;
  formula: string;
  capReason: string | null;
  panels: {
    group: MetricGroup;
    label: string;
    inRange: number;
    measured: number;
    avgPoints: number | null;
    zone?: Zone;
  }[];
}

const WEIGHT_OF = (z: Zone | undefined) => (z === "normal" ? 100 : z === "borderline" ? 40 : 0);

/** Transparent breakdown matching computeHealthScore() exactly (single canonical calculation). */
export function computeScoreBreakdown(
  panels: readonly PanelSummary[],
  snapshot: Snapshot,
  entries?: readonly Entry[],
): ScoreBreakdown {
  const base = computeHealthScore(panels, snapshot, entries);
  const measuredRows = panels.flatMap((p) => p.rows.filter((r) => r.zone !== undefined));
  const inRange = measuredRows.filter((r) => r.zone === "normal").length;
  const borderline = measuredRows.filter((r) => r.zone === "borderline").length;
  const danger = measuredRows.filter((r) => r.zone === "danger").length;
  const zeroPanels = panels.filter((p) => p.measured > 0 && p.inRange === 0);

  let capReason: string | null = null;
  if (base.score !== null) {
    if (danger >= 3 && base.zone === "danger") {
      capReason = `${danger} values are in the high/danger band.`;
    } else if (zeroPanels.length > 0 && base.zone === "borderline") {
      capReason = `${zeroPanels.map((p) => p.label).join(", ")} has 0 values in range.`;
    } else if (danger > 0 && base.zone === "borderline") {
      capReason = `Capped at Borderline because ${danger} ${danger === 1 ? "value is" : "values are"} high/danger.`;
    } else if (measuredRows.length > 0 && inRange / measuredRows.length < 0.85 && base.zone === "borderline") {
      capReason = `Less than 85% (${inRange}/${measuredRows.length}) of recorded values are in range.`;
    }
  }

  return {
    score: base.score,
    zone: base.zone,
    label: base.label,
    inRange,
    borderline,
    danger,
    total: measuredRows.length,
    formula: "Weighted average: Normal = 100 pts, Borderline = 40 pts, High/Danger = 0 pts",
    capReason,
    panels: panels.map((p) => {
      const m = p.rows.filter((r) => r.zone !== undefined);
      return {
        group: p.group,
        label: p.label,
        inRange: p.inRange,
        measured: p.measured,
        avgPoints: m.length ? Math.round(m.reduce((s, r) => s + WEIGHT_OF(r.zone), 0) / m.length) : null,
        ...(p.zone ? { zone: p.zone } : {}),
      };
    }),
  };
}

export interface AttentionItem {
  id: string;
  group: MetricGroup;
  label: string;
  value: string;
  unit: string;
  range: string;
  zone: Zone;
  at: string;
  deltaText: string;
  previousAt?: string;
  sourceEntryId?: string;
  sourceTitle?: string;
  reportStoragePath?: string;
  ocrBoxes?: Record<string, OcrBoundingBox>;
  hasProvenance: boolean;
}

function numericSeriesForField(entriesDesc: readonly Entry[], fieldId: string): { value: number; at: string; entry: Entry }[] {
  const out: { value: number; at: string; entry: Entry }[] = [];
  for (const e of entriesDesc) {
    if (fieldId === "bp" && e.systolic !== undefined) {
      out.push({ value: e.systolic, at: e.at, entry: e });
    } else if (fieldId === "heart_rate" && e.heartRate !== undefined) {
      out.push({ value: e.heartRate, at: e.at, entry: e });
    } else if (isVitals(e)) {
      if (fieldId === "spo2" && e.spo2 !== undefined) out.push({ value: e.spo2, at: e.at, entry: e });
      else if (fieldId === "bmi" && e.bmi !== undefined) out.push({ value: e.bmi, at: e.at, entry: e });
      else if (fieldId === "fasting_glucose" && e.glucose !== undefined && e.glucoseType === "fasting") out.push({ value: e.glucose, at: e.at, entry: e });
      else if (fieldId === "pp_glucose" && e.glucose !== undefined && e.glucoseType === "post") out.push({ value: e.glucose, at: e.at, entry: e });
    } else {
      const m = e.metrics.find((x) => x.key === fieldId);
      if (m) out.push({ value: m.value, at: e.at, entry: e });
    }
  }
  return out;
}

const fmtDelta = (diff: number) => {
  const rounded = Math.round(diff * 100) / 100;
  return rounded > 0 ? `+${rounded}` : String(rounded);
};

/**
 * Attention-first Overview list: real out-of-range values with honest delta vs. prior recorded value
 * ("First recorded reading" when n < 2 — never fabricated).
 */
export function buildAttentionItems(
  entries: readonly Entry[],
  panels: readonly PanelSummary[],
): AttentionItem[] {
  const desc = sortDesc([...entries]);
  const items: AttentionItem[] = [];

  for (const panel of panels) {
    for (const row of panel.rows) {
      if (!row.zone || row.zone === "normal" || row.value === undefined) continue;
      const history = numericSeriesForField(desc, row.id);
      const latest = history[0];
      const prior = history[1];
      let deltaText = "First recorded reading";
      if (latest && prior) {
        const diff = latest.value - prior.value;
        const unitLabel = row.id === "bp" ? " mmHg systolic" : row.unit ? ` ${row.unit}` : "";
        deltaText =
          Math.abs(diff) < 0.001
            ? `Unchanged since ${fmtDate(prior.at)}`
            : `${fmtDelta(diff)}${unitLabel} since ${fmtDate(prior.at)}`;
      }
      const doc = latest && isDoc(latest.entry) ? latest.entry : undefined;
      const hasProvenance = Boolean(doc && (doc.reportStoragePath || (doc.ocrBoxes && doc.ocrBoxes[row.id === "bp" ? "systolic" : row.id])));
      items.push({
        id: row.id,
        group: panel.group,
        label: row.label,
        value: row.value,
        unit: row.unit,
        range: row.range,
        zone: row.zone,
        at: row.at ?? latest?.at ?? "",
        deltaText,
        ...(prior ? { previousAt: prior.at } : {}),
        ...(doc ? { sourceEntryId: doc.id, sourceTitle: doc.title } : {}),
        ...(doc?.reportStoragePath ? { reportStoragePath: doc.reportStoragePath } : {}),
        ...(doc?.ocrBoxes ? { ocrBoxes: doc.ocrBoxes } : {}),
        hasProvenance,
      });
    }
  }

  return items.sort((a, b) => {
    if (a.zone !== b.zone) return a.zone === "danger" ? -1 : 1;
    return new Date(b.at).getTime() - new Date(a.at).getTime();
  });
}

/** Latest values by panel, sent to KayaSaiyam AI with every question. */
export function snapshotSummary(s: Snapshot, sex?: Sex): string {
  return panelSummaries(s, sex)
    .filter((p) => p.rows.some((r) => r.value !== undefined))
    .map(
      (p) =>
        `${p.label}: ${p.rows
          .filter((r) => r.value !== undefined)
          .map((r) => `${r.label} ${r.value} ${r.unit}${r.zone ? ` (${r.zone === "danger" ? "danger zone" : r.zone}, reference ${r.range})` : ""}`)
          .join("; ")}`,
    )
    .join("\n");
}
