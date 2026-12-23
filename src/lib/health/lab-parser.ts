import type { LabMetric, MetricKey } from "./types";
import { METRICS, METRIC_ORDER } from "./zones";

export interface ParsedLab {
  metrics: LabMetric[];
  systolic?: number;
  diastolic?: number;
  heartRate?: number;
}

const NUMBER = "(\\d{1,6}(?:\\.\\d{1,3})?)";
const GAP = "[^\\d\\n]{0,40}?";

// Names that carry a digit (HbA1c, B12, T3, SpO2) are rewritten first so the digit is never read as the value.
const REWRITES: [RegExp, string][] = [
  [/hb\s*a\s*1\s*c/gi, "HBAONEC"],
  [/sp\s*o\s*2/gi, "SPOTWO"],
  [/vit(?:amin)?\.?\s*-?\s*b\s*-?\s*12|cyanocobalamin|cobalamin/gi, "VITBTWELVE"],
  [/\(?\s*25[\s-]*\(?\s*OH\s*\)?\s*\)?|\(?\s*25[\s-]*hydroxy\s*\)?/gi, " "],
  [/vit(?:amin)?\.?\s*-?\s*d\s*-?\s*3\b/gi, "vitamin d"],
  [/free\s*t\s*3|\bf\s?t3\b|free\s+tri-?iodothyronine/gi, "FREETTHREE"],
  [/free\s*t\s*4|\bf\s?t4\b|free\s+thyroxine/gi, "FREETFOUR"],
  // Thousands separators, Indian grouping included: 7,800 and 2,45,000.
  [/(\d),(?=\d{2,3}(?!\d))/g, "$1"],
];

const LABELS: Record<MetricKey, string> = {
  spo2: "SPOTWO|oxygen\\s+saturation",
  bmi: "\\bBMI\\b|body\\s+mass\\s+index",
  hba1c: "HBAONEC|glyc(?:osyl)?ated\\s+ha?emoglobin",
  fasting_glucose: "fasting\\s*(?:blood|plasma)?\\s*(?:sugar|glucose)|(?:sugar|glucose)[\\s,(-]*fasting|\\bFBS\\b|\\bFPG\\b",
  pp_glucose: "post[\\s-]*prandial\\s*(?:blood|plasma)?\\s*(?:sugar|glucose)?|(?:sugar|glucose)[\\s,(-]*(?:PP|post)|\\bPPBS\\b|\\bPP2BS\\b",
  total_cholesterol: "total\\s+cholesterol|cholesterol[\\s,(-]*total",
  ldl: "\\bLDL(?:\\s*cholesterol)?",
  hdl: "(?<!non[\\s-])(?<![/:]\\s{0,3})\\bHDL(?:\\s*cholesterol)?",
  triglycerides: "triglycerides?",
  vldl: "\\bVLDL(?:\\s*cholesterol)?",
  // "Total / HDL Ratio", "Total/HDL Ratio", "Total Cholesterol / HDL", "Chol : HDL ratio", "TC/HDL".
  chol_hdl_ratio: "(?:\\btotal(?:\\s+chol(?:esterol)?\\.?)?|\\bchol(?:esterol)?\\.?|\\bTC)\\s*[/:]\\s*HDL(?:[\\s-]*(?:cholesterol|c)\\b)?(?:\\s*ratio)?",
  sgpt: "\\bSGPT\\b|\\bALT\\b|alanine\\s+(?:amino)?trans(?:aminase|ferase)",
  sgot: "\\bSGOT\\b|\\bAST\\b|aspartate\\s+(?:amino)?trans(?:aminase|ferase)",
  alp: "alkaline\\s+phosphatase|\\bALP\\b",
  ggt: "\\bGGTP?\\b|gamma[\\s-]*(?:glutamyl\\s*trans\\w+|GT\\b)",
  bilirubin_total: "total\\s+bilirubin|bilirubin[\\s,(-]*total",
  bilirubin_direct: "(?<!in)direct\\s+bilirubin|bilirubin[\\s,(-]*direct|\\bconjugated\\s+bilirubin",
  total_protein: "total\\s+proteins?|proteins?[\\s,(-]*total",
  albumin: "(?<!micro)(?<!micro\\s)\\balbumin\\b(?!\\s*[/:]\\s*(?:globulin|creat))",
  creatinine: "(?<![/:]\\s?)\\bcreatinine\\b(?!\\s*(?:ratio|clearance))",
  urea: "blood\\s+urea(?!\\s+nitrogen)|\\burea\\b(?!\\s+nitrogen)",
  bun: "\\bBUN\\b(?!\\s*[/:])|blood\\s+urea\\s+nitrogen|\\burea\\s+nitrogen",
  uric_acid: "uric\\s+acid",
  egfr: "\\be\\s?GFR\\b",
  sodium: "\\bsodium\\b",
  potassium: "\\bpotassium\\b",
  hemoglobin: "(?<!glyc\\w{0,8}\\s+)(?<!mean\\s+(?:corpuscular|cell)\\s+)\\bha?emoglobin\\b|\\bHb\\b|\\bHGB\\b",
  rbc: "\\bRBC\\b(?:\\s+count)?|red\\s+blood\\s+cells?(?:\\s+count)?|erythrocyte\\s+count",
  wbc: "\\bWBC\\b|\\bTLC\\b|total\\s+leu[ck]ocytes?\\s+count|white\\s+blood\\s+cells?|leu[ck]ocytes?\\s+count",
  platelets: "(?<!mean\\s)\\bplatelets?(?:\\s+count)?\\b(?!\\s*(?:volume|distribution|crit))",
  pcv: "\\bPCV\\b|ha?ematocrit|\\bHCT\\b|packed\\s+cell\\s+volume",
  tsh: "\\bTSH\\b|thyroid\\s+stimulating\\s+hormone",
  ft3: "FREETTHREE",
  ft4: "FREETFOUR",
  vitamin_d: "vit(?:amin)?\\.?\\s*-?\\s*d\\b",
  vitamin_b12: "VITBTWELVE",
  calcium: "(?<!ioni[sz]ed\\s)\\bcalcium\\b",
  iron: "(?<!total\\s)\\biron\\b(?!\\s+binding)",
};

/** Reports print some counts in other units; bring them to the unit the app stores. */
const NORMALISE: Partial<Record<MetricKey, (v: number) => number>> = {
  // 7.8 x10^3/uL -> 7800 /mcL
  wbc: (v) => (v < 200 ? Math.round(v * 1000) : v),
  // 245000 /cumm or 245 x10^3/uL -> 2.45 Lakh/mcL
  platelets: (v) => (v >= 10000 ? Math.round(v / 1000) / 100 : v >= 20 ? Math.round(v) / 100 : v),
  // 132 g/L -> 13.2 g/dL
  hemoglobin: (v) => (v > 30 ? Math.round(v) / 10 : v),
};

export function parseLabText(raw: string): ParsedLab {
  const text = REWRITES.reduce((t, [re, to]) => t.replace(re, to), raw);
  const metrics: LabMetric[] = [];

  for (const key of METRIC_ORDER) {
    const ref = METRICS[key];
    const re = new RegExp(`(?:${LABELS[key]})${GAP}${NUMBER}`, "gi");
    for (const match of text.matchAll(re)) {
      const read = Number(match[1]);
      if (!Number.isFinite(read)) continue;
      const value = NORMALISE[key]?.(read) ?? read;
      if (value >= ref.min && value <= ref.max) {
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

  // Heart rate is read only when the report names it; a bare "HR" counts only with its bpm unit.
  const hr =
    /(?:heart\s*rate|pulse(?:\s*rate)?(?!\s*pressure))[^\d\n]{0,30}(\d{2,3})(?![\d.]|\s*\/\s*\d)/i.exec(text) ??
    /\bH\.?R\.?(?![a-z])[^\d\n]{0,12}(\d{2,3})\s*(?:bpm|beats)/i.exec(text);
  const heartRate = hr ? Number(hr[1]) : undefined;
  const hrValid = heartRate !== undefined && heartRate >= 30 && heartRate <= 220;

  // Blood pressure and heart rate are left out entirely when the report does not carry them.
  return {
    metrics,
    ...(bpValid ? { systolic, diastolic } : {}),
    ...(hrValid ? { heartRate } : {}),
  };
}

export const SAMPLE_LAB_TEXT = `NIRAMAY DIAGNOSTICS
Karve Road, Pune 411004            FULL BODY CHECKUP

Patient : Mrs. Sunita Deshmukh        Age / Sex : 58 Y / F
Ref. by : Dr. A. Kulkarni             Sample    : Fasting, 7:40 am

Blood Pressure (at collection) : 138/88 mmHg
Pulse Rate (at collection)     : 76 bpm

DIABETES PROFILE                 RESULT   UNIT       REFERENCE
Fasting Blood Sugar (FBS)        132      mg/dL      70 - 100
Post Prandial Blood Sugar (PPBS) 188      mg/dL      < 140
Glycosylated Haemoglobin (HbA1c) 7.4      %          < 5.7

LIPID PROFILE
Total Cholesterol                214      mg/dL      < 200
Triglycerides                    176      mg/dL      < 150
HDL Cholesterol                  42       mg/dL      > 50
LDL Cholesterol                  137      mg/dL      < 100
VLDL Cholesterol                 35       mg/dL      5 - 40
Total Cholesterol / HDL Ratio    5.1                 < 5.0

LIVER FUNCTION TEST
SGPT (ALT)                       52       U/L        7 - 40
SGOT (AST)                       38       U/L        8 - 40
Alkaline Phosphatase (ALP)       96       U/L        40 - 130
Gamma GT (GGT)                   44       U/L        8 - 60
Bilirubin - Total                0.8      mg/dL      0.2 - 1.2
Bilirubin - Direct               0.2      mg/dL      <= 0.3
Total Protein                    7.1      g/dL       6.0 - 8.3
Serum Albumin                    4.2      g/dL       3.5 - 5.0

KIDNEY FUNCTION TEST
Serum Creatinine                 1.1      mg/dL      0.7 - 1.3
Blood Urea                       34       mg/dL      15 - 40
Blood Urea Nitrogen (BUN)        16       mg/dL      7 - 20
Uric Acid                        6.4      mg/dL      3.4 - 7.0
eGFR                             71       mL/min     > 90
Sodium (Na+)                     139      mEq/L      136 - 145
Potassium (K+)                   4.3      mEq/L      3.5 - 5.0

COMPLETE BLOOD COUNT
Haemoglobin                      11.4     g/dL       12.0 - 15.0
RBC Count                        4.1      mill/cumm  3.8 - 4.8
Total Leucocyte Count (WBC)      7,800    /cumm      4000 - 11000
Platelet Count                   2.45     Lakh/cumm  1.5 - 4.0
PCV (Haematocrit)                35.2     %          36 - 46

THYROID AND VITAMINS
TSH (Ultrasensitive)             5.6      mIU/L      0.4 - 4.0
Free T3                          2.9      pg/mL      2.0 - 4.4
Free T4                          1.1      ng/dL      0.8 - 1.8
Vitamin D (25-OH)                18.6     ng/mL      30 - 100
Vitamin B12                      248      pg/mL      200 - 900
Serum Calcium                    9.1      mg/dL      8.5 - 10.5
Serum Iron                       58       mcg/dL     60 - 170`;
