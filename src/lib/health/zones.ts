import type { GlucoseType, MetricKey, Zone } from "./types";

/** Systolic bands used across the app: under 125 normal, 125–140 borderline, above 140 danger. */
export const BP_THRESHOLDS = { borderlineFrom: 125, dangerAbove: 140 } as const;

export function systolicZone(systolic: number): Zone {
  if (systolic < BP_THRESHOLDS.borderlineFrom) return "normal";
  if (systolic <= BP_THRESHOLDS.dangerAbove) return "borderline";
  return "danger";
}

export const GLUCOSE_THRESHOLDS: Record<GlucoseType, { borderlineFrom: number; dangerFrom: number }> = {
  fasting: { borderlineFrom: 100, dangerFrom: 126 },
  post: { borderlineFrom: 140, dangerFrom: 200 },
};

export function glucoseZone(value: number, type: GlucoseType): Zone {
  const t = GLUCOSE_THRESHOLDS[type];
  if (value < t.borderlineFrom) return "normal";
  if (value < t.dangerFrom) return "borderline";
  return "danger";
}

export interface MetricRef {
  key: MetricKey;
  label: string;
  short: string;
  unit: string;
  target: string;
  /** Plausible range; values outside it are treated as OCR noise. */
  min: number;
  max: number;
  step: number;
  zone: (value: number) => Zone;
}

const rising = (a: number, b: number) => (v: number): Zone =>
  v < a ? "normal" : v < b ? "borderline" : "danger";
const falling = (a: number, b: number) => (v: number): Zone =>
  v >= a ? "normal" : v >= b ? "borderline" : "danger";

export const METRICS: Record<MetricKey, MetricRef> = {
  hba1c: { key: "hba1c", label: "HbA1c", short: "HbA1c", unit: "%", target: "below 5.7", min: 3, max: 18, step: 0.1, zone: rising(5.7, 6.5) },
  fasting_glucose: { key: "fasting_glucose", label: "Fasting glucose", short: "FBS", unit: "mg/dL", target: "below 100", min: 30, max: 600, step: 1, zone: rising(100, 126) },
  pp_glucose: { key: "pp_glucose", label: "Post-meal glucose", short: "PPBS", unit: "mg/dL", target: "below 140", min: 40, max: 700, step: 1, zone: rising(140, 200) },
  total_cholesterol: { key: "total_cholesterol", label: "Total cholesterol", short: "TC", unit: "mg/dL", target: "below 200", min: 60, max: 500, step: 1, zone: rising(200, 240) },
  ldl: { key: "ldl", label: "LDL cholesterol", short: "LDL", unit: "mg/dL", target: "below 100", min: 20, max: 400, step: 1, zone: rising(100, 160) },
  hdl: { key: "hdl", label: "HDL cholesterol", short: "HDL", unit: "mg/dL", target: "50 or above", min: 10, max: 150, step: 1, zone: falling(50, 40) },
  triglycerides: { key: "triglycerides", label: "Triglycerides", short: "TG", unit: "mg/dL", target: "below 150", min: 30, max: 1500, step: 1, zone: rising(150, 200) },
  creatinine: { key: "creatinine", label: "Serum creatinine", short: "Creat.", unit: "mg/dL", target: "up to 1.2", min: 0.2, max: 15, step: 0.01, zone: (v) => (v <= 1.2 ? "normal" : v <= 1.5 ? "borderline" : "danger") },
  urea: { key: "urea", label: "Blood urea", short: "Urea", unit: "mg/dL", target: "up to 40", min: 5, max: 300, step: 1, zone: (v) => (v <= 40 ? "normal" : v <= 55 ? "borderline" : "danger") },
  egfr: { key: "egfr", label: "eGFR", short: "eGFR", unit: "mL/min", target: "90 or above", min: 3, max: 160, step: 1, zone: falling(90, 60) },
};

export const METRIC_ORDER: MetricKey[] = [
  "hba1c",
  "fasting_glucose",
  "pp_glucose",
  "total_cholesterol",
  "ldl",
  "hdl",
  "triglycerides",
  "creatinine",
  "urea",
  "egfr",
];

export const ZONE_LABEL: Record<Zone, string> = {
  normal: "Normal",
  borderline: "Borderline",
  danger: "Danger zone",
};

export const ZONE_COLOR: Record<Zone, string> = {
  normal: "var(--zone-normal)",
  borderline: "var(--zone-borderline)",
  danger: "var(--zone-danger)",
};

export const ZONE_TINT: Record<Zone, string> = {
  normal: "var(--zone-normal-tint)",
  borderline: "var(--zone-borderline-tint)",
  danger: "var(--zone-danger-tint)",
};

export function worstZone(zones: Zone[]): Zone {
  if (zones.includes("danger")) return "danger";
  if (zones.includes("borderline")) return "borderline";
  return "normal";
}
