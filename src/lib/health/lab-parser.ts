import type { LabMetric, MetricKey, ReferenceBound, Zone } from "./types";
import { METRICS, METRIC_ORDER, crpZone, normalizeCrpToMgL } from "./zones";

export interface QualitativeFinding {
  name: string;
  value: string;
  kind: "qualitative" | "titre";
}

export interface CrpReading {
  rawValue: number;
  rawUnit: "mg/L" | "mg/dL";
  valueMgL: number;
  zone: Zone;
}

export interface ParsedLab {
  metrics: LabMetric[];
  systolic?: number;
  diastolic?: number;
  heartRate?: number;
  /** Printed biological reference ranges read from the same OCR line as each metric. */
  ocrRanges?: Partial<Record<MetricKey, ReferenceBound>>;
  /** Qualitative/text findings (Negative, Positive(+), Absent, Clear, Pale Yellow, Nil) and titre ratios (1:20, 1:40, 1:80). */
  qualitative?: QualitativeFinding[];
  /** CRP reading normalized to mg/L against the WHO cutoff (< 5.0 mg/L). */
  crp?: CrpReading;
}

const NUMBER = "(\\d{1,6}(?:\\.\\d{1,3})?)";
const GAP = "[^\\d\\n]{0,45}?";

// Names that carry a digit (HbA1c, B12, T3, T4, SpO2) or collide with another test are rewritten first
// so the digit is never read as the value and Free vs Total thyroid hormones never mix.
const REWRITES: [RegExp, string][] = [
  [/hb\s*a\s*1\s*c/gi, "HBAONEC"],
  [/sp\s*o\s*2/gi, "SPOTWO"],
  [/vit(?:amin)?\.?\s*-?\s*b\s*-?\s*12|cyanocobalamin|cobalamin/gi, "VITBTWELVE"],
  [/\(?\s*25[\s-]*\(?\s*OH\s*\)?\s*\)?|\(?\s*25[\s-]*hydroxy\s*\)?/gi, " "],
  [/vit(?:amin)?\.?\s*-?\s*d\s*-?\s*3\b/gi, "vitamin d"],
  [/free\s*t\s*3|\bf\s?t3\b|free\s+tri-?iodothyronine/gi, "FREETTHREE"],
  [/free\s*t\s*4|\bf\s?t4\b|free\s+thyroxine/gi, "FREETFOUR"],
  [/total\s*t\s*3|\bt\s?t3\b|total\s+tri-?iodothyronine|tri-?iodothyronine\s*\(\s*total\s*\)|\bt3\b(?![a-z])/gi, "TOTALTTHREE"],
  [/total\s*t\s*4|\bt\s?t4\b|total\s+thyroxine|thyroxine\s*\(\s*total\s*\)|\bt4\b(?![a-z])/gi, "TOTALTFOUR"],
  [/estimated\s+average\s+glucose|\be\s*a\s*g\b/gi, "ESTAVGLUCOSE"],
  [/rdw[\s-]*cv\b|red\s+cell\s+distribution\s+width(?:\s*\(\s*rdw[\s-]*cv\s*\)|\s*[-–]?\s*cv)?/gi, "RDWCV"],
  [/platelet\s+larger?\s+cell\s+count|\bp[\s-]*lcc\b/gi, "PLCCOUNT"],
  [/platelet\s+larger?\s+cell\s+ratio|\bp[\s-]*lcr\b/gi, "PLCRATIO"],
  // Thousands separators, Indian grouping included: 7,800 and 2,45,000.
  [/(\d),(?=\d{2,3}(?!\d))/g, "$1"],
];

const LABELS: Record<MetricKey, string> = {
  // Core vitals
  spo2: "SPOTWO|oxygen\\s+saturation",
  bmi: "\\bBMI\\b|body\\s+mass\\s+index",
  // Glycemic panel
  hba1c: "HBAONEC|glyc(?:osyl)?ated\\s+ha?emoglobin",
  fasting_glucose: "fasting\\s*(?:blood|plasma)?\\s*(?:sugar|glucose)|(?:sugar|glucose)[\\s,(-]*fasting|\\bFBS\\b|\\bFPG\\b",
  pp_glucose: "post[\\s-]*prandial\\s*(?:blood|plasma)?\\s*(?:sugar|glucose)?|(?:sugar|glucose)[\\s,(-]*(?:PP|post)|\\bPPBS\\b|\\bPP2BS\\b",
  eag: "ESTAVGLUCOSE",
  // Lipid profile
  total_cholesterol: "(?:total\\s+cholesterol|cholesterol[\\s,(-]*total)(?!\\s*[/:]\\s*HDL)",
  ldl: "\\bLDL(?:\\s*cholesterol)?(?!\\s*[/:]\\s*HDL)",
  hdl: "(?<!non[\\s-])(?<![/:]\\s{0,3})\\bHDL(?:\\s*cholesterol)?",
  triglycerides: "triglycerides?",
  vldl: "\\bVLDL(?:\\s*cholesterol)?",
  non_hdl: "\\bnon[\\s-]*HDL(?:[\\s-]*cholesterol)?",
  chol_hdl_ratio: "(?:\\btotal(?:\\s+chol(?:esterol)?\\.?)?|\\bchol(?:esterol)?\\.?|\\bTC)\\s*[/:]\\s*HDL(?:[\\s-]*(?:cholesterol|c)\\b)?(?:\\s*ratio)?",
  ldl_hdl_ratio: "\\bLDL(?:\\s*chol(?:esterol)?\\.?)?\\s*[/:]\\s*HDL(?:[\\s-]*(?:cholesterol|c)\\b)?(?:\\s*ratio)?",
  // Liver function
  sgpt: "\\bSGPT\\b|\\bALT\\b|alanine\\s+(?:amino)?trans(?:aminase|ferase)",
  sgot: "\\bSGOT\\b|\\bAST\\b|aspartate\\s+(?:amino)?trans(?:aminase|ferase)",
  alp: "alkaline\\s+phosphatase|\\bALP\\b",
  ggt: "\\bGGTP?\\b|gamma[\\s-]*(?:glutamyl\\s*trans\\w+|GT\\b)",
  bilirubin_total: "total\\s+bilirubin|bilirubin[\\s,(-]*total",
  bilirubin_direct: "(?<!in)direct\\s+bilirubin|bilirubin[\\s,(-]*direct|\\bconjugated\\s+bilirubin",
  bilirubin_indirect: "indirect\\s+bilirubin|bilirubin[\\s,(-]*indirect|\\bunconjugated\\s+bilirubin",
  total_protein: "total\\s+proteins?|proteins?[\\s,(-]*total",
  albumin: "(?<!micro)(?<!micro\\s)\\balbumin\\b(?!\\s*[/:]\\s*(?:globulin|creat))",
  globulin: "(?<![/:]\\s{0,3})\\bglobulin\\b(?!\\s*[/:]\\s*albumin)",
  ag_ratio: "\\balbumin\\s*[/:]\\s*globulin(?:\\s*\\(?A\\s*[/:]\\s*G\\)?\\s*ratio|\\s*ratio)?|\\bA\\s*[/:]\\s*G\\s*ratio\\b",
  // Kidney function
  creatinine: "(?<![/:]\\s{0,3})\\bcreatinine\\b(?!\\s*(?:ratio|clearance))",
  urea: "blood\\s+urea(?!\\s+nitrogen)|\\burea\\b(?!\\s+nitrogen)",
  bun: "\\bBUN\\b(?!\\s*[/:])|blood\\s+urea\\s+nitrogen|\\burea\\s+nitrogen",
  uric_acid: "uric\\s+acid",
  bun_creatinine_ratio: "\\bBUN\\s*[/:]\\s*creat(?:inine)?(?:\\s*ratio)?",
  egfr: "\\be?\\s*GFR\\b|glomerular\\s+filtration\\s+rate",
  sodium: "\\bsodium\\b",
  potassium: "\\bpotassium\\b",
  chloride: "\\bchloride\\b",
  // Complete blood count
  hemoglobin: "(?<!glyc\\w{0,8}\\s+)(?<!mean\\s+(?:corpuscular|cell)\\s+)\\bha?emoglobin\\b|\\bHb\\b|\\bHGB\\b",
  rbc: "\\bRBC\\b(?:\\s+count)?|red\\s+blood\\s+cells?(?:\\s+count)?|erythrocyte\\s+count",
  wbc: "\\bWBC\\b|\\bTLC\\b|total\\s+leu[ck]ocytes?\\s+count|white\\s+blood\\s+cells?|leu[ck]ocytes?\\s+count",
  platelets: "(?<!mean\\s)\\bplatelets?(?:\\s+count)?\\b(?!\\s*(?:volume|distribution|crit|ha?ematocrit|larger?))",
  pcv: "\\bPCV\\b|ha?ematocrit|\\bHCT\\b|packed\\s+cell\\s+volume",
  neutrophils_pct: "(?<!absolute\\s)\\bneutrophils?(?:\\s+percentage|\\s*%)?(?!\\s*[-–:]?\\s*abs(?:olute)?)",
  lymphocytes_pct: "(?<!absolute\\s)\\blymphocytes?(?:\\s+percentage|\\s*%)?(?!\\s*[-–:]?\\s*abs(?:olute)?)",
  eosinophils_pct: "(?<!absolute\\s)\\beosinophils?(?:\\s+percentage|\\s*%)?(?!\\s*[-–:]?\\s*abs(?:olute)?)",
  monocytes_pct: "(?<!absolute\\s)\\bmonocytes?(?:\\s+percentage|\\s*%)?(?!\\s*[-–:]?\\s*abs(?:olute)?)",
  basophils_pct: "(?<!absolute\\s)\\bbasophils?(?:\\s+percentage|\\s*%)?(?!\\s*[-–:]?\\s*abs(?:olute)?)",
  neutrophils_abs: "\\bneutrophils?\\s*[-–:]?\\s*abs(?:olute)?(?:\\s+count)?|absolute\\s+neutrophils?(?:\\s+count)?|\\bANC\\b",
  lymphocytes_abs: "\\blymphocytes?\\s*[-–:]?\\s*abs(?:olute)?(?:\\s+count)?|absolute\\s+lymphocytes?(?:\\s+count)?|\\bALC\\b",
  eosinophils_abs: "\\beosinophils?\\s*[-–:]?\\s*abs(?:olute)?(?:\\s+count)?|absolute\\s+eosinophils?(?:\\s+count)?|\\bAEC\\b",
  monocytes_abs: "\\bmonocytes?\\s*[-–:]?\\s*abs(?:olute)?(?:\\s+count)?|absolute\\s+monocytes?(?:\\s+count)?|\\bAMC\\b",
  basophils_abs: "\\bbasophils?\\s*[-–:]?\\s*abs(?:olute)?(?:\\s+count)?|absolute\\s+basophils?(?:\\s+count)?|\\bABC\\b",
  mcv: "mean\\s+corpuscular\\s+volume|\\bMCV\\b",
  mch: "mean\\s+corpuscular\\s+ha?emoglobin(?!\\s+concentration)|\\bMCH\\b(?!C)",
  mchc: "mean\\s+corpuscular\\s+ha?emoglobin\\s+concentration|\\bMCHC\\b",
  rdw_cv: "RDWCV",
  mpv: "mean\\s+platelet\\s+volume|\\bMPV\\b",
  pct: "platelet(?:s)?\\s+ha?ematocrit|\\bplateletcrit\\b|\\bPCT\\b",
  pdw: "platelet\\s+distribution\\s+width|\\bPDW\\b",
  plcc: "PLCCOUNT",
  plcr: "PLCRATIO",
  // Thyroid and vitamins
  tsh: "\\bTSH\\b|thyroid\\s+stimulating\\s+hormone",
  ft3: "FREETTHREE",
  ft4: "FREETFOUR",
  total_t3: "TOTALTTHREE",
  total_t4: "TOTALTFOUR",
  vitamin_d: "vit(?:amin)?\\.?\\s*-?\\s*d\\b",
  vitamin_b12: "VITBTWELVE",
  calcium: "(?<!ioni[sz]ed\\s)\\bcalcium\\b",
  iron: "(?<!total\\s)\\biron\\b(?!\\s+binding)",
  // Iron profile
  tibc: "total\\s+iron\\s+binding(?:\\s+capacity)?|\\bTIBC\\b",
};

/** Reports print some counts in other units; bring them to the unit the app stores. */
const NORMALISE: Partial<Record<MetricKey, (v: number) => number>> = {
  // 7.8 x10^3/uL -> 7800 /mcL
  wbc: (v) => (v < 200 ? Math.round(v * 1000) : v),
  // 245000 /cumm or 245 x10^3/uL -> 2.45 Lakh/mcL
  platelets: (v) => (v >= 10000 ? Math.round(v / 1000) / 100 : v >= 20 ? Math.round(v) / 100 : v),
  // 132 g/L -> 13.2 g/dL
  hemoglobin: (v) => (v > 30 ? Math.round(v) / 10 : v),
  // Absolute differential counts printed as cells/cumm (e.g. 4500 /cumm) -> 4.5 10^3/uL
  neutrophils_abs: (v) => (v > 100 ? Math.round(v / 10) / 100 : v),
  lymphocytes_abs: (v) => (v > 100 ? Math.round(v / 10) / 100 : v),
  eosinophils_abs: (v) => (v > 50 ? Math.round(v / 10) / 100 : v),
  monocytes_abs: (v) => (v > 50 ? Math.round(v / 10) / 100 : v),
  basophils_abs: (v) => (v > 20 ? Math.round(v / 10) / 100 : v),
};

/** Extracts a printed biological reference range from the trailing text of a single OCR line. */
export function parseReferenceRangeFromTail(tail: string, min: number, max: number): ReferenceBound | null {
  const between = /\b(\d{1,6}(?:\.\d{1,3})?)\s*(?:-|–|—|\bto\b)\s*(\d{1,6}(?:\.\d{1,3})?)/i.exec(tail);
  if (between) {
    const low = Number(between[1]);
    const high = Number(between[2]);
    if (Number.isFinite(low) && Number.isFinite(high) && low <= high && low >= min && high <= max) {
      return { min: low, max: high };
    }
  }
  const upper = /(?:<=?|≤|\bup\s+to\b|\bbelow\b|\bless\s+than\b)\s*(\d{1,6}(?:\.\d{1,3})?)/i.exec(tail);
  if (upper) {
    const high = Number(upper[1]);
    if (Number.isFinite(high) && high >= min && high <= max) return { max: high };
  }
  const lower = /(?:>=?|≥|\babove\b|\bgreater\s+than\b)\s*(\d{1,6}(?:\.\d{1,3})?)/i.exec(tail);
  if (lower) {
    const low = Number(lower[1]);
    if (Number.isFinite(low) && low >= min && low <= max) return { min: low };
  }
  return null;
}

const QUAL_VALUE =
  "(?:Non[\\s-]*Reactive|Reactive|Negative|Positive(?:\\s*\\(\\s*\\+{1,4}\\s*\\)|\\s*\\+{1,4})?|Absent|Present|Pale\\s+Yellow|Dark\\s+Yellow|Straw\\s+Colou?r|Yellow|Clear|Slightly\\s+Turbid|Turbid|Hazy|Nil|Trace)";
const TITRE_VALUE = "1\\s*:\\s*(?:20|40|80|160|320|640|1280|\\d{2,4})";

/** Extracts qualitative/text lab results (Negative, Positive(+), Absent, Clear, Pale Yellow, Nil) and titre ratios (1:20, 1:40, 1:80). */
export function extractQualitativeAndTitres(raw: string): QualitativeFinding[] {
  const findings: QualitativeFinding[] = [];
  const lineRe = new RegExp(`^\\s*([A-Za-z][A-Za-z0-9\\s().\\/-]{1,40}?)\\s{2,}(?:[:=-]\\s*)?(${TITRE_VALUE}|${QUAL_VALUE})(?=\\s|$)|^\\s*([A-Za-z][A-Za-z0-9\\s().\\/-]{1,40}?)\\s*[:=]\\s*(${TITRE_VALUE}|${QUAL_VALUE})(?=\\s|$)`, "i");
  for (const line of raw.split(/\r?\n/)) {
    const m = lineRe.exec(line);
    if (!m) continue;
    const name = (m[1] ?? m[3] ?? "").trim();
    const rawVal = (m[2] ?? m[4] ?? "").trim();
    if (!name || !rawVal) continue;
    const isTitre = /^1\s*:/.test(rawVal);
    findings.push({
      name,
      value: isTitre ? rawVal.replace(/\s+/g, "") : rawVal,
      kind: isTitre ? "titre" : "qualitative",
    });
  }
  return findings;
}

/** Extracts CRP / hs-CRP and converts mg/dL to mg/L so WHO (< 5.0 mg/L) is always applied consistently. */
export function parseCrpReading(raw: string): CrpReading | null {
  const re = /(?:hs[\s-]*CRP|\bCRP\b|c[\s-]*reactive\s+protein)[^\d\n]{0,30}?(\d{1,4}(?:\.\d{1,3})?)\s*(mg\s*\/\s*dL|mg\s*\/\s*L)?/i;
  const match = re.exec(raw);
  if (!match) return null;
  const rawValue = Number(match[1]);
  if (!Number.isFinite(rawValue) || rawValue < 0 || rawValue > 500) return null;
  const unitToken = (match[2] ?? "mg/L").replace(/\s+/g, "");
  const rawUnit: "mg/L" | "mg/dL" = /^mg\/dl$/i.test(unitToken) ? "mg/dL" : "mg/L";
  const valueMgL = normalizeCrpToMgL(rawValue, rawUnit);
  return { rawValue, rawUnit, valueMgL, zone: crpZone(rawValue, rawUnit) };
}

export function parseLabText(raw: string): ParsedLab {
  const text = REWRITES.reduce((t, [re, to]) => t.replace(re, to), raw);
  const metrics: LabMetric[] = [];
  const ocrRanges: Partial<Record<MetricKey, ReferenceBound>> = {};

  for (const key of METRIC_ORDER) {
    const ref = METRICS[key];
    const re = new RegExp(`(?:${LABELS[key]})${GAP}${NUMBER}`, "gi");
    for (const match of text.matchAll(re)) {
      const read = Number(match[1]);
      if (!Number.isFinite(read)) continue;
      // Do not treat the word "absolute" inside a line as a percentage differential value.
      if (key.endsWith("_pct") && /abs(?:olute)?/i.test(match[0])) continue;
      const value = NORMALISE[key]?.(read) ?? read;
      if (value >= ref.min && value <= ref.max) {
        metrics.push({ key, value });
        const start = (match.index ?? 0) + match[0].length;
        const lineEnd = text.indexOf("\n", start);
        const tail = text.slice(start, lineEnd === -1 ? start + 64 : Math.min(lineEnd, start + 64));
        const parsedRange = parseReferenceRangeFromTail(tail, ref.min, ref.max);
        if (parsedRange && ref.standardSource !== "WHO") {
          ocrRanges[key] = parsedRange;
        }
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

  const qualitative = extractQualitativeAndTitres(raw);
  const crp = parseCrpReading(raw);

  // Blood pressure and heart rate are left out entirely when the report does not carry them.
  return {
    metrics,
    ...(bpValid ? { systolic, diastolic } : {}),
    ...(hrValid ? { heartRate } : {}),
    ...(Object.keys(ocrRanges).length ? { ocrRanges } : {}),
    ...(qualitative.length ? { qualitative } : {}),
    ...(crp ? { crp } : {}),
  };
}

export const SAMPLE_LAB_TEXT = `NIRAMAY DIAGNOSTICS
Karve Road, Pune 411004            FULL BODY CHECKUP

Patient : Mrs. Sunita Deshmukh        Age / Sex : 58 Y / F
Ref. by : Dr. A. Kulkarni             Sample    : Fasting, 7:40 am

Blood Pressure (at collection) : 138/88 mmHg
Pulse Rate (at collection)     : 76 bpm

DIABETES PROFILE                 RESULT   UNIT       REFERENCE
Fasting Blood Sugar (FBS)        132      mg/dL      70 - 110
Post Prandial Blood Sugar (PPBS) 188      mg/dL      < 140
Glycosylated Haemoglobin (HbA1c) 7.4      %          < 5.7
Estimated Average Glucose (eAG)  166      mg/dL      < 117

LIPID PROFILE
Total Cholesterol                214      mg/dL      < 200
Triglycerides                    176      mg/dL      < 150
HDL Cholesterol                  42       mg/dL      > 50
LDL Cholesterol                  137      mg/dL      < 100
VLDL Cholesterol                 35       mg/dL      5 - 40
Non-HDL Cholesterol              172      mg/dL      < 130
Total Cholesterol / HDL Ratio    5.1                 < 4.5
LDL / HDL Ratio                  3.3                 < 3.0

LIVER FUNCTION TEST
SGPT (ALT)                       52       U/L        7 - 40
SGOT (AST)                       38       U/L        8 - 40
Alkaline Phosphatase (ALP)       96       U/L        40 - 130
Gamma GT (GGT)                   44       U/L        8 - 60
Bilirubin - Total                0.8      mg/dL      0.1 - 1.2
Bilirubin - Direct               0.2      mg/dL      0.0 - 0.3
Bilirubin - Indirect             0.6      mg/dL      0.2 - 0.8
Total Protein                    7.1      g/dL       6.0 - 8.3
Serum Albumin                    4.2      g/dL       3.5 - 5.2
Globulin                         2.9      g/dL       2.0 - 3.5
Albumin / Globulin (A/G) Ratio   1.45     Ratio      1.0 - 2.1

KIDNEY FUNCTION TEST
Serum Creatinine                 1.1      mg/dL      0.7 - 1.3
Blood Urea                       34       mg/dL      15 - 40
Blood Urea Nitrogen (BUN)        16       mg/dL      7 - 20
BUN / Creatinine Ratio           14.5     Ratio      10 - 20
Uric Acid                        6.4      mg/dL      3.4 - 7.0
eGFR                             71       mL/min     >= 90
Sodium (Na+)                     139      mEq/L      136 - 145
Potassium (K+)                   4.3      mEq/L      3.5 - 5.1
Chloride                         102      mEq/L      98 - 107

COMPLETE BLOOD COUNT
Haemoglobin                      11.4     g/dL       12.0 - 15.0
RBC Count                        4.1      mill/cumm  3.8 - 4.8
Total Leucocyte Count (TLC)      7,800    /cumm      4000 - 11000
Platelet Count                   2.45     Lakh/cumm  1.5 - 4.0
PCV (HCT)                        35.2     %          36 - 44
Neutrophils Percentage           62       %          40 - 75
Lymphocyte Percentage            29       %          20 - 40
Eosinophils Percentage           3        %          1 - 6
Monocytes Percentage             5        %          2 - 10
Basophils Percentage             1        %          0 - 1
Neutrophils - Absolute Count     4.84     10^3/uL    1.8 - 7.8
Lymphocytes - Absolute Count     2.26     10^3/uL    0.8 - 4.8
Eosinophils - Absolute Count     0.23     10^3/uL    0.0 - 0.50
Monocyte - Absolute Count        0.39     10^3/uL    0.20 - 1.00
Basophils - Absolute Count       0.08     10^3/uL    0.00 - 0.20
MCV                              85.8     fL         80 - 100
MCH                              27.8     pg         27 - 32
MCHC                             32.4     g/dL       32 - 36
RDW-CV                           13.6     %          11.5 - 14.5
MPV                              9.5      fL         7.5 - 11.5
PCT                              0.23     %          0.10 - 0.28
PDW                              12.4     fL         10.0 - 18.0
PLCC                             58       10^3/uL    30 - 90
PLCR                             24.1     %          13 - 43

THYROID AND VITAMINS
TSH (Ultrasensitive)             5.6      mIU/L      0.4 - 4.0
Free T3                          2.9      pg/mL      2.0 - 4.4
Free T4                          1.1      ng/dL      0.8 - 1.8
Total T3                         1.28     ng/mL      0.80 - 2.00
Total T4                         8.6      ug/dL      5.1 - 14.1
Vitamin D (25-OH)                18.6     ng/mL      30 - 100
Vitamin B12                      248      pg/mL      >= 200
Serum Calcium                    9.1      mg/dL      8.6 - 10.2

IRON PROFILE
Serum Iron                       58       ug/dL      50 - 170
Total Iron Binding Capacity      342      ug/dL      250 - 450`;
