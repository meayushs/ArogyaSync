import { z } from "zod";
import { METRIC_KEYS, type Entry } from "./types";

const n = z.number().finite();
const vitalsData = z.object({
  systolic: n.optional(),
  diastolic: n.optional(),
  glucose: n.optional(),
  glucoseType: z.enum(["fasting", "post"]).optional(),
  heartRate: n.optional(),
  spo2: n.optional(),
  bmi: n.optional(),
  note: z.string().max(200).optional(),
});
const docData = z.object({
  title: z.string().max(120).catch("Report"),
  source: z.string().max(120).catch(""),
  metrics: z.array(z.object({ key: z.enum(METRIC_KEYS), value: n })).catch([]),
  systolic: n.optional(),
  diastolic: n.optional(),
});

export interface EntryRow {
  id: string;
  kind: string;
  recorded_at: string;
  data: unknown;
}

/** Drops keys whose value is undefined so the result fits exact optional types. */
function compact<T extends object>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as { [K in keyof T]: Exclude<T[K], undefined> };
}

/** Turns a stored row into an entry, or null when the row does not hold a readable record. */
export function entryFromRow(row: EntryRow): Entry | null {
  const base = { id: row.id, at: new Date(row.recorded_at).toISOString() };
  if (row.kind === "vitals") {
    const d = vitalsData.safeParse(row.data);
    return d.success ? ({ ...base, kind: "vitals", ...compact(d.data) } as Entry) : null;
  }
  if (row.kind === "lab" || row.kind === "prescription") {
    const d = docData.safeParse(row.data);
    return d.success ? ({ ...base, kind: row.kind, ...compact(d.data) } as Entry) : null;
  }
  return null;
}

export function rowFromEntry(entry: Entry) {
  const { id, kind, at, ...data } = entry;
  return { id, kind, recorded_at: at, data };
}
