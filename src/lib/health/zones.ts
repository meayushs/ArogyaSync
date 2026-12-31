import type { GenderReferenceRange, GlucoseType, MetricGroup, MetricKey, ReferenceBound, Sex, StandardSource, Zone } from "./types";

/** WHO/AHA blood pressure bands: < 120/80 normal, 120–139 / 80–89 elevated/borderline, ≥ 140/90 high. */
export const BP_THRESHOLDS = {
  systolicBorderlineFrom: 120,
  systolicDangerFrom: 140,
  diastolicBorderlineFrom: 80,
  diastolicDangerFrom: 90,
} as const;

export function systolicZone(systolic: number): Zone {
  if (systolic < BP_THRESHOLDS.systolicBorderlineFrom) return "normal";
  if (systolic < BP_THRESHOLDS.systolicDangerFrom) return "borderline";
  return "danger";
}

export function diastolicZone(diastolic: number): Zone {
  if (diastolic < BP_THRESHOLDS.diastolicBorderlineFrom) return "normal";
  if (diastolic < BP_THRESHOLDS.diastolicDangerFrom) return "borderline";
  return "danger";
}

/** Evaluates blood pressure using WHO/AHA thresholds, handling systolic-only readings cleanly. */
export function bpZone(systolic: number, diastolic?: number): Zone {
  const sys = systolicZone(systolic);
  if (diastolic === undefined) return sys;
  return worstZone([sys, diastolicZone(diastolic)]);
}

/** Resting heart rate: 60–100 bpm is the usual adult range. */
export function heartRateZone(bpm: number): Zone {
  if (bpm >= 60 && bpm <= 100) return "normal";
  if (bpm >= 50 && bpm <= 110) return "borderline";
  return "danger";
}

/** WHO glycemic cutoffs: fasting < 110 normal, 110–125 impaired fasting glucose, >= 126 diabetes. */
export const GLUCOSE_THRESHOLDS: Record<GlucoseType, { borderlineFrom: number; dangerFrom: number }> = {
  fasting: { borderlineFrom: 110, dangerFrom: 126 },
  post: { borderlineFrom: 140, dangerFrom: 200 },
};

export function glucoseZone(value: number, type: GlucoseType): Zone {
  const t = GLUCOSE_THRESHOLDS[type];
  if (value < t.borderlineFrom) return "normal";
  if (value < t.dangerFrom) return "borderline";
  return "danger";
}

/** Official WHO CRP cutoff in mg/L; reports printed in mg/dL are converted first (< 0.5 mg/dL === < 5.0 mg/L). */
export const WHO_CRP_MAX_MG_L = 5.0;

export function normalizeCrpToMgL(value: number, unit?: string): number {
  const clean = (unit ?? "mg/L").toLowerCase().replace(/\s+/g, "");
  if (clean === "mg/dl") return Math.round(value * 1000) / 100;
  return value;
}

export function crpZone(value: number, unit?: string): Zone {
  const mgL = normalizeCrpToMgL(value, unit);
  if (mgL < WHO_CRP_MAX_MG_L) return "normal";
  return mgL >= 10 ? "danger" : "borderline";
}

interface Range {
  /** Lowest normal value (inclusive, or exclusive when `strictLow` is set). */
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
  standardSource: StandardSource;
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
  // Core vitals (WHO-aligned cutoffs for SpO2 and BMI)
  spo2: { group: "vitals", standardSource: "WHO", label: "SpO2", short: "SpO2", unit: "%", low: 95, dangerLow: 90, min: 50, max: 100, step: 1 },
  bmi: { group: "vitals", standardSource: "WHO", label: "BMI", short: "BMI", unit: "kg/m²", low: 18.5, high: 24.9, dangerLow: 16, dangerHigh: 30, min: 10, max: 70, step: 0.1 },

  // Glycemic panel
  fasting_glucose: { group: "glycemic", standardSource: "WHO", label: "Fasting blood sugar", short: "FBS", unit: "mg/dL", low: 70, high: 110, strict: true, dangerLow: 54, dangerHigh: 126, min: 30, max: 600, step: 1 },
  pp_glucose: { group: "glycemic", standardSource: "WHO", label: "Post-prandial sugar", short: "PPBS", unit: "mg/dL", high: 140, strict: true, dangerHigh: 200, min: 40, max: 700, step: 1 },
  hba1c: { group: "glycemic", standardSource: "WHO", label: "HbA1c", short: "HbA1c", unit: "%", high: 5.7, strict: true, dangerHigh: 6.5, min: 3, max: 18, step: 0.1 },
  eag: { group: "glycemic", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Estimated Average Glucose (eAG)", short: "eAG", unit: "mg/dL", high: 117, strict: true, dangerHigh: 154, min: 40, max: 500, step: 1 },

  // Lipid profile
  total_cholesterol: { group: "lipid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Total cholesterol", short: "TC", unit: "mg/dL", high: 200, strict: true, dangerHigh: 240, min: 60, max: 500, step: 1 },
  ldl: { group: "lipid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "LDL cholesterol", short: "LDL", unit: "mg/dL", high: 100, strict: true, dangerHigh: 160, min: 20, max: 400, step: 1 },
  hdl: { group: "lipid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "HDL cholesterol", short: "HDL", unit: "mg/dL", low: 40, strictLow: true, dangerLow: 35, female: { low: 50, dangerLow: 40 }, min: 10, max: 150, step: 1 },
  triglycerides: { group: "lipid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Triglycerides", short: "TG", unit: "mg/dL", high: 150, strict: true, dangerHigh: 200, min: 30, max: 1500, step: 1 },
  vldl: { group: "lipid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "VLDL cholesterol", short: "VLDL", unit: "mg/dL", low: 5, high: 40, dangerLow: 2, dangerHigh: 50, min: 1, max: 200, step: 1 },
  non_hdl: { group: "lipid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Non-HDL Cholesterol", short: "Non-HDL", unit: "mg/dL", high: 130, strict: true, dangerHigh: 190, min: 20, max: 500, step: 1 },
  chol_hdl_ratio: { group: "lipid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Cholesterol / HDL Ratio", short: "TC/HDL", unit: "Ratio", high: 5, strict: true, dangerHigh: 6, female: { high: 4.5, dangerHigh: 5.5 }, min: 1, max: 15, step: 0.1 },
  ldl_hdl_ratio: { group: "lipid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "LDL / HDL Ratio", short: "LDL/HDL", unit: "Ratio", high: 3.5, strict: true, dangerHigh: 4.5, female: { high: 3.0, dangerHigh: 4.0 }, min: 0.2, max: 12, step: 0.1 },

  // Liver function
  sgpt: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "SGPT / ALT", short: "SGPT", unit: "U/L", low: 7, high: 40, dangerLow: 0, dangerHigh: 80, min: 1, max: 2000, step: 1 },
  sgot: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "SGOT / AST", short: "SGOT", unit: "U/L", low: 8, high: 40, dangerLow: 0, dangerHigh: 80, min: 1, max: 2000, step: 1 },
  alp: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "ALP", short: "ALP", unit: "U/L", low: 40, high: 130, dangerLow: 20, dangerHigh: 200, min: 5, max: 1500, step: 1 },
  ggt: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "GGT", short: "GGT", unit: "U/L", low: 8, high: 60, dangerLow: 0, dangerHigh: 120, min: 1, max: 1500, step: 1 },
  bilirubin_total: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Bilirubin - Total", short: "T. Bil", unit: "mg/dL", low: 0.1, high: 1.2, dangerLow: 0, dangerHigh: 2, min: 0.05, max: 30, step: 0.1 },
  bilirubin_direct: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Bilirubin - Direct", short: "D. Bil", unit: "mg/dL", low: 0.0, high: 0.3, dangerLow: -1, dangerHigh: 0.6, min: 0, max: 20, step: 0.1 },
  bilirubin_indirect: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Bilirubin - Indirect", short: "I. Bil", unit: "mg/dL", low: 0.2, high: 0.8, dangerLow: 0, dangerHigh: 1.5, min: 0, max: 20, step: 0.1 },
  total_protein: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Total Protein", short: "T. Prot", unit: "g/dL", low: 6.0, high: 8.3, dangerLow: 5, dangerHigh: 9, min: 2, max: 12, step: 0.1 },
  albumin: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Albumin - Serum", short: "Alb", unit: "g/dL", low: 3.5, high: 5.2, dangerLow: 3, dangerHigh: 5.8, min: 1, max: 7, step: 0.1 },
  globulin: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Globulin", short: "Glob", unit: "g/dL", low: 2.0, high: 3.5, dangerLow: 1.5, dangerHigh: 4.5, min: 0.5, max: 8, step: 0.1 },
  ag_ratio: { group: "liver", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Albumin / Globulin (A/G) Ratio", short: "A/G", unit: "Ratio", low: 1.0, high: 2.1, dangerLow: 0.8, dangerHigh: 2.6, min: 0.2, max: 5, step: 0.1 },

  // Kidney function
  creatinine: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Serum creatinine", short: "Creat.", unit: "mg/dL", low: 0.7, high: 1.3, dangerLow: 0.4, dangerHigh: 1.6, min: 0.2, max: 15, step: 0.01 },
  urea: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Blood urea", short: "Urea", unit: "mg/dL", low: 15, high: 40, dangerLow: 8, dangerHigh: 56, min: 5, max: 300, step: 1 },
  bun: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "BUN", short: "BUN", unit: "mg/dL", low: 7, high: 20, dangerLow: 4, dangerHigh: 28, min: 2, max: 150, step: 1 },
  uric_acid: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Uric acid", short: "UA", unit: "mg/dL", low: 3.4, high: 7, dangerLow: 2, dangerHigh: 9, min: 1, max: 20, step: 0.1 },
  bun_creatinine_ratio: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "BUN / Creatinine Ratio", short: "BUN/Cr", unit: "Ratio", low: 10, high: 20, dangerLow: 5, dangerHigh: 30, min: 1, max: 100, step: 0.1 },
  egfr: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Glomerular Filtration Rate (eGFR / GFR)", short: "eGFR", unit: "mL/min/1.73m2", low: 90, dangerLow: 60, min: 3, max: 160, step: 1 },
  sodium: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Sodium", short: "Na", unit: "mEq/L", low: 136, high: 145, dangerLow: 130, dangerHigh: 150, min: 100, max: 180, step: 1 },
  potassium: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Potassium", short: "K", unit: "mEq/L", low: 3.5, high: 5.1, dangerLow: 3, dangerHigh: 5.6, min: 1.5, max: 9, step: 0.1 },
  chloride: { group: "kidney", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Chloride", short: "Cl", unit: "mEq/L", low: 98, high: 107, dangerLow: 90, dangerHigh: 115, min: 60, max: 140, step: 1 },

  // Complete blood count
  hemoglobin: { group: "cbc", standardSource: "WHO", label: "Hemoglobin", short: "Hb", unit: "g/dL", low: 13, high: 17, dangerLow: 10, dangerHigh: 18.5, female: { low: 12, high: 15, dangerLow: 10, dangerHigh: 16.5 }, min: 3, max: 25, step: 0.1 },
  rbc: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "RBC count", short: "RBC", unit: "million/mcL", low: 4.5, high: 5.5, dangerLow: 3.5, dangerHigh: 6.5, female: { low: 3.8, high: 4.8, dangerLow: 3, dangerHigh: 5.8 }, min: 1, max: 9, step: 0.01 },
  wbc: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "WBC count", short: "WBC", unit: "/mcL", low: 4000, high: 11000, dangerLow: 3000, dangerHigh: 15000, min: 500, max: 100000, step: 100 },
  platelets: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Platelets", short: "Plt", unit: "Lakh/mcL", low: 1.5, high: 4, dangerLow: 1, dangerHigh: 5, min: 0.1, max: 15, step: 0.01 },
  pcv: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Hematocrit (HCT / PCV)", short: "PCV", unit: "%", low: 40, high: 50, dangerLow: 30, dangerHigh: 55, female: { low: 36, high: 44, dangerLow: 28, dangerHigh: 52 }, min: 10, max: 75, step: 0.1 },
  neutrophils_pct: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Neutrophils Percentage", short: "Neut %", unit: "%", low: 40, high: 75, dangerLow: 25, dangerHigh: 85, min: 0, max: 100, step: 0.1 },
  lymphocytes_pct: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Lymphocyte Percentage", short: "Lymph %", unit: "%", low: 20, high: 40, dangerLow: 10, dangerHigh: 55, min: 0, max: 100, step: 0.1 },
  eosinophils_pct: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Eosinophils Percentage", short: "Eos %", unit: "%", low: 1, high: 6, dangerLow: 0, dangerHigh: 12, min: 0, max: 60, step: 0.1 },
  monocytes_pct: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Monocytes Percentage", short: "Mono %", unit: "%", low: 2, high: 10, dangerLow: 0, dangerHigh: 15, min: 0, max: 50, step: 0.1 },
  basophils_pct: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Basophils Percentage", short: "Baso %", unit: "%", low: 0, high: 1, dangerLow: -1, dangerHigh: 3, min: 0, max: 20, step: 0.1 },
  neutrophils_abs: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Neutrophils - Absolute Count", short: "ANC", unit: "10^3/uL", low: 1.8, high: 7.8, dangerLow: 1.0, dangerHigh: 11.0, min: 0, max: 60, step: 0.01 },
  lymphocytes_abs: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Lymphocytes - Absolute Count", short: "ALC", unit: "10^3/uL", low: 0.8, high: 4.8, dangerLow: 0.5, dangerHigh: 7.0, min: 0, max: 50, step: 0.01 },
  eosinophils_abs: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Eosinophils - Absolute Count", short: "AEC", unit: "10^3/uL", low: 0.0, high: 0.50, dangerLow: -1, dangerHigh: 1.0, min: 0, max: 20, step: 0.01 },
  monocytes_abs: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Monocyte - Absolute Count", short: "AMC", unit: "10^3/uL", low: 0.20, high: 1.00, dangerLow: 0.05, dangerHigh: 1.5, min: 0, max: 15, step: 0.01 },
  basophils_abs: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Basophils - Absolute Count", short: "ABC", unit: "10^3/uL", low: 0.00, high: 0.20, dangerLow: -1, dangerHigh: 0.4, min: 0, max: 5, step: 0.01 },
  mcv: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Mean Corpuscular Volume (MCV)", short: "MCV", unit: "fL", low: 80, high: 100, dangerLow: 70, dangerHigh: 110, min: 40, max: 150, step: 0.1 },
  mch: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Mean Corpuscular Hemoglobin (MCH)", short: "MCH", unit: "pg", low: 27, high: 32, dangerLow: 22, dangerHigh: 36, min: 10, max: 50, step: 0.1 },
  mchc: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Mean Corpuscular Hemoglobin Concentration (MCHC)", short: "MCHC", unit: "g/dL", low: 32, high: 36, dangerLow: 28, dangerHigh: 38, min: 20, max: 45, step: 0.1 },
  rdw_cv: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Red Cell Distribution Width (RDW-CV)", short: "RDW-CV", unit: "%", low: 11.5, high: 14.5, dangerLow: 10, dangerHigh: 18, min: 5, max: 35, step: 0.1 },
  mpv: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Mean Platelet Volume (MPV)", short: "MPV", unit: "fL", low: 7.5, high: 11.5, dangerLow: 6, dangerHigh: 14, min: 3, max: 25, step: 0.1 },
  pct: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Platelet Haematocrit (PCT)", short: "PCT", unit: "%", low: 0.10, high: 0.28, dangerLow: 0.05, dangerHigh: 0.45, min: 0.01, max: 1.5, step: 0.01 },
  pdw: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Platelet Distribution Width (PDW)", short: "PDW", unit: "fL", low: 10.0, high: 18.0, dangerLow: 8, dangerHigh: 22, min: 5, max: 35, step: 0.1 },
  plcc: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Platelet Larger Cell Count (PLCC)", short: "PLCC", unit: "10^3/uL", low: 30, high: 90, dangerLow: 15, dangerHigh: 130, min: 1, max: 500, step: 1 },
  plcr: { group: "cbc", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Platelet Larger Cell Ratio (PLCR)", short: "PLCR", unit: "%", low: 13, high: 43, dangerLow: 8, dangerHigh: 55, min: 1, max: 90, step: 0.1 },

  // Thyroid and vitamins (existing keys kept in thyroidVitamins for backwards compatibility)
  tsh: { group: "thyroid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "TSH", short: "TSH", unit: "mIU/L", low: 0.4, high: 4, dangerLow: 0.1, dangerHigh: 10, min: 0.005, max: 150, step: 0.01 },
  ft3: { group: "thyroid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Free T3", short: "FT3", unit: "pg/mL", low: 2, high: 4.4, dangerLow: 1.5, dangerHigh: 6, min: 0.3, max: 30, step: 0.01 },
  ft4: { group: "thyroid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Free T4", short: "FT4", unit: "ng/dL", low: 0.8, high: 1.8, dangerLow: 0.6, dangerHigh: 2.5, min: 0.1, max: 10, step: 0.01 },
  total_t3: { group: "thyroid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Total Triiodothyronine (Total T3)", short: "Total T3", unit: "ng/mL", low: 0.80, high: 2.00, dangerLow: 0.5, dangerHigh: 3.0, min: 0.1, max: 15, step: 0.01 },
  total_t4: { group: "thyroid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Total Thyroxine (Total T4)", short: "Total T4", unit: "ug/dL", low: 5.1, high: 14.1, dangerLow: 3.0, dangerHigh: 18.0, min: 0.5, max: 40, step: 0.1 },
  vitamin_d: { group: "thyroid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Vitamin D 25-OH", short: "Vit D", unit: "ng/mL", low: 30, high: 100, dangerLow: 20, dangerHigh: 150, min: 3, max: 300, step: 0.1 },
  vitamin_b12: { group: "thyroid", standardSource: "WHO", label: "Vitamin B12", short: "B12", unit: "pg/mL", low: 200, dangerLow: 150, min: 30, max: 6000, step: 1 },
  calcium: { group: "thyroid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Calcium", short: "Ca", unit: "mg/dL", low: 8.6, high: 10.2, dangerLow: 7.5, dangerHigh: 11.5, min: 4, max: 16, step: 0.1 },
  iron: { group: "thyroid", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Serum Iron", short: "Iron", unit: "ug/dL", low: 65, high: 175, dangerLow: 40, dangerHigh: 210, female: { low: 50, high: 170, dangerLow: 30, dangerHigh: 200 }, min: 5, max: 500, step: 1 },

  // Iron profile (new panel; Serum Iron remains stored in thyroidVitamins and is surfaced here via SHARED_PANEL_METRICS)
  tibc: { group: "iron", standardSource: "LAB_OR_CLINICAL_FALLBACK", label: "Total Iron Binding Capacity (TIBC)", short: "TIBC", unit: "ug/dL", low: 250, high: 450, dangerLow: 180, dangerHigh: 550, min: 50, max: 1000, step: 1 },
};

const shown = (n: number) => String(n);

function rangeOf(def: MetricDef, sex?: Sex): Range {
  return sex === "female" && def.female ? { ...def, ...def.female } : def;
}

function boundOf(r: Range): ReferenceBound {
  return {
    ...(r.low !== undefined ? { min: r.low } : {}),
    ...(r.high !== undefined ? { max: r.high } : {}),
  };
}

function hasOcrBound(ocrRange?: ReferenceBound | null): ocrRange is ReferenceBound {
  return !!ocrRange && (ocrRange.min !== undefined || ocrRange.max !== undefined);
}

/**
 * Resolves the active evaluation range under the strict WHO-first rule:
 * 1. WHO markers strictly use official WHO cutoffs (never overridden by lab OCR range).
 * 2. Non-WHO markers prioritize the biological reference range extracted via OCR when present.
 * 3. Otherwise fall back to the gender-resolved clinical reference range.
 */
function effectiveRange(def: MetricDef, sex?: Sex, ocrRange?: ReferenceBound | null): Range {
  if (def.standardSource !== "WHO" && hasOcrBound(ocrRange)) {
    return {
      ...(ocrRange.min !== undefined ? { low: ocrRange.min } : {}),
      ...(ocrRange.max !== undefined ? { high: ocrRange.max } : {}),
    };
  }
  return rangeOf(def, sex);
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
  standardSource: StandardSource;
  referenceRange: GenderReferenceRange;
  label: string;
  short: string;
  unit: string;
  /** Reference range in words, for the common case. */
  target: string;
  targetFor: (sex?: Sex, ocrRange?: ReferenceBound | null) => string;
  min: number;
  max: number;
  step: number;
  zone: (value: number, sex?: Sex, ocrRange?: ReferenceBound | null) => Zone;
}

function build(key: MetricKey, def: MetricDef): MetricRef {
  const referenceRange: GenderReferenceRange = {
    male: boundOf(def),
    female: boundOf(rangeOf(def, "female")),
  };
  const targetFor = (sex?: Sex, ocrRange?: ReferenceBound | null) => {
    if (def.standardSource !== "WHO" && hasOcrBound(ocrRange)) {
      return describe(def, effectiveRange(def, sex, ocrRange));
    }
    if (def.female && !sex) return `${describe(def, def)} men, ${describe(def, rangeOf(def, "female"))} women`;
    return describe(def, rangeOf(def, sex));
  };
  return {
    key,
    group: def.group,
    standardSource: def.standardSource,
    referenceRange,
    label: def.label,
    short: def.short,
    unit: def.unit,
    target: targetFor(),
    targetFor,
    min: def.min,
    max: def.max,
    step: def.step,
    zone: (v, sex, ocrRange) => {
      const r = effectiveRange(def, sex, ocrRange);
      const usingOcr = def.standardSource !== "WHO" && hasOcrBound(ocrRange);
      if (r.high !== undefined) {
        const over = usingOcr ? v > r.high : def.strict ? v >= r.high : v > r.high;
        if (over) {
          const dangerHigh = !usingOcr && r.dangerHigh !== undefined ? r.dangerHigh : r.high * 1.25;
          return v >= dangerHigh ? "danger" : "borderline";
        }
      }
      if (r.low !== undefined) {
        const under = usingOcr ? v < r.low : def.strictLow ? v <= r.low : v < r.low;
        if (under) {
          const dangerLow = !usingOcr && r.dangerLow !== undefined ? r.dangerLow : r.low * 0.8;
          return v < dangerLow ? "danger" : "borderline";
        }
      }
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
  { key: "iron", label: "Iron profile", short: "Iron" },
];

export const GROUP_METRICS = Object.fromEntries(
  GROUPS.map((g) => [g.key, METRIC_ORDER.filter((k) => DEFS[k].group === g.key)]),
) as Record<MetricGroup, MetricKey[]>;

/**
 * Existing metrics kept in their original MongoDB storage panel (`thyroidVitamins`)
 * while also surfaced in the matching clinical panel views on the website.
 */
export const SHARED_PANEL_METRICS: Partial<Record<MetricGroup, MetricKey[]>> = {
  kidney: ["calcium"],
  iron: ["iron"],
};

export const ZONE_LABEL: Record<Zone, string> = {
  normal: "Normal",
  borderline: "Borderline",
  danger: "Danger zone",
};

const RISK_LABEL_METRICS = new Set(["spo2", "heartRate", "heart_rate"]);

export function isRiskLabelMetric(metric?: string): boolean {
  return metric !== undefined && RISK_LABEL_METRICS.has(metric);
}

/** Display text for a zone badge; SpO2 and heart rate show "Borderline risk" / "High risk". */
export function zoneBadgeLabel(zone: Zone, metric?: string): string {
  if (zone === "normal") return "Normal";
  if (isRiskLabelMetric(metric)) return zone === "danger" ? "High risk" : "Borderline risk";
  return zone === "danger" ? "High" : ZONE_LABEL[zone];
}

export const ZONE_COLOR: Record<Zone, string> = {
  normal: "var(--chart-1)",
  borderline: "var(--chart-2)",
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
