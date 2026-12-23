import type { GlucoseType, MetricGroup, MetricKey, Sex, Zone } from "./types";

/** Systolic bands used across the app: under 125 normal, 125–140 borderline, above 140 danger. */
export const BP_THRESHOLDS = { borderlineFrom: 125, dangerAbove: 140 } as const;

export function systolicZone(systolic: number): Zone {
  if (systolic < BP_THRESHOLDS.borderlineFrom) return "normal";
  if (systolic <= BP_THRESHOLDS.dangerAbove) return "borderline";
  return "danger";
}

/** Resting heart rate: 60–100 bpm is the usual adult range. */
export function heartRateZone(bpm: number): Zone {
  if (bpm >= 60 && bpm <= 100) return "normal";
  if (bpm >= 50 && bpm <= 110) return "borderline";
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

interface Range {
  /** Lowest normal value (inclusive). */
  low?: number;
  /** Highest normal value: inclusive, or exclusive when `strict` is set ("below 200"). */
  high?: number;
  /** Below this the value is in the danger zone. Defaults to 80% of `low`. */
  dangerLow?: number;
  /** At or above this the value is in the danger zone. Defaults to 125% of `high`. */
  dangerHigh?: number;
}

interface MetricDef extends Range {
  group: MetricGroup;
  label: string;
  short: string;
  unit: string;
  strict?: boolean;
  /** The low bound itself is outside the range ("above 40"). */
  strictLow?: boolean;
  /** Overrides for women where the reference range differs. */
  female?: Range;
  /** Plausible range; values outside it are treated as OCR noise. */
  min: number;
  max: number;
  step: number;
}

const DEFS: Record<MetricKey, MetricDef> = {
  // Core vitals
  spo2: { group: "vitals", label: "SpO2", short: "SpO2", unit: "%", low: 95, dangerLow: 90, min: 50, max: 100, step: 1 },
  bmi: { group: "vitals", label: "BMI", short: "BMI", unit: "kg/m²", low: 18.5, high: 24.9, dangerLow: 16, dangerHigh: 30, min: 10, max: 70, step: 0.1 },
  // Glycemic panel
  fasting_glucose: { group: "glycemic", label: "Fasting blood sugar", short: "FBS", unit: "mg/dL", low: 70, high: 100, strict: true, dangerLow: 54, dangerHigh: 126, min: 30, max: 600, step: 1 },
  pp_glucose: { group: "glycemic", label: "Post-prandial sugar", short: "PPBS", unit: "mg/dL", high: 140, strict: true, dangerHigh: 200, min: 40, max: 700, step: 1 },
  hba1c: { group: "glycemic", label: "HbA1c", short: "HbA1c", unit: "%", high: 5.7, strict: true, dangerHigh: 6.5, min: 3, max: 18, step: 0.1 },
  // Lipid profile
  total_cholesterol: { group: "lipid", label: "Total cholesterol", short: "TC", unit: "mg/dL", high: 200, strict: true, dangerHigh: 240, min: 60, max: 500, step: 1 },
  ldl: { group: "lipid", label: "LDL cholesterol", short: "LDL", unit: "mg/dL", high: 100, strict: true, dangerHigh: 160, min: 20, max: 400, step: 1 },
  hdl: { group: "lipid", label: "HDL cholesterol", short: "HDL", unit: "mg/dL", low: 40, strictLow: true, dangerLow: 35, female: { low: 50, dangerLow: 40 }, min: 10, max: 150, step: 1 },
  triglycerides: { group: "lipid", label: "Triglycerides", short: "TG", unit: "mg/dL", high: 150, strict: true, dangerHigh: 200, min: 30, max: 1500, step: 1 },
  vldl: { group: "lipid", label: "VLDL cholesterol", short: "VLDL", unit: "mg/dL", low: 5, high: 40, dangerLow: 2, dangerHigh: 50, min: 1, max: 200, step: 1 },
  chol_hdl_ratio: { group: "lipid", label: "Total / HDL ratio", short: "TC/HDL", unit: "ratio", high: 5, strict: true, dangerHigh: 6, min: 1, max: 15, step: 0.1 },
  // Liver function
  sgpt: { group: "liver", label: "SGPT / ALT", short: "SGPT", unit: "U/L", low: 7, high: 40, dangerLow: 0, dangerHigh: 80, min: 1, max: 2000, step: 1 },
  sgot: { group: "liver", label: "SGOT / AST", short: "SGOT", unit: "U/L", low: 8, high: 40, dangerLow: 0, dangerHigh: 80, min: 1, max: 2000, step: 1 },
  alp: { group: "liver", label: "ALP", short: "ALP", unit: "U/L", low: 40, high: 130, dangerLow: 20, dangerHigh: 200, min: 5, max: 1500, step: 1 },
  ggt: { group: "liver", label: "GGT", short: "GGT", unit: "U/L", low: 8, high: 60, dangerLow: 0, dangerHigh: 120, min: 1, max: 1500, step: 1 },
  bilirubin_total: { group: "liver", label: "Total bilirubin", short: "T. Bil", unit: "mg/dL", low: 0.2, high: 1.2, dangerLow: 0, dangerHigh: 2, min: 0.05, max: 30, step: 0.1 },
  bilirubin_direct: { group: "liver", label: "Direct bilirubin", short: "D. Bil", unit: "mg/dL", high: 0.3, dangerHigh: 0.6, min: 0.01, max: 20, step: 0.1 },
  total_protein: { group: "liver", label: "Total protein", short: "T. Prot", unit: "g/dL", low: 6, high: 8.3, dangerLow: 5, dangerHigh: 9, min: 2, max: 12, step: 0.1 },
  albumin: { group: "liver", label: "Albumin", short: "Alb", unit: "g/dL", low: 3.5, high: 5, dangerLow: 3, dangerHigh: 5.6, min: 1, max: 7, step: 0.1 },
  // Kidney function
  creatinine: { group: "kidney", label: "Serum creatinine", short: "Creat.", unit: "mg/dL", low: 0.7, high: 1.3, dangerLow: 0.4, dangerHigh: 1.6, min: 0.2, max: 15, step: 0.01 },
  urea: { group: "kidney", label: "Blood urea", short: "Urea", unit: "mg/dL", low: 15, high: 40, dangerLow: 8, dangerHigh: 56, min: 5, max: 300, step: 1 },
  bun: { group: "kidney", label: "BUN", short: "BUN", unit: "mg/dL", low: 7, high: 20, dangerLow: 4, dangerHigh: 28, min: 2, max: 150, step: 1 },
  uric_acid: { group: "kidney", label: "Uric acid", short: "UA", unit: "mg/dL", low: 3.4, high: 7, dangerLow: 2, dangerHigh: 9, min: 1, max: 20, step: 0.1 },
  egfr: { group: "kidney", label: "eGFR", short: "eGFR", unit: "mL/min", low: 90, strictLow: true, dangerLow: 60, min: 3, max: 160, step: 1 },
  sodium: { group: "kidney", label: "Sodium", short: "Na", unit: "mEq/L", low: 136, high: 145, dangerLow: 130, dangerHigh: 150, min: 100, max: 180, step: 1 },
  potassium: { group: "kidney", label: "Potassium", short: "K", unit: "mEq/L", low: 3.5, high: 5, dangerLow: 3, dangerHigh: 5.6, min: 1.5, max: 9, step: 0.1 },
  // Complete blood count
  hemoglobin: { group: "cbc", label: "Hemoglobin", short: "Hb", unit: "g/dL", low: 13, high: 17, dangerLow: 10, dangerHigh: 18.5, female: { low: 12, high: 15, dangerLow: 10, dangerHigh: 16.5 }, min: 3, max: 25, step: 0.1 },
  rbc: { group: "cbc", label: "RBC count", short: "RBC", unit: "million/mcL", low: 4.5, high: 5.5, dangerLow: 3.5, dangerHigh: 6.5, female: { low: 3.8, high: 4.8, dangerLow: 3, dangerHigh: 5.8 }, min: 1, max: 9, step: 0.01 },
  wbc: { group: "cbc", label: "WBC count", short: "WBC", unit: "/mcL", low: 4000, high: 11000, dangerLow: 3000, dangerHigh: 15000, min: 500, max: 100000, step: 100 },
  platelets: { group: "cbc", label: "Platelets", short: "Plt", unit: "Lakh/mcL", low: 1.5, high: 4, dangerLow: 1, dangerHigh: 5, min: 0.1, max: 15, step: 0.01 },
  pcv: { group: "cbc", label: "PCV / Hematocrit", short: "PCV", unit: "%", low: 40, high: 50, dangerLow: 30, dangerHigh: 55, female: { low: 36, high: 46, dangerLow: 28, dangerHigh: 52 }, min: 10, max: 75, step: 0.1 },
  // Thyroid and vitamins
  tsh: { group: "thyroid", label: "TSH", short: "TSH", unit: "mIU/L", low: 0.4, high: 4, dangerLow: 0.1, dangerHigh: 10, min: 0.005, max: 150, step: 0.01 },
  ft3: { group: "thyroid", label: "Free T3", short: "FT3", unit: "pg/mL", low: 2, high: 4.4, dangerLow: 1.5, dangerHigh: 6, min: 0.3, max: 30, step: 0.01 },
  ft4: { group: "thyroid", label: "Free T4", short: "FT4", unit: "ng/dL", low: 0.8, high: 1.8, dangerLow: 0.6, dangerHigh: 2.5, min: 0.1, max: 10, step: 0.01 },
  vitamin_d: { group: "thyroid", label: "Vitamin D 25-OH", short: "Vit D", unit: "ng/mL", low: 30, high: 100, dangerLow: 20, dangerHigh: 150, min: 3, max: 300, step: 0.1 },
  vitamin_b12: { group: "thyroid", label: "Vitamin B12", short: "B12", unit: "pg/mL", low: 200, high: 900, dangerLow: 150, dangerHigh: 1500, min: 30, max: 6000, step: 1 },
  calcium: { group: "thyroid", label: "Calcium", short: "Ca", unit: "mg/dL", low: 8.5, high: 10.5, dangerLow: 7.5, dangerHigh: 11.5, min: 4, max: 16, step: 0.1 },
  iron: { group: "thyroid", label: "Serum iron", short: "Iron", unit: "mcg/dL", low: 60, high: 170, dangerLow: 40, dangerHigh: 200, min: 5, max: 500, step: 1 },
};

const shown = (n: number) => String(n);

function rangeOf(def: MetricDef, sex?: Sex): Range {
  return sex === "female" && def.female ? { ...def, ...def.female } : def;
}

function describe(def: MetricDef, r: Range): string {
  if (r.low !== undefined && r.high !== undefined) return `${shown(r.low)}–${shown(r.high)}`;
  if (r.high !== undefined) return def.strict ? `below ${shown(r.high)}` : `up to ${shown(r.high)}`;
  if (r.low !== undefined) return def.strictLow ? `above ${shown(r.low)}` : `${shown(r.low)} or above`;
  return "–";
}

export interface MetricRef {
  key: MetricKey;
  group: MetricGroup;
  label: string;
  short: string;
  unit: string;
  /** Reference range in words, for the common case. */
  target: string;
  targetFor: (sex?: Sex) => string;
  min: number;
  max: number;
  step: number;
  zone: (value: number, sex?: Sex) => Zone;
}

function build(key: MetricKey, def: MetricDef): MetricRef {
  const targetFor = (sex?: Sex) => {
    if (def.female && !sex) return `${describe(def, def)} men, ${describe(def, rangeOf(def, "female"))} women`;
    return describe(def, rangeOf(def, sex));
  };
  return {
    key,
    group: def.group,
    label: def.label,
    short: def.short,
    unit: def.unit,
    target: targetFor(),
    targetFor,
    min: def.min,
    max: def.max,
    step: def.step,
    zone: (v, sex) => {
      const r = rangeOf(def, sex);
      if (r.high !== undefined) {
        const over = def.strict ? v >= r.high : v > r.high;
        if (over) return v >= (r.dangerHigh ?? r.high * 1.25) ? "danger" : "borderline";
      }
      if (r.low !== undefined && (def.strictLow ? v <= r.low : v < r.low)) return v < (r.dangerLow ?? r.low * 0.8) ? "danger" : "borderline";
      return "normal";
    },
  };
}

export const METRIC_ORDER = Object.keys(DEFS) as MetricKey[];

export const METRICS = Object.fromEntries(METRIC_ORDER.map((key) => [key, build(key, DEFS[key])])) as Record<MetricKey, MetricRef>;

export const GROUPS: { key: MetricGroup; label: string; short: string }[] = [
  { key: "vitals", label: "Core vitals", short: "Vitals" },
  { key: "glycemic", label: "Glycemic panel", short: "Glycemic" },
  { key: "lipid", label: "Lipid profile", short: "Lipid" },
  { key: "liver", label: "Liver function", short: "Liver" },
  { key: "kidney", label: "Kidney function", short: "Kidney" },
  { key: "cbc", label: "Complete blood count", short: "CBC" },
  { key: "thyroid", label: "Thyroid and vitamins", short: "Thyroid" },
];

export const GROUP_METRICS = Object.fromEntries(
  GROUPS.map((g) => [g.key, METRIC_ORDER.filter((k) => DEFS[k].group === g.key)]),
) as Record<MetricGroup, MetricKey[]>;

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
