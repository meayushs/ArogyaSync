import { PANEL_NAMES, checkupFromEntry, entryFromCheckup, type PanelName } from "./rows";
import type { Entry, MetricKey } from "./types";
import { METRICS } from "./zones";

/** Vital fields that represent discrete whole-number clinical readings (never fractional). */
export const INTEGER_VITAL_KEYS: ReadonlySet<string> = new Set([
  "systolic",
  "diastolic",
  "heartRate",
  "spo2",
]);

/** One saved value of a record that can be corrected. */
export interface EditableValue {
  panel: PanelName;
  key: string;
  label: string;
  unit: string;
  min: number;
  max: number;
  value: number;
}

export interface ValueEdit {
  panel: PanelName;
  key: string;
  value: number;
}

const CORE: Record<string, Omit<EditableValue, "panel" | "key" | "value">> = {
  systolic: { label: "BP systolic", unit: "mmHg", min: 60, max: 260 },
  diastolic: { label: "BP diastolic", unit: "mmHg", min: 30, max: 160 },
  heartRate: { label: "Heart rate", unit: "bpm", min: 30, max: 220 },
  steps: { label: "Daily steps", unit: "steps", min: 0, max: 200000 },
  sleepMinutes: { label: "Sleep", unit: "min", min: 1, max: 1440 },
};

function meta(key: string) {
  const core = CORE[key];
  if (core) return core;
  const ref = METRICS[key as MetricKey] as (typeof METRICS)[MetricKey] | undefined;
  return ref ? { label: ref.label, unit: ref.unit, min: ref.min, max: ref.max } : null;
}

/** Every value this record holds, in panel order. Values that were never measured are not listed. */
export function editableValues(entry: Entry): EditableValue[] {
  const { panels } = checkupFromEntry(entry);
  return PANEL_NAMES.flatMap((panel) =>
    Object.entries(panels[panel]).flatMap(([key, value]) => {
      const m = meta(key);
      return m ? [{ panel, key, value, ...m }] : [];
    }),
  );
}

/** The first problem with a set of corrections, or null when they can be saved. */
export function checkEdits(entry: Entry, edits: ValueEdit[]): string | null {
  const current = editableValues(entry);
  for (const e of edits) {
    const target = current.find((v) => v.panel === e.panel && v.key === e.key);
    if (!target) return "That value is not part of this record.";
    if (!Number.isFinite(e.value) || e.value < target.min || e.value > target.max) {
      return `${target.label} should be between ${target.min} and ${target.max}${target.unit ? ` ${target.unit}` : ""}.`;
    }
  }
  const after = (key: string) =>
    edits.find((e) => e.panel === "coreVitals" && e.key === key)?.value ??
    current.find((v) => v.panel === "coreVitals" && v.key === key)?.value;
  const systolic = after("systolic");
  const diastolic = after("diastolic");
  if (systolic !== undefined && diastolic !== undefined && diastolic >= systolic)
    return "Diastolic should be lower than systolic.";
  return null;
}

/** The record with the corrections applied; every other value stays as it was. */
export function withEdits(entry: Entry, edits: ValueEdit[]): Entry {
  const checkup = checkupFromEntry(entry);
  for (const e of edits) checkup.panels[e.panel][e.key] = e.value;
  return entryFromCheckup(checkup) ?? entry;
}

/** Sanitizes live SpO2 text input so values above 100 cannot be entered on mobile or desktop. */
export function sanitizeSpo2Input(raw: string, previous = ""): string {
  const stripped = raw.replace(/[^\d.]/g, "");
  const dot = stripped.indexOf(".");
  const normalized = dot === -1 ? stripped : `${stripped.slice(0, dot + 1)}${stripped.slice(dot + 1).replace(/\./g, "")}`;
  if (normalized === "") return "";
  const sliced = normalized.slice(0, 5);
  if (sliced === ".") return ".";
  const numeric = Number(sliced);
  if (!Number.isFinite(numeric)) return previous;
  if (numeric > 100) {
    // On a single keystroke that would push past 100, ignore it instead of jumping unexpectedly.
    if (raw.length <= previous.length + 1) return previous;
    return "100";
  }
  // 100 is already the maximum, so disallow a trailing decimal point that suggests values above 100.
  if (numeric === 100 && sliced.includes(".")) return "100";
  return sliced;
}
