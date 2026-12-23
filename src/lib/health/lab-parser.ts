import type { LabMetric, MetricKey } from "./types";
import { METRICS, METRIC_ORDER } from "./zones";

export interface ParsedLab {
  metrics: LabMetric[];
  systolic?: number;
  diastolic?: number;
}

const NUMBER = "(\\d{1,4}(?:\\.\\d{1,2})?)";
const GAP = "[^\\d\\n]{0,40}?";

// HbA1c is rewritten to HBAONEC first so the "1" in its name is never read as the value.
const LABELS: Record<MetricKey, string> = {
  hba1c: "HBAONEC|glyc(?:osyl)?ated\\s+ha?emoglobin",
  fasting_glucose: "fasting\\s*(?:blood|plasma)?\\s*(?:sugar|glucose)|\\bFBS\\b|\\bFPG\\b",
  pp_glucose: "post[\\s-]*prandial\\s*(?:blood|plasma)?\\s*(?:sugar|glucose)?|\\bPPBS\\b|\\bPP2BS\\b",
  total_cholesterol: "total\\s+cholesterol|cholesterol[\\s,-]*total",
  ldl: "\\bLDL(?:\\s*cholesterol)?",
  hdl: "(?<!non[\\s-])\\bHDL(?:\\s*cholesterol)?",
  triglycerides: "triglycerides?",
  creatinine: "creatinine",
  urea: "blood\\s+urea(?!\\s+nitrogen)|\\burea\\b(?!\\s+nitrogen)",
  egfr: "\\be\\s?GFR\\b",
};

export function parseLabText(raw: string): ParsedLab {
  const text = raw.replace(/hb\s*a\s*1\s*c/gi, "HBAONEC");
  const metrics: LabMetric[] = [];

  for (const key of METRIC_ORDER) {
    const ref = METRICS[key];
    const re = new RegExp(`(?:${LABELS[key]})${GAP}${NUMBER}`, "gi");
    for (const match of text.matchAll(re)) {
      const value = Number(match[1]);
      if (Number.isFinite(value) && value >= ref.min && value <= ref.max) {
        metrics.push({ key, value });
        break;
      }
    }
  }

  const bp = /(?:\bB\.?P\.?\b|blood\s+pressure)[^\d\n]{0,20}(\d{2,3})\s*\/\s*(\d{2,3})/i.exec(text);
  const systolic = bp ? Number(bp[1]) : undefined;
  const diastolic = bp ? Number(bp[2]) : undefined;
  const bpValid =
    systolic !== undefined &&
    diastolic !== undefined &&
    systolic >= 60 &&
    systolic <= 260 &&
    diastolic >= 30 &&
    diastolic <= 160;

  return bpValid ? { metrics, systolic, diastolic } : { metrics };
}

export const SAMPLE_LAB_TEXT = `NIRAMAY DIAGNOSTICS
Karve Road, Pune 411004

Patient : Mrs. Sunita Deshmukh        Age / Sex : 58 Y / F
Ref. by : Dr. A. Kulkarni             Sample    : Fasting, 7:40 am

Blood Pressure (at collection) : 138/88 mmHg

DIABETES PROFILE                 RESULT   UNIT     REFERENCE
Fasting Blood Sugar (FBS)        132      mg/dL    70 - 100
Post Prandial Blood Sugar (PPBS) 188      mg/dL    < 140
Glycosylated Haemoglobin (HbA1c) 7.4      %        < 5.7

LIPID PROFILE
Total Cholesterol                214      mg/dL    < 200
Triglycerides                    176      mg/dL    < 150
HDL Cholesterol                  42       mg/dL    > 50
LDL Cholesterol                  137      mg/dL    < 100

KIDNEY FUNCTION TEST
Serum Creatinine                 1.1      mg/dL    0.6 - 1.2
Blood Urea                       34       mg/dL    15 - 40
eGFR                             71       mL/min   > 90`;
