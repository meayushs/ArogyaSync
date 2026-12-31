import { z } from "zod";
import { ocrBoxesSchema } from "./ocr-boxes";
import type { DocEntry, Entry, MetricGroup, VitalsEntry } from "./types";
import { METRICS, METRIC_ORDER } from "./zones";

/**
 * One saved record as it is stored in the MongoDB `checkups` collection.
 * A value that was not measured is simply absent from its panel: never 0 or a placeholder.
 */
export const PANEL_NAMES = [
  "coreVitals",
  "glycemic",
  "lipid",
  "liver",
  "kidney",
  "cbc",
  "thyroidVitamins",
  "ironProfile",
] as const;
export type PanelName = (typeof PANEL_NAMES)[number];

const FIELD = /^[A-Za-z][A-Za-z0-9_]{0,39}$/;
const values = z.record(z.string().regex(FIELD), z.number().finite()).default({});
const label = (max: number) => z.string().max(max).nullable().default(null);

export const checkupSchema = z.object({
  id: z.string().uuid(),
  recordedAt: z.string().refine((s) => !Number.isNaN(new Date(s).getTime())),
  source: z.enum(["manual", "pdf_ocr", "watch"]),
  panels: z
    .object({
      coreVitals: values,
      glycemic: values,
      lipid: values,
      liver: values,
      kidney: values,
      cbc: values,
      thyroidVitamins: values,
      ironProfile: values,
    })
    .default({
      coreVitals: {},
      glycemic: {},
      lipid: {},
      liver: {},
      kidney: {},
      cbc: {},
      thyroidVitamins: {},
      ironProfile: {},
    }),
  rawFileName: label(160),
  kind: z.enum(["vitals", "lab", "prescription"]),
  title: label(120),
  origin: label(120),
  note: label(200),
  reportStoragePath: z.string().max(240).nullable().optional(),
  reportPageCount: z.number().int().min(1).max(100).nullable().optional(),
  ocrBoxes: ocrBoxesSchema.nullable().optional(),
});
export type Checkup = z.infer<typeof checkupSchema>;

const PANEL_OF: Record<MetricGroup, PanelName> = {
  vitals: "coreVitals",
  glycemic: "glycemic",
  lipid: "lipid",
  liver: "liver",
  kidney: "kidney",
  cbc: "cbc",
  thyroid: "thyroidVitamins",
  iron: "ironProfile",
};

/** Drops keys whose value is undefined so the result fits exact optional types. */
function compact<T extends object>(value: T) {
  return Object.fromEntries(Object.entries(value).filter(([, v]) => v !== undefined)) as {
    [K in keyof T]: Exclude<T[K], undefined>;
  };
}

export function checkupFromEntry(entry: Entry): Checkup {
  const panels: Checkup["panels"] = {
    coreVitals: {},
    glycemic: {},
    lipid: {},
    liver: {},
    kidney: {},
    cbc: {},
    thyroidVitamins: {},
    ironProfile: {},
  };
  const put = (panel: PanelName, key: string, value: number | undefined) => {
    if (value !== undefined && Number.isFinite(value)) panels[panel][key] = value;
  };
  put("coreVitals", "systolic", entry.systolic);
  put("coreVitals", "diastolic", entry.diastolic);
  put("coreVitals", "heartRate", entry.heartRate);
  const base = { id: entry.id, recordedAt: entry.at, panels };
  if (entry.kind === "vitals") {
    put("coreVitals", "spo2", entry.spo2);
    put("coreVitals", "bmi", entry.bmi);
    put("coreVitals", "steps", entry.steps);
    put("coreVitals", "sleepMinutes", entry.sleepMinutes);
    put("glycemic", entry.glucoseType === "post" ? "pp_glucose" : "fasting_glucose", entry.glucose);
    return {
      ...base,
      source: entry.via === "watch" ? "watch" : "manual",
      kind: "vitals",
      rawFileName: null,
      title: null,
      origin: null,
      note: entry.note ?? null,
    };
  }
  for (const m of entry.metrics) put(PANEL_OF[METRICS[m.key].group], m.key, m.value);
  return {
    ...base,
    source: entry.via ?? "pdf_ocr",
    kind: entry.kind,
    rawFileName: entry.fileName ?? null,
    title: entry.title,
    origin: entry.source || null,
    note: null,
    ...(entry.reportStoragePath ? { reportStoragePath: entry.reportStoragePath } : {}),
    ...(entry.reportPageCount ? { reportPageCount: entry.reportPageCount } : {}),
    ...(entry.ocrBoxes && Object.keys(entry.ocrBoxes).length ? { ocrBoxes: entry.ocrBoxes } : {}),
  };
}

/** Turns a stored checkup into an entry, or null when it does not hold a readable record. */
export function entryFromCheckup(raw: unknown): Entry | null {
  const parsed = checkupSchema.safeParse(raw);
  if (!parsed.success) return null;
  const c = parsed.data;
  const core = c.panels.coreVitals;
  const shared = {
    id: c.id,
    at: new Date(c.recordedAt).toISOString(),
    systolic: core["systolic"],
    diastolic: core["diastolic"],
    heartRate: core["heartRate"],
  };
  if (c.kind === "vitals") {
    const fasting = c.panels.glycemic["fasting_glucose"];
    const post = c.panels.glycemic["pp_glucose"];
    const entry: VitalsEntry = compact({
      ...shared,
      kind: "vitals" as const,
      glucose: fasting ?? post,
      glucoseType:
        fasting !== undefined
          ? ("fasting" as const)
          : post !== undefined
            ? ("post" as const)
            : undefined,
      spo2: core["spo2"],
      bmi: core["bmi"],
      steps: core["steps"],
      sleepMinutes: core["sleepMinutes"],
      via: c.source === "watch" ? ("watch" as const) : undefined,
      note: c.note ?? undefined,
    });
    return entry;
  }
  const entry: DocEntry = compact({
    ...shared,
    kind: c.kind,
    title: c.title ?? "Report",
    source: c.origin ?? "",
    metrics: METRIC_ORDER.flatMap((key) => {
      const value = c.panels[PANEL_OF[METRICS[key].group]][key];
      return value === undefined ? [] : [{ key, value }];
    }),
    via: c.source === "watch" ? "manual" : c.source,
    fileName: c.rawFileName ?? undefined,
    reportStoragePath: c.reportStoragePath ?? undefined,
    reportPageCount: c.reportPageCount ?? undefined,
    ocrBoxes: c.ocrBoxes && Object.keys(c.ocrBoxes).length ? c.ocrBoxes : undefined,
  });
  return entry;
}
