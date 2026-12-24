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

export const METRIC_KEYS = [
  "spo2",
  "bmi",
  "fasting_glucose",
  "pp_glucose",
  "hba1c",
  "total_cholesterol",
  "ldl",
  "hdl",
  "triglycerides",
  "vldl",
  "chol_hdl_ratio",
  "sgpt",
  "sgot",
  "alp",
  "ggt",
  "bilirubin_total",
  "bilirubin_direct",
  "total_protein",
  "albumin",
  "creatinine",
  "urea",
  "bun",
  "uric_acid",
  "egfr",
  "sodium",
  "potassium",
  "hemoglobin",
  "rbc",
  "wbc",
  "platelets",
  "pcv",
  "tsh",
  "ft3",
  "ft4",
  "vitamin_d",
  "vitamin_b12",
  "calcium",
  "iron",
] as const;

export type MetricKey = (typeof METRIC_KEYS)[number];

export type MetricGroup = "vitals" | "glycemic" | "lipid" | "liver" | "kidney" | "cbc" | "thyroid";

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
}

export type Entry = VitalsEntry | DocEntry;
