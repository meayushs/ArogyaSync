export type Zone = "normal" | "borderline" | "danger";
export type GlucoseType = "fasting" | "post";
export type Sex = "female" | "male";

export interface Profile {
  name: string;
  age?: number;
  /** Set only for female or male, the two that change a reference range. */
  sex?: Sex;
  email: string;
  /** Profile picture as a data URL, when one was uploaded. */
  avatar?: string;
}

export type StandardSource = "WHO" | "LAB_OR_CLINICAL_FALLBACK";

export interface ReferenceBound {
  min?: number;
  max?: number;
}

export interface GenderReferenceRange {
  male: ReferenceBound;
  female: ReferenceBound;
}

export const METRIC_KEYS = [
  "spo2",
  "bmi",
  "fasting_glucose",
  "pp_glucose",
  "hba1c",
  "eag",
  "total_cholesterol",
  "ldl",
  "hdl",
  "triglycerides",
  "vldl",
  "non_hdl",
  "chol_hdl_ratio",
  "ldl_hdl_ratio",
  "sgpt",
  "sgot",
  "alp",
  "ggt",
  "bilirubin_total",
  "bilirubin_direct",
  "bilirubin_indirect",
  "total_protein",
  "albumin",
  "globulin",
  "ag_ratio",
  "creatinine",
  "urea",
  "bun",
  "uric_acid",
  "bun_creatinine_ratio",
  "egfr",
  "sodium",
  "potassium",
  "chloride",
  "hemoglobin",
  "rbc",
  "wbc",
  "platelets",
  "pcv",
  "neutrophils_pct",
  "lymphocytes_pct",
  "eosinophils_pct",
  "monocytes_pct",
  "basophils_pct",
  "neutrophils_abs",
  "lymphocytes_abs",
  "eosinophils_abs",
  "monocytes_abs",
  "basophils_abs",
  "mcv",
  "mch",
  "mchc",
  "rdw_cv",
  "mpv",
  "pct",
  "pdw",
  "plcc",
  "plcr",
  "tsh",
  "ft3",
  "ft4",
  "total_t3",
  "total_t4",
  "vitamin_d",
  "vitamin_b12",
  "calcium",
  "iron",
  "tibc",
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

export type MetricGroup = "vitals" | "glycemic" | "lipid" | "liver" | "kidney" | "cbc" | "thyroid" | "iron";

export interface VitalsEntry {
  id: string;
  kind: "vitals";
  at: string;
  systolic?: number;
  diastolic?: number;
  glucose?: number;
  glucoseType?: GlucoseType;
  heartRate?: number;
  spo2?: number;
  bmi?: number;
  /** Steps counted that day, from a watch. */
  steps?: number;
  /** Minutes asleep in the night that ended that day, from a watch. */
  sleepMinutes?: number;
  /** Set when the values came from a watch rather than being typed in. */
  via?: "watch";
  note?: string;
}

export interface LabMetric {
  key: MetricKey;
  value: number;
}

export interface DocEntry {
  id: string;
  kind: "lab" | "prescription";
  at: string;
  title: string;
  source: string;
  metrics: LabMetric[];
  systolic?: number;
  diastolic?: number;
  heartRate?: number;
  /** How the values arrived: typed in, or read from an uploaded PDF or photo. */
  via?: "manual" | "pdf_ocr";
  /** Name of the uploaded file, when there was one. */
  fileName?: string;
  /** Private Supabase Storage path (`{profileId}/{reportId}.{ext}`) for signed-URL viewing. */
  reportStoragePath?: string;
  reportPageCount?: number;
  /** Normalized [0, 1] bounding-box map keyed by metric key or vital field key. */
  ocrBoxes?: Record<string, import("./ocr-boxes").OcrBoundingBox>;
}

export type Entry = VitalsEntry | DocEntry;
