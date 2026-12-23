export type Zone = "normal" | "borderline" | "danger";
export type GlucoseType = "fasting" | "post";

export interface VitalsEntry {
  id: string;
  kind: "vitals";
  at: string;
  systolic?: number;
  diastolic?: number;
  glucose?: number;
  glucoseType?: GlucoseType;
  heartRate?: number;
  note?: string;
}

export type MetricKey =
  | "hba1c"
  | "fasting_glucose"
  | "pp_glucose"
  | "total_cholesterol"
  | "ldl"
  | "hdl"
  | "triglycerides"
  | "creatinine"
  | "urea"
  | "egfr";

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
}

export type Entry = VitalsEntry | DocEntry;
