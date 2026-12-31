import { describe, expect, it } from "vitest";
import { reviewStatus } from "@/components/app/LabScanner";
import { validateVitals } from "@/components/app/VitalsForm";
import { RESEND_WAIT_SECONDS, authMessage, countdownText, signUpErrors } from "@/lib/auth-rules";
import { buildDietaryCorrectionPrompt, checkDietaryCompliance, detectChatDiets, resolveEffectiveDiets } from "@/lib/health/diet";
import { sanitizeSpo2Input } from "@/lib/health/edit";
import { deriveLabSnapshotsFromEntries, mergeLabSnapshots } from "@/lib/health/automation";
import { DEFAULT_SETTINGS, DIET_LABEL, DIET_RULE, EMPTY_PROFILE, UNSET_DIET_RULE, bmiOf, cmToFtIn, ftInToCm, glucoseRangeText, glucoseText, kgToLb, lbToKg, profileContext, profileFieldsSchema, profileFromStored, settingsFromStored, syncProfileFromBmi, weightForBmi } from "@/lib/health/profile";
import { isIndianHomeFood, questionDraft, recentTurns, thrownFailure, type ChatTurn } from "@/lib/health/kaya";
import { SAMPLE_LAB_TEXT, extractQualitativeAndTitres, parseCrpReading, parseLabText } from "@/lib/health/lab-parser";
import { PHOTO_CATEGORIES, PHOTO_REFUSAL, PHOTO_UNSAFE, SEEN, fileProblem, photoAllowed, photoProblem, sniffType, verdict } from "@/lib/health/moderation";
import { NO_FILTERS, RANGE_KEYS, RANGE_LABEL, TREND_METRICS, TREND_METRIC_CATEGORIES, activeFilterCount, axisTicks, buildTrendInsightPayload, categorySelectionState, customRangeProblem, filterReadings, healthScoreZone, overallHealthSeries, rangeWindow, readingHealthScore, selectedFilterCount, tickFormat, toggleCategory, toggleMetric, trendReadings, type RangeKey, type TrendFilters } from "@/lib/health/trends";
import type { Entry } from "@/lib/health/types";
import { checkupFromEntry, entryFromCheckup } from "@/lib/health/rows";
import { buildSeed } from "@/lib/health/seed";
import { isStepReadyToContinue, ONBOARDING_STEPS } from "@/lib/onboarding";
import { bmiBaselineScore, buildSnapshot, computeHealthScore, panelSummaries, panelZone, snapshotSummary } from "@/lib/health/snapshot";
import { addStepTotals, addWatchPoints, checkupFromWatchDay, civilFilter, dayStamp, localDay, rollUpBody, sampleWatchWeek, sleepText, watchDayWrite, watchDays, watchWindow, wearerClock, type WatchFold } from "@/lib/health/watch";
import { METRICS, bpZone, crpZone, diastolicZone, glucoseZone, normalizeCrpToMgL, systolicZone, zoneBadgeLabel } from "@/lib/health/zones";
describe("Overview AI question handoff", () => {
  it("preserves a typed question as an editable draft", () => {
    expect(questionDraft("  What do my values mean?  ")).toBe("What do my values mean?");
  });
  it("does not navigate with an empty or non-text question", () => {
    expect(questionDraft(" \n ")).toBe("");
    expect(questionDraft(undefined)).toBe("");
    expect(questionDraft(42)).toBe("");
  });
  it("fits the existing 500-character question limit", () => {
    expect(questionDraft("a".repeat(501))).toBe("a".repeat(500));
  });
});

describe("blood pressure bands (WHO/AHA < 120/80 mmHg)", () => {
  it("is normal below 120/80 mmHg and handles systolic-only readings", () => {
    expect(systolicZone(119)).toBe("normal");
    expect(diastolicZone(79)).toBe("normal");
    expect(bpZone(118, 76)).toBe("normal");
    expect(bpZone(118)).toBe("normal");
  });
  it("is borderline from 120–139 systolic or 80–89 diastolic", () => {
    expect(systolicZone(120)).toBe("borderline");
    expect(systolicZone(139)).toBe("borderline");
    expect(diastolicZone(80)).toBe("borderline");
    expect(diastolicZone(89)).toBe("borderline");
    expect(bpZone(118, 82)).toBe("borderline");
    expect(bpZone(134)).toBe("borderline");
  });
  it("is high/danger at or above 140/90 mmHg", () => {
    expect(systolicZone(140)).toBe("danger");
    expect(diastolicZone(90)).toBe("danger");
    expect(bpZone(118, 92)).toBe("danger");
    expect(bpZone(141, 82)).toBe("danger");
  });
});

describe("full-body reference ranges", () => {
  const normal = (key: keyof typeof METRICS, v: number, sex?: "female" | "male") => METRICS[key].zone(v, sex) === "normal";

  it("glycemic: WHO fasting < 110 normal / 110-125 IFG / >= 126 diabetes, post-prandial under 140, HbA1c under 5.7 (diabetes >= 6.5), eAG under 117", () => {
    expect(normal("fasting_glucose", 70)).toBe(true);
    expect(normal("fasting_glucose", 109)).toBe(true);
    expect(METRICS.fasting_glucose.zone(110)).toBe("borderline");
    expect(METRICS.fasting_glucose.zone(125)).toBe("borderline");
    expect(METRICS.fasting_glucose.zone(126)).toBe("danger");
    expect(glucoseZone(109, "fasting")).toBe("normal");
    expect(glucoseZone(110, "fasting")).toBe("borderline");
    expect(glucoseZone(126, "fasting")).toBe("danger");
    expect(normal("fasting_glucose", 69)).toBe(false);
    expect(normal("pp_glucose", 139)).toBe(true);
    expect(normal("pp_glucose", 140)).toBe(false);
    expect(normal("hba1c", 5.6)).toBe(true);
    expect(normal("hba1c", 5.7)).toBe(false);
    expect(METRICS.hba1c.zone(6.5)).toBe("danger");
    expect(normal("eag", 116)).toBe(true);
    expect(normal("eag", 117)).toBe(false);
  });
  it("lipids: total under 200, LDL under 100, triglycerides under 150, VLDL 5-40, non-HDL < 130, gender-split ratios", () => {
    expect(normal("total_cholesterol", 199)).toBe(true);
    expect(normal("total_cholesterol", 200)).toBe(false);
    expect(normal("ldl", 99)).toBe(true);
    expect(normal("ldl", 100)).toBe(false);
    expect(normal("triglycerides", 150)).toBe(false);
    expect(normal("vldl", 40)).toBe(true);
    expect(normal("vldl", 41)).toBe(false);
    expect(normal("non_hdl", 129)).toBe(true);
    expect(normal("non_hdl", 130)).toBe(false);
    expect(normal("chol_hdl_ratio", 4.9, "male")).toBe(true);
    expect(normal("chol_hdl_ratio", 5, "male")).toBe(false);
    expect(normal("chol_hdl_ratio", 4.4, "female")).toBe(true);
    expect(normal("chol_hdl_ratio", 4.5, "female")).toBe(false);
    expect(normal("ldl_hdl_ratio", 3.4, "male")).toBe(true);
    expect(normal("ldl_hdl_ratio", 3.5, "male")).toBe(false);
    expect(normal("ldl_hdl_ratio", 2.9, "female")).toBe(true);
    expect(normal("ldl_hdl_ratio", 3.0, "female")).toBe(false);
  });
  it("HDL must be above 40 for men and above 50 for women", () => {
    expect(normal("hdl", 41, "male")).toBe(true);
    expect(normal("hdl", 40, "male")).toBe(false);
    expect(normal("hdl", 51, "female")).toBe(true);
    expect(normal("hdl", 45, "female")).toBe(false);
  });
  it("liver: enzymes, total/direct/indirect bilirubin, protein, albumin 3.5-5.2, globulin 2.0-3.5, A/G 1.0-2.1", () => {
    expect(normal("sgpt", 40)).toBe(true);
    expect(normal("sgpt", 41)).toBe(false);
    expect(normal("sgot", 8)).toBe(true);
    expect(normal("sgot", 41)).toBe(false);
    expect(normal("alp", 130)).toBe(true);
    expect(normal("alp", 131)).toBe(false);
    expect(normal("ggt", 61)).toBe(false);
    expect(normal("bilirubin_total", 0.1)).toBe(true);
    expect(normal("bilirubin_total", 1.2)).toBe(true);
    expect(normal("bilirubin_total", 1.3)).toBe(false);
    expect(normal("bilirubin_direct", 0.0)).toBe(true);
    expect(normal("bilirubin_direct", 0.3)).toBe(true);
    expect(normal("bilirubin_direct", 0.4)).toBe(false);
    expect(normal("bilirubin_indirect", 0.2)).toBe(true);
    expect(normal("bilirubin_indirect", 0.8)).toBe(true);
    expect(normal("bilirubin_indirect", 0.9)).toBe(false);
    expect(normal("total_protein", 5.9)).toBe(false);
    expect(normal("albumin", 3.4)).toBe(false);
    expect(normal("albumin", 5.2)).toBe(true);
    expect(normal("globulin", 2.9)).toBe(true);
    expect(normal("globulin", 3.6)).toBe(false);
    expect(normal("ag_ratio", 1.0)).toBe(true);
    expect(normal("ag_ratio", 2.1)).toBe(true);
    expect(normal("ag_ratio", 2.2)).toBe(false);
  });
  it("kidney: creatinine, urea, BUN, BUN/Cr 10-20, uric acid, eGFR >= 90, Na, K 3.5-5.1, Cl 98-107, Ca 8.6-10.2", () => {
    expect(normal("creatinine", 1.3)).toBe(true);
    expect(normal("creatinine", 1.4)).toBe(false);
    expect(normal("urea", 41)).toBe(false);
    expect(normal("bun", 20)).toBe(true);
    expect(normal("bun", 21)).toBe(false);
    expect(normal("bun_creatinine_ratio", 15)).toBe(true);
    expect(normal("bun_creatinine_ratio", 21)).toBe(false);
    expect(normal("uric_acid", 7.1)).toBe(false);
    expect(normal("egfr", 90)).toBe(true);
    expect(normal("egfr", 89)).toBe(false);
    expect(normal("sodium", 135)).toBe(false);
    expect(normal("potassium", 5.1)).toBe(true);
    expect(normal("potassium", 5.2)).toBe(false);
    expect(normal("chloride", 98)).toBe(true);
    expect(normal("chloride", 108)).toBe(false);
    expect(normal("calcium", 8.6)).toBe(true);
    expect(normal("calcium", 10.2)).toBe(true);
    expect(normal("calcium", 10.3)).toBe(false);
  });
  it("blood count: WHO hemoglobin cutoffs, WBC, platelets, PCV, differential %/absolute, RBC/platelet indices", () => {
    expect(normal("hemoglobin", 13.0, "male")).toBe(true);
    expect(normal("hemoglobin", 12.9, "male")).toBe(false);
    expect(normal("hemoglobin", 12.0, "female")).toBe(true);
    expect(normal("hemoglobin", 11.9, "female")).toBe(false);
    expect(normal("wbc", 4000)).toBe(true);
    expect(normal("wbc", 11001)).toBe(false);
    expect(normal("platelets", 1.5)).toBe(true);
    expect(normal("platelets", 4.1)).toBe(false);
    expect(normal("pcv", 44, "female")).toBe(true);
    expect(normal("pcv", 45, "female")).toBe(false);
    expect(normal("neutrophils_pct", 62)).toBe(true);
    expect(normal("neutrophils_abs", 4.8)).toBe(true);
    expect(normal("mcv", 88)).toBe(true);
    expect(normal("mchc", 34)).toBe(true);
    expect(normal("rdw_cv", 13.5)).toBe(true);
    expect(normal("mpv", 9.5)).toBe(true);
    expect(normal("pct", 0.22)).toBe(true);
    expect(normal("pdw", 12.4)).toBe(true);
    expect(normal("plcc", 58)).toBe(true);
    expect(normal("plcr", 25)).toBe(true);
  });
  it("thyroid, vitamins and iron: TSH, Free vs Total T3/T4, vitamin D, WHO B12 >= 200, iron and TIBC", () => {
    expect(normal("tsh", 4)).toBe(true);
    expect(normal("tsh", 4.1)).toBe(false);
    expect(normal("total_t3", 1.2)).toBe(true);
    expect(normal("total_t3", 2.1)).toBe(false);
    expect(normal("total_t4", 8.5)).toBe(true);
    expect(normal("total_t4", 14.2)).toBe(false);
    expect(normal("vitamin_d", 29)).toBe(false);
    expect(normal("vitamin_b12", 199)).toBe(false);
    expect(normal("vitamin_b12", 200)).toBe(true);
    expect(normal("vitamin_b12", 1200)).toBe(true);
    expect(normal("iron", 65, "male")).toBe(true);
    expect(normal("iron", 64, "male")).toBe(false);
    expect(normal("iron", 50, "female")).toBe(true);
    expect(normal("tibc", 340)).toBe(true);
  });
  it("strictly enforces WHO-first vs OCR-range fallback hierarchy", () => {
    expect(METRICS.hemoglobin.standardSource).toBe("WHO");
    expect(METRICS.fasting_glucose.standardSource).toBe("WHO");
    expect(METRICS.hba1c.standardSource).toBe("WHO");
    expect(METRICS.vitamin_b12.standardSource).toBe("WHO");
    expect(METRICS.sgpt.standardSource).toBe("LAB_OR_CLINICAL_FALLBACK");
    // WHO marker ignores a looser printed lab range.
    expect(METRICS.fasting_glucose.zone(115, "male", { min: 70, max: 120 })).toBe("borderline");
    expect(METRICS.hemoglobin.zone(12.5, "male", { min: 11.5, max: 16.5 })).toBe("borderline");
    // Non-WHO marker prioritizes printed OCR biological reference range when available.
    expect(METRICS.sgpt.zone(45, "male")).toBe("borderline");
    expect(METRICS.sgpt.zone(45, "male", { min: 10, max: 50 })).toBe("normal");
    expect(METRICS.sgpt.targetFor("male", { min: 10, max: 50 })).toBe("10–50");
  });
});

describe("lab report extraction", () => {
  it("reads every full-body value from the sample report", () => {
    const parsed = parseLabText(SAMPLE_LAB_TEXT);
    const byKey = Object.fromEntries(parsed.metrics.map((m) => [m.key, m.value]));
    expect(parsed.systolic).toBe(138);
    expect(parsed.diastolic).toBe(88);
    expect(parsed.heartRate).toBe(76);
    expect(byKey).toEqual({
      fasting_glucose: 132, pp_glucose: 188, hba1c: 7.4, eag: 166,
      total_cholesterol: 214, ldl: 137, hdl: 42, triglycerides: 176, vldl: 35, non_hdl: 172, chol_hdl_ratio: 5.1, ldl_hdl_ratio: 3.3,
      sgpt: 52, sgot: 38, alp: 96, ggt: 44, bilirubin_total: 0.8, bilirubin_direct: 0.2, bilirubin_indirect: 0.6, total_protein: 7.1, albumin: 4.2, globulin: 2.9, ag_ratio: 1.45,
      creatinine: 1.1, urea: 34, bun: 16, bun_creatinine_ratio: 14.5, uric_acid: 6.4, egfr: 71, sodium: 139, potassium: 4.3, chloride: 102,
      hemoglobin: 11.4, rbc: 4.1, wbc: 7800, platelets: 2.45, pcv: 35.2,
      neutrophils_pct: 62, lymphocytes_pct: 29, eosinophils_pct: 3, monocytes_pct: 5, basophils_pct: 1,
      neutrophils_abs: 4.84, lymphocytes_abs: 2.26, eosinophils_abs: 0.23, monocytes_abs: 0.39, basophils_abs: 0.08,
      mcv: 85.8, mch: 27.8, mchc: 32.4, rdw_cv: 13.6, mpv: 9.5, pct: 0.23, pdw: 12.4, plcc: 58, plcr: 24.1,
      tsh: 5.6, ft3: 2.9, ft4: 1.1, total_t3: 1.28, total_t4: 8.6, vitamin_d: 18.6, vitamin_b12: 248, calcium: 9.1, iron: 58, tibc: 342,
    });
    expect(parsed.ocrRanges?.sgpt).toEqual({ min: 7, max: 40 });
    expect(parsed.ocrRanges?.fasting_glucose).toBeUndefined();
  });
  it("converts counts printed in other units and extracts newly added indices", () => {
    const byKey = Object.fromEntries(
      parseLabText("WBC Count 7.8 10^3/uL\nPlatelet Count 2,45,000 /cumm\nMean Platelet Volume 9.5 fL\nIndirect Bilirubin 0.6\nNon-HDL Cholesterol 172").metrics.map((m) => [m.key, m.value]),
    );
    expect(byKey).toEqual({ wbc: 7800, platelets: 2.45, mpv: 9.5, bilirubin_indirect: 0.6, non_hdl: 172 });
  });
  it("keeps Total T3/T4 distinct from Free T3/T4 and handles qualitative values, titre ratios, and CRP unit conversion", () => {
    const thyroid = Object.fromEntries(
      parseLabText("Free T3 3.1 pg/mL\nTotal T3 1.4 ng/mL\nFree T4 1.2 ng/dL\nTotal T4 9.0 ug/dL").metrics.map((m) => [m.key, m.value]),
    );
    expect(thyroid).toEqual({ ft3: 3.1, total_t3: 1.4, ft4: 1.2, total_t4: 9.0 });
    const qual = extractQualitativeAndTitres("Urine Colour   Pale Yellow\nAppearance     Clear\nSugar          Nil\nProtein        Absent\nDengue NS1     Negative\nHBsAg          Positive(+)\nWidal S.Typhi O : 1:80\nWidal S.Typhi H : 1:40\nBrucella       1:20");
    expect(qual.map((q) => [q.name, q.value, q.kind])).toEqual([
      ["Urine Colour", "Pale Yellow", "qualitative"],
      ["Appearance", "Clear", "qualitative"],
      ["Sugar", "Nil", "qualitative"],
      ["Protein", "Absent", "qualitative"],
      ["Dengue NS1", "Negative", "qualitative"],
      ["HBsAg", "Positive(+)", "qualitative"],
      ["Widal S.Typhi O", "1:80", "titre"],
      ["Widal S.Typhi H", "1:40", "titre"],
      ["Brucella", "1:20", "titre"],
    ]);
    expect(normalizeCrpToMgL(0.4, "mg/dL")).toBe(4);
    expect(crpZone(0.4, "mg/dL")).toBe("normal");
    expect(crpZone(0.6, "mg/dL")).toBe("borderline");
    expect(parseCrpReading("CRP (Quantitative) 0.45 mg/dL")).toEqual({ rawValue: 0.45, rawUnit: "mg/dL", valueMgL: 4.5, zone: "normal" });
    expect(parseCrpReading("hs-CRP 6.2 mg/L")).toEqual({ rawValue: 6.2, rawUnit: "mg/L", valueMgL: 6.2, zone: "borderline" });
  });
  it("reads blood pressure and heart rate only when the report carries them", () => {
    expect(parseLabText("BP : 134/86 mmHg\nHeart Rate : 76 bpm\nSGPT 30")).toMatchObject({ systolic: 134, diastolic: 86, heartRate: 76 });
    expect(parseLabText("Pulse 82 /min")).toMatchObject({ heartRate: 82 });
    const none = parseLabText("SGPT (ALT) 30 U/L\nGlucose 2 HR PP 188 mg/dL\nPulse pressure 48");
    expect(none).toEqual({ metrics: [{ key: "sgpt", value: 30 }] });
    expect("systolic" in none || "diastolic" in none || "heartRate" in none).toBe(false);
  });
  it("reads the Total / HDL ratio with or without spaces around the slash", () => {
    const ratio = (text: string) => parseLabText(text).metrics.find((m) => m.key === "chol_hdl_ratio")?.value;
    expect(ratio("Total / HDL Ratio   4.6")).toBe(4.6);
    expect(ratio("Total/HDL Ratio 4.6")).toBe(4.6);
    expect(ratio("Total Cholesterol/HDL Ratio : 5.1")).toBe(5.1);
    expect(ratio("TC / HDL 3.9")).toBe(3.9);
  });
  it("captures all six lipid profile values", () => {
    const text = "Total Cholesterol 214 mg/dL\nTriglycerides 176 mg/dL\nHDL Cholesterol 42 mg/dL\nLDL Cholesterol 137 mg/dL\nVLDL Cholesterol 35 mg/dL\nTotal / HDL Ratio 5.1";
    expect(Object.fromEntries(parseLabText(text).metrics.map((m) => [m.key, m.value]))).toEqual({ total_cholesterol: 214, ldl: 137, hdl: 42, triglycerides: 176, vldl: 35, chol_hdl_ratio: 5.1 });
    // The ratio line comes first here, and its number must not be taken as HDL.
    expect(parseLabText("Total/HDL Ratio 12\nHDL 42").metrics).toEqual([{ key: "hdl", value: 42 }, { key: "chol_hdl_ratio", value: 12 }]);
  });
  it("returns nothing for text without lab values", () => {
    expect(parseLabText("Take one tablet after breakfast").metrics).toEqual([]);
  });
});

describe("report review step", () => {
  it("flags a value outside the plausible range instead of banding it", () => {
    expect(reviewStatus("sgpt", "5200")).toBe("check");
  });
  it("bands a corrected value and treats an empty one as missing", () => {
    expect(reviewStatus("sgpt", "52")).toBe("borderline");
    expect(reviewStatus("tsh", "")).toBeNull();
  });
});

describe("manual reading rules", () => {
  it("needs both systolic and diastolic", () => {
    expect(validateVitals({ systolic: 130 })).toMatch(/both/);
  });
  it("accepts a glucose-only or SpO2-only reading", () => {
    expect(validateVitals({ glucose: 110 })).toBeNull();
    expect(validateVitals({ spo2: 97 })).toBeNull();
  });
  it("rejects an empty reading", () => {
    expect(validateVitals({})).not.toBeNull();
  });
});

describe("sign-up rules", () => {
  const ok = { email: "asha@example.com", password: "LongEnough2026" };
  it("accepts email and password only (name, age, and sex move to onboarding)", () => {
    expect(signUpErrors(ok)).toEqual({});
  });
  it("needs a valid email and a strong password", () => {
    expect(Object.keys(signUpErrors({ email: "asha@", password: "short" })).sort()).toEqual(["email", "password"]);
  });
});

describe("sample data, summaries and diet rule", () => {
  const now = new Date(2026, 11, 23, 22, 0);
  const seed = buildSeed(now);
  const snapshot = buildSnapshot(seed, now.getTime(), "female");
  it("seeds three lab reports and at least 7 days of BP and glucose", () => {
    expect(seed.filter((e) => e.kind === "lab")).toHaveLength(3);
    expect(seed.filter((e) => e.kind === "vitals").length).toBeGreaterThanOrEqual(14);
  });
  it("gives every panel values, with blood pressure as one row among the vitals", () => {
    const panels = panelSummaries(snapshot, "female");
    expect(panels).toHaveLength(8);
    expect(panels.every((p) => p.measured > 0)).toBe(true);
    expect(panels[0]?.rows.map((r) => r.id)).toEqual(["bp", "heart_rate", "spo2", "bmi", "steps", "sleep"]);
    expect(panels.find((p) => p.group === "iron")?.rows.map((r) => r.id)).toEqual(["tibc", "iron"]);
    expect(panels.find((p) => p.group === "kidney")?.rows.map((r) => r.id)).toContain("calcium");
  });
  it("sends liver, kidney, thyroid and vitamin values to KayaSaiyam AI", () => {
    const text = snapshotSummary(snapshot, "female");
    for (const part of ["SGPT / ALT 52 U/L", "Serum creatinine 1.1 mg/dL", "TSH 5.6 mIU/L", "Vitamin D 25-OH 18.6 ng/mL", "HbA1c 7.4 %", "LDL cholesterol 137 mg/dL"]) {
      expect(text).toContain(part);
    }
  });
  it("keeps a record intact through storage", () => {
    const lab = seed.find((e) => e.kind === "lab");
    const back = lab && entryFromCheckup(checkupFromEntry(lab));
    expect(back).toMatchObject({ ...lab, metrics: expect.arrayContaining(lab?.kind === "lab" ? lab.metrics : []) });
    const vitals = seed.find((e) => e.kind === "vitals");
    expect(vitals && entryFromCheckup(checkupFromEntry(vitals))).toEqual(vitals);
  });
  it("stores a report in MongoDB panels, with unmeasured values left out", () => {
    const checkup = checkupFromEntry({ id: "0b0e6a52-1c6b-4c0e-9a55-2f1d6f1f3b10", kind: "lab", at: "2026-12-23T08:00:00.000Z", title: "Lipids", source: "Read from an uploaded report", via: "pdf_ocr", fileName: "lipids.pdf", metrics: [{ key: "hdl", value: 42 }, { key: "tsh", value: 5.6 }] });
    expect(checkup).toMatchObject({ source: "pdf_ocr", rawFileName: "lipids.pdf", panels: { coreVitals: {}, lipid: { hdl: 42 }, thyroidVitamins: { tsh: 5.6 } } });
    const back = entryFromCheckup(checkup);
    expect(back && ("systolic" in back || "heartRate" in back)).toBe(false);
  });
  it("rejects quinoa and avocado as home food", () => {
    expect(isIndianHomeFood("Quinoa upma with avocado")).toBe(false);
    expect(isIndianHomeFood("2 jowar bhakri with moong dal")).toBe(true);
  });
});

import { compactWindow, pageWindow } from "@/components/craft/PillPagination";
import { checkEdits, editableValues, withEdits } from "@/lib/health/edit";
import type { Entry as EditEntry } from "@/lib/health/types";

describe("correcting a saved value", () => {
  const record: EditEntry = {
    id: "3f2b8c1e-6d4a-4f0b-9a57-0c1d2e3f4a5b",
    kind: "lab",
    at: "2026-12-20T04:00:00.000Z",
    title: "Full body checkup",
    source: "Entered by hand",
    systolic: 134,
    diastolic: 86,
    metrics: [
      { key: "ldl", value: 142 },
      { key: "hdl", value: 44 },
    ],
  };

  it("lists only the values the record holds", () => {
    expect(editableValues(record).map((v) => v.key)).toEqual(["systolic", "diastolic", "ldl", "hdl"]);
  });

  it("changes the edited value and leaves every other value and the date alone", () => {
    const next = withEdits(record, [{ panel: "lipid", key: "ldl", value: 128 }]);
    expect(next).toEqual({ ...record, via: "pdf_ocr", metrics: [{ key: "ldl", value: 128 }, { key: "hdl", value: 44 }] });
  });

  it("refuses a value outside the plausible range", () => {
    expect(checkEdits(record, [{ panel: "coreVitals", key: "systolic", value: 400 }])).toMatch(/between 60 and 260/);
    expect(checkEdits(record, [{ panel: "coreVitals", key: "systolic", value: 128 }])).toBeNull();
  });

  it("refuses a diastolic that is not below the systolic", () => {
    expect(checkEdits(record, [{ panel: "coreVitals", key: "diastolic", value: 140 }])).toBe("Diastolic should be lower than systolic.");
  });

  it("refuses a value the record never held", () => {
    expect(checkEdits(record, [{ panel: "liver", key: "sgpt", value: 30 }])).toBe("That value is not part of this record.");
  });
});

describe("history page numbers", () => {
  it("shows every page when there are few", () => {
    expect(pageWindow(2, 4)).toEqual([1, 2, 3, 4]);
  });
  it("keeps the first, the last and the neighbours of the current page", () => {
    expect(pageWindow(6, 12)).toEqual([1, 0, 5, 6, 7, 0, 12]);
    expect(pageWindow(1, 12)).toEqual([1, 2, 3, 4, 0, 12]);
    expect(pageWindow(12, 12)).toEqual([1, 0, 9, 10, 11, 12]);
  });
});

describe("history page numbers on a phone", () => {
  it("shows the current page and its neighbours, three at most", () => {
    expect(compactWindow(6, 12)).toEqual([5, 6, 7]);
    expect(compactWindow(1, 12)).toEqual([1, 2, 3]);
    expect(compactWindow(12, 12)).toEqual([10, 11, 12]);
  });
  it("shows every page when there are fewer than three", () => {
    expect(compactWindow(2, 2)).toEqual([1, 2]);
  });
});

describe("health profile", () => {
  const base = { ...EMPTY_PROFILE, name: "Asha Rao" };

  it("works out BMI from height and weight, and leaves it out when either is missing", () => {
    expect(bmiOf(170, 70)).toBe(24.2);
    expect(bmiOf(null, 70)).toBeUndefined();
    expect(bmiOf(170, null)).toBeUndefined();
  });

  it("converts between metric and imperial", () => {
    expect(kgToLb(70)).toBe(154.3);
    expect(lbToKg(154.3)).toBe(70);
    expect(cmToFtIn(170)).toEqual({ ft: 5, inch: 7 });
    expect(ftInToCm(5, 7)).toBe(170.2);
  });

  it("shows blood sugar in mg/dL or mmol/L", () => {
    expect(glucoseText(100, "mgdl")).toBe("100");
    expect(glucoseText(100, "mmol")).toBe("5.6");
    expect(glucoseRangeText("70–100", "mmol")).toBe("3.9–5.6");
    expect(glucoseRangeText("70–100", "mgdl")).toBe("70–100");
  });

  it("accepts Other as a sex and the five Indian diets, and rejects anything else", () => {
    expect(profileFieldsSchema.safeParse({ ...base, sex: "other", diet: "jain", bloodGroup: "AB-" }).success).toBe(true);
    expect(profileFieldsSchema.safeParse({ ...base, diet: "vegan" }).success).toBe(true);
    expect(profileFieldsSchema.safeParse({ ...base, diet: "keto" }).success).toBe(false);
    expect(profileFieldsSchema.safeParse({ ...base, bloodGroup: "C+" }).success).toBe(false);
    expect(profileFieldsSchema.safeParse({ ...base, avatar: "https://example.com/a.png" }).success).toBe(false);
  });

  it("reads a stored profile field by field and falls back to default settings", () => {
    const read = profileFromStored({ name: "Asha Rao", age: 54, sex: "other", heightCm: "tall", conditions: ["Hypertension"] });
    expect(read).toMatchObject({ name: "Asha Rao", age: 54, sex: "other", heightCm: null, conditions: ["Hypertension"], diet: null });
    expect(settingsFromStored({ glucoseUnit: "mmol", units: "stone" })).toEqual({ ...DEFAULT_SETTINGS, glucoseUnit: "mmol" });
  });

  it("gives KayaSaiyam AI the age, sex, BMI, conditions, diet and reply style", () => {
    const text = profileContext(
      { ...base, age: 54, sex: "female", heightCm: 160, weightKg: 70, conditions: ["Type 2 Diabetes"], medications: ["Metformin 500 mg"], allergies: ["Peanuts"], diet: "jain" },
      { ...DEFAULT_SETTINGS, aiStyle: "detailed" },
    );
    expect(text).toContain("54 years old, female, BMI 27.3");
    expect(text).toContain("Type 2 Diabetes");
    expect(text).toContain("Metformin 500 mg");
    expect(text).toContain("Peanuts");
    expect(text).toMatch(/Jain: .*no onion, garlic/);
    expect(text).toContain("Reply style: detailed");
    expect(profileContext(base, DEFAULT_SETTINGS)).toContain("Reply style: concise");
  });
});

describe("dietary preference rules and compliance guardrail", () => {
  const base = { ...EMPTY_PROFILE, name: "Asha Rao" };

  it("uses unambiguous UI labels while keeping stored MongoDB values backwards-compatible", () => {
    expect(DIET_LABEL.vegetarian).toBe("Vegetarian (No eggs)");
    expect(DIET_LABEL.eggetarian).toBe("Eggetarian");
    expect(DIET_LABEL.vegan).toBe("Vegan");
    expect(DIET_LABEL.non_vegetarian).toBe("Non-Vegetarian");
    expect(DIET_LABEL.jain).toBe("Jain");
    for (const stored of ["vegetarian", "eggetarian", "non_vegetarian", "vegan", "jain"] as const) {
      expect(profileFromStored({ name: "Asha", diet: stored }).diet).toBe(stored);
    }
    expect(profileFromStored({ name: "Asha" }).diet).toBeNull();
  });

  it("injects explicit Indian dietary rules for every preference and unset profiles", () => {
    const veg = profileContext({ ...base, diet: "vegetarian" }, DEFAULT_SETTINGS);
    expect(veg).toContain("Indian Lacto-Vegetarian");
    expect(veg).toMatch(/STRICTLY FORBID eggs in all forms/i);
    expect(veg).toMatch(/omelette/i);
    expect(veg).toMatch(/egg bhurji/i);
    expect(veg).toMatch(/gelatin/i);
    expect(veg).toMatch(/bone broth/i);
    expect(veg).toMatch(/paneer.*dal.*soya chunks/i);

    const egg = profileContext({ ...base, diet: "eggetarian" }, DEFAULT_SETTINGS);
    expect(egg).toContain(DIET_RULE.eggetarian);
    expect(egg).toMatch(/eggs are allowed/i);
    expect(egg).toMatch(/STRICTLY FORBID meat, poultry, fish, and seafood/i);

    const vegan = profileContext({ ...base, diet: "vegan" }, DEFAULT_SETTINGS);
    expect(vegan).toContain(DIET_RULE.vegan);
    expect(vegan).toMatch(/dairy/i);
    expect(vegan).toMatch(/honey/i);

    const jain = profileContext({ ...base, diet: "jain" }, DEFAULT_SETTINGS);
    expect(jain).toContain(DIET_RULE.jain);
    expect(jain).toMatch(/no onion, garlic, potato, carrot, radish, beetroot/i);

    const nonVeg = profileContext({ ...base, diet: "non_vegetarian" }, DEFAULT_SETTINGS);
    expect(nonVeg).toContain(DIET_RULE.non_vegetarian);

    const unset = profileContext({ ...base, diet: null }, DEFAULT_SETTINGS);
    expect(unset).toContain(UNSET_DIET_RULE);
    expect(unset).toMatch(/STRICTLY FORBID eggs/i);
    expect(unset).toMatch(/Profile\/Settings/i);
  });

  it("applies the stricter restriction when a user mentions one in chat", () => {
    expect(detectChatDiets(["Can I eat eggs for breakfast?"])).toEqual([]);
    expect(detectChatDiets(["I am not vegetarian"])).toEqual([]);
    expect(detectChatDiets(["Suggest a non-vegetarian dinner"])).toEqual([]);
    expect(detectChatDiets(["I am vegetarian now, please give protein ideas"])).toEqual(["vegetarian"]);
    expect(detectChatDiets(["Please make it vegan, plant-based only"])).toEqual(["vegan"]);
    expect(detectChatDiets(["I follow a Jain diet, no onion or garlic"])).toEqual(["jain"]);
    expect(detectChatDiets(["I don't eat meat or fish"])).toEqual(["eggetarian"]);

    expect(resolveEffectiveDiets("non_vegetarian", ["vegetarian"])).toEqual(["vegetarian"]);
    expect(resolveEffectiveDiets("eggetarian", ["vegetarian"])).toEqual(["vegetarian"]);
    expect(resolveEffectiveDiets("vegetarian", ["non_vegetarian"])).toEqual(["vegetarian"]);
    expect(resolveEffectiveDiets("jain", ["vegan"]).sort()).toEqual(["jain", "vegan"]);

    const overridden = profileContext({ ...base, diet: "non_vegetarian" }, DEFAULT_SETTINGS, ["vegetarian"]);
    expect(overridden).toMatch(/STRICTLY FORBID eggs in all forms/i);
  });

  it("catches egg and meat suggestions for Vegetarian users while allowing safe items and negations", () => {
    expect(checkDietaryCompliance("Try 2 boiled eggs or an omelette for breakfast.", ["vegetarian"])).toEqual({
      ok: false,
      violations: expect.arrayContaining(["egg", "omelette"]),
    });
    expect(checkDietaryCompliance("Add grilled chicken, salmon, or prawns to your lunch.", ["vegetarian"])).toEqual({
      ok: false,
      violations: expect.arrayContaining(["chicken", "salmon", "prawn"]),
    });
    expect(checkDietaryCompliance("Have egg bhurji with roti.", ["vegetarian"]).ok).toBe(false);
    expect(checkDietaryCompliance("Try mutton, tuna, bacon, or bone broth.", ["vegetarian"]).ok).toBe(false);

    // Negations and eggless dishes must pass cleanly.
    expect(checkDietaryCompliance("Since you are vegetarian, avoid eggs and chicken. Try paneer bhurji and dal instead.", ["vegetarian"])).toEqual({
      ok: true,
      violations: [],
    });
    expect(checkDietaryCompliance("Make an eggless moong dal chilla with curd and sprouts.", ["vegetarian"])).toEqual({
      ok: true,
      violations: [],
    });
    expect(checkDietaryCompliance("No eggs, meat, or fish. Have rajma, chole, or soya chunks.", ["vegetarian"])).toEqual({
      ok: true,
      violations: [],
    });
    expect(checkDietaryCompliance("Replace eggs with paneer and besan chilla.", ["vegetarian"])).toEqual({
      ok: true,
      violations: [],
    });
    expect(checkDietaryCompliance("Try egg-free pancakes or roasted chana.", ["vegetarian"])).toEqual({
      ok: true,
      violations: [],
    });
    // Word-boundary safety: chickpea/eggplant/veggies must never be flagged.
    expect(checkDietaryCompliance("Have roasted chickpeas, brinjal eggplant sabzi, and veggies.", ["vegetarian"])).toEqual({
      ok: true,
      violations: [],
    });
    // Clause pivot safety: negation before a pivot must not hide a later recommendation.
    expect(checkDietaryCompliance("No eggs or fish, just try grilled chicken.", ["vegetarian"])).toEqual({
      ok: false,
      violations: ["chicken"],
    });
    expect(checkDietaryCompliance("Replace white rice with boiled eggs.", ["vegetarian"])).toEqual({
      ok: false,
      violations: ["egg"],
    });
  });

  it("enforces diet-specific rules for Eggetarian, Vegan, Jain, Non-Vegetarian and unset", () => {
    // Eggs pass for Eggetarian and Non-Vegetarian, meat fails for Eggetarian.
    expect(checkDietaryCompliance("Have 2 boiled eggs or an omelette with toast.", ["eggetarian"]).ok).toBe(true);
    expect(checkDietaryCompliance("Try grilled chicken or fish curry.", ["eggetarian"]).ok).toBe(false);
    expect(checkDietaryCompliance("Have boiled eggs, grilled chicken, or fish curry.", ["non_vegetarian"]).ok).toBe(true);

    // Vegan forbids dairy and honey, allows plant-based alternatives.
    expect(checkDietaryCompliance("Add paneer, curd, ghee, or honey.", ["vegan"])).toEqual({
      ok: false,
      violations: expect.arrayContaining(["paneer", "curd", "ghee", "honey"]),
    });
    expect(checkDietaryCompliance("Have tofu, dal, soy milk, and peanut butter with roti.", ["vegan"])).toEqual({
      ok: true,
      violations: [],
    });

    // Jain forbids root vegetables in addition to eggs and meat.
    expect(checkDietaryCompliance("Cook dal with onion, garlic, and potato.", ["jain"])).toEqual({
      ok: false,
      violations: expect.arrayContaining(["onion", "garlic", "potato"]),
    });
    expect(checkDietaryCompliance("Have moong dal with paneer and cucumber salad.", ["jain"])).toEqual({
      ok: true,
      violations: [],
    });

    // Unset preference defaults to Vegetarian compliance.
    expect(checkDietaryCompliance("Try an omelette for breakfast.", []).ok).toBe(false);
    expect(checkDietaryCompliance("Try moong dal chilla with curd.", []).ok).toBe(true);

    // Corrective retry prompt names the violations and format instructions.
    const retry = buildDietaryCorrectionPrompt(["vegetarian"], ["egg", "omelette"], "chat");
    expect(retry).toContain("egg, omelette");
    expect(retry).toMatch(/Vegetarian/i);
    expect(retry).toMatch(/paneer/i);
    expect(buildDietaryCorrectionPrompt(["vegan"], ["paneer"], "json")).toMatch(/JSON schema/i);
  });
});

describe("sign-up verification link", () => {
  it("waits 60 seconds before resending a link", () => {
    expect(RESEND_WAIT_SECONDS).toBe(60);
    expect(countdownText(60)).toBe("1:00");
    expect(countdownText(9)).toBe("0:09");
    expect(countdownText(-1)).toBe("0:00");
  });
  it("asks unconfirmed users to open their link", () => {
    expect(authMessage("Email not confirmed")).toContain("verification link");
  });
  it("explains resend limits", () => {
    expect(authMessage("Email rate limit exceeded")).toContain("Wait a minute");
  });
});

describe("KayaSaiyam AI conversation", () => {
  const turns: ChatTurn[] = Array.from({ length: 20 }, (_, i) => ({ role: i % 2 === 0 ? "user" : "assistant", content: `message ${i + 1}` }));

  it("sends the last 12 messages with a new question, oldest first", () => {
    const sent = recentTurns(turns);
    expect(sent).toHaveLength(12);
    expect(sent[0]).toEqual({ role: "user", content: "message 9" });
    expect(sent[11]).toEqual({ role: "assistant", content: "message 20" });
  });

  it("sends a short conversation whole and drops empty messages", () => {
    expect(recentTurns(turns.slice(0, 4))).toEqual(turns.slice(0, 4));
    expect(recentTurns([{ role: "user", content: "  " }, { role: "user", content: "hello" }])).toEqual([{ role: "user", content: "hello" }]);
  });

  it("reports a request that threw as a failure with its own message, never as a reply", () => {
    expect(thrownFailure(new Error("Failed to fetch"))).toEqual({ ok: false, reason: "upstream", detail: "Failed to fetch" });
    expect(thrownFailure(new Error("Unauthorized: no token")).reason).toBe("signed_out");
  });
});

describe("smartwatch values from Google Health", () => {
  const civil = (day: number) => ({ date: { year: 2026, month: 12, day } });
  const hr = (time: string, day: number, bpm: string) => ({ heartRate: { sampleTime: { physicalTime: time, utcOffset: "19800s", civilTime: civil(day) }, beatsPerMinute: bpm } });
  const steps = (start: string, end: string, day: number, count: string) => ({ steps: { interval: { startTime: start, endTime: end, civilStartTime: civil(day) }, count } });

  it("keeps the latest heart rate of each day", () => {
    const fold: WatchFold = new Map();
    addWatchPoints(fold, "heartRate", [hr("2026-12-23T04:00:00Z", 23, "64"), hr("2026-12-23T15:00:00Z", 23, "81"), hr("2026-12-23T09:00:00Z", 23, "70"), hr("2026-12-24T03:00:00Z", 24, "66")]);
    expect(watchDays(fold).map((d) => [d.date, d.heartRate])).toEqual([["2026-12-24", 66], ["2026-12-23", 81]]);
  });
  const total = (day: number, countSum?: string | number) => ({ civilStartTime: civil(day), civilEndTime: civil(day + 1), ...(countSum === undefined ? {} : { steps: { countSum } }) });
  const noon = () => Date.parse("2026-12-24T06:30:00Z");

  it("takes each day's steps from Google's daily total and never adds raw intervals together", () => {
    const fold: WatchFold = new Map();
    // Raw intervals overlap between a phone and a watch, so they are not counted at all.
    expect(addWatchPoints(fold, "steps", [steps("2026-12-23T04:00:00Z", "2026-12-23T04:01:00Z", 23, "120"), steps("2026-12-23T04:00:00Z", "2026-12-23T04:01:00Z", 23, "120")])).toBe(0);
    expect(addStepTotals(fold, [total(23, "8432"), total(24, 3120)], noon)).toBe(2);
    expect(watchDays(fold).map((d) => [d.date, d.steps])).toEqual([["2026-12-24", 3120], ["2026-12-23", 8432]]);
  });
  it("replaces a day's step total on a repeat read instead of adding to it", () => {
    const fold: WatchFold = new Map();
    addStepTotals(fold, [total(24, "3120")], noon);
    addStepTotals(fold, [total(24, "3120")], noon);
    addStepTotals(fold, [total(24, "3475")], noon);
    expect(watchDays(fold).map((d) => d.steps)).toEqual([3475]);
  });
  it("leaves a day without steps when Google sends no total, a zero or something unreadable", () => {
    const fold: WatchFold = new Map();
    expect(addStepTotals(fold, [total(22), total(23, "0"), total(24, "many"), { steps: { countSum: "500" } }, null], noon)).toBe(0);
    expect(addStepTotals(fold, undefined, noon)).toBe(0);
    expect(watchDays(fold)).toEqual([]);
  });
  it("also reads the day from start.date, and keeps the time of a real reading over the daily total's stand-in", () => {
    const fold: WatchFold = new Map();
    addStepTotals(fold, [{ start: civil(24), steps: { countSum: "900" } }], noon);
    expect(watchDays(fold)).toEqual([{ date: "2026-12-24", at: "2026-12-24T06:30:00.000Z", steps: 900 }]);
    addWatchPoints(fold, "heartRate", [hr("2026-12-24T03:00:00Z", 24, "66")]);
    expect(watchDays(fold)).toEqual([{ date: "2026-12-24", at: "2026-12-24T03:00:00.000Z", heartRate: 66, steps: 900 }]);
  });
  it("asks for seven of the wearer's own days, from six days ago at midnight to tomorrow at midnight", () => {
    const window = watchWindow("2027-01-02");
    expect(window.days).toEqual(["2026-12-27", "2026-12-28", "2026-12-29", "2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(rollUpBody(window, 90)).toEqual({
      range: {
        start: { date: { year: 2026, month: 12, day: 27 }, time: { hours: 0, minutes: 0, seconds: 0 } },
        end: { date: { year: 2027, month: 1, day: 3 }, time: { hours: 0, minutes: 0, seconds: 0 } },
      },
      windowSizeDays: 1,
      pageSize: 90,
    });
    expect(rollUpBody(window, 90, "next")).toMatchObject({ pageToken: "next" });
    expect(civilFilter("sleep.interval.civil_end_time", window)).toBe('sleep.interval.civil_end_time >= "2026-12-27" AND sleep.interval.civil_end_time < "2027-01-03"');
  });
  it("uses the device's date, not the UTC date, when the two differ around midnight", () => {
    // 20:00 UTC on the 23rd is already 01:30 on the 24th in India.
    const now = new Date("2026-12-23T20:00:00Z");
    expect(wearerClock({ today: "2026-12-24", offsetMinutes: 330 }, now)).toEqual({ today: "2026-12-24", offsetMinutes: 330 });
    expect(wearerClock(undefined, now)).toEqual({ today: "2026-12-23", offsetMinutes: 0 });
    // A date that is not today anywhere is not trusted.
    expect(wearerClock({ today: "2026-12-30", offsetMinutes: 330 }, now)).toEqual({ today: "2026-12-23", offsetMinutes: 0 });
    expect(localDay(new Date(2026, 11, 4, 0, 5))).toBe("2026-12-04");
    // A past day with only a daily total is dated at the end of that day on the wearer's clock; today is dated now.
    expect(new Date(dayStamp("2026-12-22", { today: "2026-12-24", offsetMinutes: 330 }, now)).toISOString()).toBe("2026-12-22T18:29:59.000Z");
    expect(dayStamp("2026-12-24", { today: "2026-12-24", offsetMinutes: 330 }, now)).toBe(now.getTime());
  });
  it("stores only the days inside the window", () => {
    const fold: WatchFold = new Map();
    addWatchPoints(fold, "heartRate", [hr("2026-12-10T04:00:00Z", 10, "64"), hr("2026-12-24T03:00:00Z", 24, "66")]);
    expect(watchDays(fold, watchWindow("2026-12-24").days).map((d) => d.date)).toEqual(["2026-12-24"]);
  });
  it("writes each watch value over the stored one, removes one that is gone and keeps one whose read failed", () => {
    const day = { date: "2026-12-24", at: "2026-12-24T03:00:00.000Z", heartRate: 66, steps: 3475 };
    expect(watchDayWrite(day)).toEqual({
      set: { "panels.coreVitals.heartRate": 66, "panels.coreVitals.steps": 3475 },
      unset: { "panels.coreVitals.spo2": "", "panels.coreVitals.sleepMinutes": "" },
    });
    expect(watchDayWrite({ date: "2026-12-24", at: day.at, heartRate: 66 }, ["steps"]).unset).toEqual({ "panels.coreVitals.spo2": "", "panels.coreVitals.sleepMinutes": "" });
  });
  it("reads sleep as minutes asleep, on the day the night ended", () => {
    const fold: WatchFold = new Map();
    addWatchPoints(fold, "sleep", [{ sleep: { interval: { startTime: "2026-12-22T17:30:00Z", endTime: "2026-12-23T01:30:00Z", civilEndTime: civil(23) }, summary: { minutesAsleep: "432" } } }]);
    expect(watchDays(fold)).toEqual([{ date: "2026-12-23", at: "2026-12-23T01:30:00.000Z", sleepMinutes: 432 }]);
    expect(sleepText(432)).toBe("7 h 12 min");
  });
  it("falls back to the time and its offset when Google sends no civil date", () => {
    const fold: WatchFold = new Map();
    addWatchPoints(fold, "spo2", [{ oxygenSaturation: { sampleTime: { physicalTime: "2026-12-23T20:00:00Z", utcOffset: "19800s" }, percentage: 96.6 } }]);
    expect(watchDays(fold)).toEqual([{ date: "2026-12-24", at: "2026-12-23T20:00:00.000Z", spo2: 97 }]);
  });
  it("leaves a missing or implausible value out instead of storing 0", () => {
    const fold: WatchFold = new Map();
    expect(addWatchPoints(fold, "heartRate", [hr("2026-12-23T04:00:00Z", 23, "0"), { heartRate: {} }, null])).toBe(0);
    expect(addWatchPoints(fold, "steps", undefined)).toBe(0);
    expect(watchDays(fold)).toEqual([]);
  });
  it("stores a watch day as a record that reads back with the same values", () => {
    const day = { date: "2026-12-24", at: "2026-12-24T10:00:00.000Z", heartRate: 72, steps: 8432, sleepMinutes: 432 };
    const entry = entryFromCheckup(checkupFromWatchDay("3f2b8c1e-5a4d-5e6f-8a7b-9c0d1e2f3a4b", day, "Google Health"));
    expect(entry).toMatchObject({ kind: "vitals", via: "watch", heartRate: 72, steps: 8432, sleepMinutes: 432, note: "Google Health" });
    expect(entry && "spo2" in entry).toBe(false);
    expect(entry && checkupFromEntry(entry).source).toBe("watch");
  });
  it("shows steps and sleep on the vitals panel without counting them as in or out of range", () => {
    const sample = sampleWatchWeek(new Date("2026-12-24T10:00:00Z"));
    expect(sample).toHaveLength(7);
    const entries = sample.flatMap((d, i) => entryFromCheckup(checkupFromWatchDay(`3f2b8c1e-5a4d-5e6f-8a7b-9c0d1e2f3a4${i}`, d, "Sample watch data")) ?? []);
    const snap = buildSnapshot(entries, new Date("2026-12-24T12:00:00Z").getTime());
    const vitals = panelSummaries(snap).find((p) => p.group === "vitals");
    expect(vitals?.measured).toBe(2);
    expect(vitals?.rows.find((r) => r.id === "steps")).toMatchObject({ value: "8432" });
    expect(vitals?.rows.find((r) => r.id === "steps")?.zone).toBeUndefined();
    expect(snapshotSummary(snap)).toContain("Daily steps 8432 steps; Sleep 7.2 h");
  });
});

describe("upload safety check", () => {
  it("allows only JPG, PNG, WebP and PDF up to 20 MB", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp", "application/pdf"]) expect(fileProblem({ type, size: 1000 })).toBeNull();
    for (const type of ["image/gif", "image/heic", "video/mp4", "application/zip", ""]) expect(fileProblem({ type, size: 1000 })).not.toBeNull();
    expect(fileProblem({ type: "image/jpeg", size: 20 * 1024 * 1024 + 1 })).toMatch(/20 MB/);
    expect(fileProblem({ type: "image/jpeg", size: 0 })).not.toBeNull();
  });

  it("reads a file's real type from its first bytes", () => {
    expect(sniffType(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(sniffType(Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))).toBe("image/png");
    expect(sniffType(Uint8Array.from([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
    expect(sniffType(new TextEncoder().encode("%PDF-1.7"))).toBe("application/pdf");
    expect(sniffType(new TextEncoder().encode("MZ this is a program"))).toBeNull();
  });

  it("a lab report scan accepts only a lab report", () => {
    expect(verdict("lab", { safe: true, seen: "lab_report" })).toMatchObject({ allowed: true, documentType: "lab_report" });
    for (const seen of SEEN.filter((s) => s !== "lab_report")) expect(verdict("lab", { safe: true, seen }).allowed).toBe(false);
    expect(verdict("lab", { safe: true, seen: "irrelevant" }).message).toBe(
      "Upload rejected: Please upload a clear, valid medical lab report. Inappropriate or unrelated images are not allowed.",
    );
  });

  it("a prescription scan accepts only prescriptions, doctor's notes and medicine packaging", () => {
    const accepted = SEEN.filter((seen) => verdict("prescription", { safe: true, seen }).allowed);
    expect(accepted).toEqual(["prescription", "doctor_note", "medicine_packaging"]);
  });

  it("KayaSaiyam AI also accepts device readings, watch screens and nutrition labels, and nothing unrelated", () => {
    const accepted = SEEN.filter((seen) => verdict("kaya", { safe: true, seen }).allowed);
    expect(accepted).toEqual(["lab_report", "prescription", "doctor_note", "medicine_packaging", "device_reading", "health_app_screen", "nutrition_label"]);
    for (const seen of ["person_photo", "blank_or_unreadable", "irrelevant", "unsafe"] as const) expect(verdict("kaya", { safe: true, seen }).allowed).toBe(false);
  });

  it("refuses anything unsafe, whatever else it shows", () => {
    for (const purpose of ["lab", "prescription", "kaya"] as const) {
      expect(verdict(purpose, { safe: false, seen: "lab_report" })).toMatchObject({ allowed: false, documentType: "unsafe" });
      expect(verdict(purpose, { safe: true, seen: "unsafe" })).toMatchObject({ allowed: false, documentType: "unsafe" });
    }
  });

  it("points to the other record type when a report and a prescription are mixed up", () => {
    expect(verdict("lab", { safe: true, seen: "prescription" }).message).toMatch(/Switch the record type to Prescription/);
    expect(verdict("prescription", { safe: true, seen: "lab_report" }).message).toMatch(/Switch the record type to Lab report/);
  });
});

describe("profile photo check", () => {
  it("keeps any safe photo, whatever it shows", () => {
    expect(photoAllowed({ safe: true, category: "none" })).toBe(true);
  });

  it("refuses nudity, sexual imagery, graphic violence, self-harm and hate symbols", () => {
    expect([...PHOTO_UNSAFE]).toEqual(["nudity", "sexual", "violence", "self_harm", "hate"]);
    for (const category of PHOTO_UNSAFE) {
      expect(photoAllowed({ safe: false, category })).toBe(false);
      expect(photoAllowed({ safe: true, category })).toBe(false);
    }
    expect(photoAllowed({ safe: false, category: "none" })).toBe(false);
    expect(PHOTO_CATEGORIES).toHaveLength(6);
  });

  it("takes JPG, PNG and WebP images only", () => {
    for (const type of ["image/jpeg", "image/png", "image/webp"]) expect(photoProblem({ type, size: 4_000_000 })).toBeNull();
    for (const type of ["application/pdf", "image/gif", "image/heic", "video/mp4", ""]) expect(photoProblem({ type, size: 1000 })).not.toBeNull();
    expect(photoProblem({ type: "image/jpeg", size: 0 })).not.toBeNull();
  });

  it("uses the owner's refusal wording", () => {
    expect(PHOTO_REFUSAL).toBe("Upload rejected: Please choose a safe, appropriate profile photo.");
  });
});

describe("Vitals Trends ranges and filters", () => {
  const now = new Date(2026, 11, 24, 15, 30).getTime();
  const day = 86_400_000;
  const at = (daysAgo: number) => new Date(now - daysAgo * day).toISOString();

  it("offers 24H, 7D, 14D, 30D, 3M, 6M, 1Y and All", () => {
    expect(RANGE_KEYS.map((k) => RANGE_LABEL[k])).toEqual(["24H", "7D", "14D", "30D", "3M", "6M", "1Y", "All"]);
  });

  it("covers the whole requested period", () => {
    expect(rangeWindow("24h", now)).toEqual({ start: now - day, end: now });
    const week = rangeWindow("7d", now);
    expect(new Date(week.start)).toEqual(new Date(2026, 11, 18));
    expect(new Date(week.end).getDate()).toBe(24);
    expect(new Date(rangeWindow("3m", now).start)).toEqual(new Date(2026, 8, 24));
    expect(new Date(rangeWindow("1y", now).start)).toEqual(new Date(2025, 11, 24));
    const earliest = new Date(2023, 2, 5, 9).getTime();
    expect(new Date(rangeWindow("all", now, { earliest }).start)).toEqual(new Date(2023, 2, 5));
    const custom = rangeWindow("custom", now, { from: "2026-11-01", to: "2026-11-30" });
    expect(new Date(custom.start)).toEqual(new Date(2026, 10, 1));
    expect(new Date(custom.end).getDate()).toBe(30);
  });

  it("validates a custom range", () => {
    expect(customRangeProblem("2026-11-01", "2026-11-30", now)).toBeNull();
    expect(customRangeProblem("2026-12-24", "2026-12-24", now)).toBeNull();
    expect(customRangeProblem("", "2026-11-30", now)).toMatch(/both/);
    expect(customRangeProblem("2026-11-30", "2026-11-01", now)).toMatch(/on or before/);
    expect(customRangeProblem("2026-12-01", "2026-12-25", now)).toMatch(/future/);
    expect(customRangeProblem("2026-02-31", "2026-03-01", now)).toMatch(/both/);
  });

  it("labels hours for 24H, days for 7D to 3M and months for 6M and longer", () => {
    expect(tickFormat("24h", rangeWindow("24h", now))).toBe("HH:mm");
    for (const key of ["7d", "14d", "30d", "3m"] as const) expect(tickFormat(key, rangeWindow(key, now))).toBe("MMM d");
    for (const key of ["6m", "1y"] as const) expect(tickFormat(key, rangeWindow(key, now))).toBe("MMM yyyy");
    expect(tickFormat("all", rangeWindow("all", now, { earliest: now - 800 * day }))).toBe("MMM yyyy");
  });

  it("never puts more labels on the axis than fit, on any range", () => {
    for (const key of RANGE_KEYS) {
      const window = rangeWindow(key, now, { earliest: now - 1200 * day });
      for (const max of [4, 7]) {
        const ticks = axisTicks(window, tickFormat(key, window), max);
        expect(ticks.length).toBeGreaterThanOrEqual(2);
        expect(ticks.length).toBeLessThanOrEqual(max);
        expect(ticks.every((t) => t >= window.start && t <= window.end)).toBe(true);
        expect([...ticks].sort((a, b) => a - b)).toEqual(ticks);
      }
    }
  });

  const entries: Entry[] = [
    { id: "m1", kind: "vitals", at: at(1), systolic: 150, diastolic: 95, glucose: 96, glucoseType: "fasting" },
    { id: "w1", kind: "vitals", at: at(2), heartRate: 72, spo2: 98, steps: 8200, sleepMinutes: 420, via: "watch" },
    { id: "l1", kind: "lab", at: at(40), title: "Checkup", source: "Lab", via: "pdf_ocr", systolic: 128, diastolic: 82, metrics: [{ key: "fasting_glucose", value: 131 }] },
    { id: "h1", kind: "lab", at: at(400), title: "Typed", source: "Entered by hand", via: "manual", systolic: 118, diastolic: 76, metrics: [] },
  ];
  const readings = trendReadings(entries);

  it("reads values from logged vitals, watch days and reports, each with its source", () => {
    expect(readings.filter((r) => r.metric === "bp").map((r) => [r.entryId, r.source, r.zone])).toEqual([
      ["h1", "manual", "normal"],
      ["l1", "lab", "borderline"],
      ["m1", "manual", "danger"],
    ]);
    expect(readings.find((r) => r.entryId === "l1" && r.metric === "glucose")).toMatchObject({ value: 131, glucoseType: "fasting", zone: "danger", source: "lab" });
    expect(readings.find((r) => r.metric === "sleep")).toMatchObject({ value: 7, source: "watch" });
    expect(readings.find((r) => r.metric === "steps")?.zone).toBeUndefined();
  });

  it("returns every reading in the requested period, however long", () => {
    const ids = (key: RangeKey) => [...new Set(filterReadings(readings, NO_FILTERS, rangeWindow(key, now, { earliest: readings[0]?.t })).map((r) => r.entryId))];
    expect(ids("7d")).toEqual(["w1", "m1"]);
    expect(ids("3m")).toEqual(["l1", "w1", "m1"]);
    expect(ids("all")).toEqual(["h1", "l1", "w1", "m1"]);
  });

  it("filters by metric, data source and status", () => {
    const all = rangeWindow("all", now, { earliest: readings[0]?.t });
    const pick = (f: Partial<TrendFilters>) => filterReadings(readings, { ...NO_FILTERS, ...f }, all);
    expect(pick({ metrics: ["bp"] }).every((r) => r.metric === "bp")).toBe(true);
    expect([...new Set(pick({ source: "watch" }).map((r) => r.entryId))]).toEqual(["w1"]);
    expect([...new Set(pick({ source: "lab" }).map((r) => r.entryId))]).toEqual(["l1"]);
    expect(pick({ status: "danger" }).map((r) => [r.entryId, r.metric])).toEqual([["l1", "glucose"], ["m1", "bp"]]);
    // Steps and sleep have no band, so a status filter leaves them out.
    expect(pick({ status: "normal" }).some((r) => r.metric === "steps" || r.metric === "sleep")).toBe(false);
  });

  it("counts active filters and toggles metric chips", () => {
    expect(activeFilterCount(NO_FILTERS)).toBe(0);
    expect(activeFilterCount({ metrics: ["bp", "glucose"], source: "watch", status: "danger" })).toBe(3);
    expect(selectedFilterCount(NO_FILTERS)).toBe(0);
    expect(selectedFilterCount({ metrics: ["bp", "heartRate"], source: "all", status: "all" })).toBe(2);
    expect(selectedFilterCount({ metrics: ["bp", "glucose"], source: "watch", status: "danger" })).toBe(4);
    expect(toggleMetric([], "bp")).toEqual(["bp"]);
    expect(toggleMetric(["bp"], "sleep")).toEqual(["bp", "sleep"]);
    expect(toggleMetric(["bp"], "bp")).toEqual([]);
  });

  it("maps 100% of existing trend metrics into categorized filter groups with no duplicates", () => {
    const mapped = TREND_METRIC_CATEGORIES.flatMap((c) => c.metrics);
    expect(new Set(mapped).size).toBe(mapped.length);
    expect([...mapped].sort()).toEqual([...TREND_METRICS].sort());
  });

  it("supports category parent toggle and indeterminate state while keeping Overall fallback", () => {
    const cardio = TREND_METRIC_CATEGORIES.find((c) => c.id === "cardiovascular")!.metrics;
    const body = TREND_METRIC_CATEGORIES.find((c) => c.id === "body_activity")!.metrics;

    expect(categorySelectionState([], cardio)).toBe("none");
    expect(categorySelectionState(["bp"], cardio)).toBe("some");
    expect(categorySelectionState(["bp", "heartRate", "spo2"], cardio)).toBe("all");

    // Selecting a category checks all metrics in it; clicking again clears back to Overall ([]).
    expect(toggleCategory([], cardio)).toEqual(["bp", "heartRate", "spo2"]);
    expect(toggleCategory(["bp"], cardio)).toEqual(["bp", "heartRate", "spo2"]);
    expect(toggleCategory(["bp", "heartRate", "spo2"], cardio)).toEqual([]);

    // Selecting across categories preserves the other category; selecting all 6 returns to Overall ([]).
    const withBody = toggleCategory(["glucose"], body);
    expect(withBody).toEqual(["glucose", "steps", "sleep"]);
    expect(toggleCategory(withBody, cardio)).toEqual([]);
  });

  it("computes Overall Health Points from real readings independently of selected metric overlays", () => {
    const allWindow = rangeWindow("all", now, { earliest: readings[0]?.t });
    const baseline = overallHealthSeries(readings, { source: "all" }, allWindow);
    expect(baseline.length).toBeGreaterThan(0);
    expect(baseline.every((p) => p.score >= 0 && p.score <= 100)).toBe(true);

    // Watch-only filter narrows the health curve to watch readings only.
    const watchOnly = overallHealthSeries(readings, { source: "watch" }, allWindow);
    expect(watchOnly.length).toBeGreaterThan(0);
    expect(watchOnly.length).toBeLessThanOrEqual(baseline.length);

    // Empty window yields no fabricated points.
    const emptyWindow = rangeWindow("custom", now, { from: "2020-01-01", to: "2020-01-02" });
    expect(overallHealthSeries(readings, { source: "all" }, emptyWindow)).toEqual([]);

    // Individual scoring honors clinical bands.
    const normalBp = readingHealthScore({ entryId: "a", metric: "bp", t: now, value: 118, source: "manual", zone: "normal" });
    const dangerBp = readingHealthScore({ entryId: "b", metric: "bp", t: now, value: 155, source: "manual", zone: "danger" });
    expect(healthScoreZone(normalBp)).toBe("normal");
    expect(healthScoreZone(dangerBp)).toBe("danger");
    expect(normalBp).toBeGreaterThan(dangerBp);
  });

  it("builds Vitals Trends KayaSaiyam AI insight payloads and handles empty ranges cleanly", () => {
    const allWindow = rangeWindow("all", now, { earliest: readings[0]?.t });
    const healthPoints = overallHealthSeries(readings, { source: "all" }, allWindow);

    // Default Overall Health Points view.
    const overall = buildTrendInsightPayload([], readings, healthPoints, "all time");
    expect(overall).not.toBeNull();
    expect(overall?.eyebrowMetric).toBe("Overall Health Points");
    expect(overall?.latestReading).toMatch(/\/100$/);
    expect(overall?.seriesSummary).toContain("Overall Health Points");

    // Specific metric view (Blood pressure).
    const bpPayload = buildTrendInsightPayload(["bp"], readings, healthPoints, "all time");
    expect(bpPayload).not.toBeNull();
    expect(bpPayload?.eyebrowMetric).toBe("Blood pressure");
    expect(bpPayload?.seriesSummary).toContain("Blood pressure");
    expect(bpPayload?.seriesSummary).toMatch(/direction (rising|falling|stable)/);
    expect(bpPayload?.seriesSummary).toContain("bands:");

    // Empty range returns null so no wasted AI call is triggered.
    expect(buildTrendInsightPayload(["bp"], [], [], "the last 7 days")).toBeNull();
    expect(buildTrendInsightPayload([], [], [], "the last 7 days")).toBeNull();

    // Diet compliance check catches forbidden items in insight text for Vegetarian users.
    const badInsight = [
      "Your blood pressure averaged 138/88 mmHg.",
      "Swap breakfast toast for boiled eggs.",
      "Readings are rising slightly.",
      "Add grilled chicken or an omelette for protein.",
    ].join("\n");
    expect(checkDietaryCompliance(badInsight, ["vegetarian"])).toEqual({
      ok: false,
      violations: expect.arrayContaining(["egg", "chicken", "omelette"]),
    });
    const safeInsight = [
      "Your blood pressure averaged 138/88 mmHg.",
      "Focus on moong dal chilla and evening walks.",
      "Readings are rising slightly.",
      "Try paneer, sprouts, dal, and low-salt sabzi with curd instead.",
    ].join("\n");
    expect(checkDietaryCompliance(safeInsight, ["vegetarian"]).ok).toBe(true);
  });

  it("withholds overall health score until a blood report is entered (never BMI-only)", () => {
    // 1. Empty profile -> N/A (never 0% High).
    const emptySnap = buildSnapshot([], now, "female");
    const emptyPanels = panelSummaries(emptySnap, "female");
    expect(computeHealthScore(emptyPanels, emptySnap, [])).toMatchObject({
      score: null,
      zone: null,
      hasBloodReport: false,
      bmiOnly: false,
      label: "No data yet",
    });

    // 2. BMI-only profiles after onboarding -> N/A, never a BMI-based percentage.
    for (const bmi of [22, 26.5, 33]) {
      const entries: Entry[] = [{ id: "bmi-1", kind: "vitals", at: new Date(now).toISOString(), bmi }];
      const snap = buildSnapshot(entries, now, "male");
      expect(computeHealthScore(panelSummaries(snap, "male"), snap, entries)).toMatchObject({
        score: null,
        zone: null,
        hasBloodReport: false,
        bmiOnly: true,
        label: "Add report",
      });
    }
    expect(bmiBaselineScore(22).zone).toBe("normal");

    // 3. Home vitals without a blood report -> still withheld until a blood report is entered.
    const vitalsOnly: Entry[] = [
      { id: "v-1", kind: "vitals", at: new Date(now).toISOString(), systolic: 118, diastolic: 76, spo2: 98, bmi: 26.5 },
    ];
    const vitalsSnap = buildSnapshot(vitalsOnly, now, "male");
    expect(computeHealthScore(panelSummaries(vitalsSnap, "male"), vitalsSnap, vitalsOnly)).toMatchObject({
      score: null,
      zone: null,
      hasBloodReport: false,
      bmiOnly: false,
      label: "Add report",
    });

    // 4. Once a blood report is entered -> weighted score (Normal 100, Borderline 40, Danger 0).
    // 3 normal (BP 118/76, Hb 14.5, HbA1c 5.4) + 1 borderline (BMI 26.5) = 340/4 = 85%, Borderline (<85% in range).
    const withReport: Entry[] = [
      { id: "m-1", kind: "vitals", at: new Date(now).toISOString(), systolic: 118, diastolic: 76, bmi: 26.5 },
      {
        id: "lab-1",
        kind: "lab",
        at: new Date(now).toISOString(),
        title: "Full body blood test",
        source: "Lab",
        metrics: [{ key: "hemoglobin", value: 14.5 }, { key: "hba1c", value: 5.4 }],
      },
    ];
    const mixedSnap = buildSnapshot(withReport, now, "male");
    expect(computeHealthScore(panelSummaries(mixedSnap, "male"), mixedSnap, withReport)).toMatchObject({
      score: 85,
      zone: "borderline",
      hasBloodReport: true,
      bmiOnly: false,
    });

    // Fallback without entries arg checks whether any non-vitals lab panel is measured.
    expect(computeHealthScore(panelSummaries(vitalsSnap, "male"), vitalsSnap)).toMatchObject({
      score: null,
      zone: null,
      hasBloodReport: false,
      label: "Add report",
    });
    expect(computeHealthScore(panelSummaries(mixedSnap, "male"), mixedSnap)).toMatchObject({
      score: 85,
      zone: "borderline",
      hasBloodReport: true,
    });
  });

  it("prevents typing SpO2 values beyond 100", () => {
    expect(sanitizeSpo2Input("", "9")).toBe("");
    expect(sanitizeSpo2Input("9", "")).toBe("9");
    expect(sanitizeSpo2Input("98", "9")).toBe("98");
    expect(sanitizeSpo2Input("98.", "98")).toBe("98.");
    expect(sanitizeSpo2Input("98.5", "98.")).toBe("98.5");
    expect(sanitizeSpo2Input("98..5", "98.")).toBe("98.5");
    expect(sanitizeSpo2Input("100", "10")).toBe("100");
    // Single keystroke past 100 is ignored so the value never exceeds 100.
    expect(sanitizeSpo2Input("1000", "100")).toBe("100");
    expect(sanitizeSpo2Input("100.", "100")).toBe("100");
    expect(sanitizeSpo2Input("100.5", "100")).toBe("100");
    expect(sanitizeSpo2Input("105", "10")).toBe("10");
    expect(sanitizeSpo2Input("999", "99")).toBe("99");
    // Pasting a number above 100 clamps to 100.
    expect(sanitizeSpo2Input("150", "")).toBe("100");
    expect(sanitizeSpo2Input("abc", "")).toBe("");
  });

  it("shows Borderline risk and High risk for SpO2 and heart rate only", () => {
    expect(zoneBadgeLabel("normal", "spo2")).toBe("Normal");
    expect(zoneBadgeLabel("borderline", "spo2")).toBe("Borderline risk");
    expect(zoneBadgeLabel("danger", "spo2")).toBe("High risk");
    expect(zoneBadgeLabel("borderline", "heartRate")).toBe("Borderline risk");
    expect(zoneBadgeLabel("danger", "heartRate")).toBe("High risk");
    expect(zoneBadgeLabel("borderline", "heart_rate")).toBe("Borderline risk");
    expect(zoneBadgeLabel("danger", "heart_rate")).toBe("High risk");
    // Other metrics keep their existing badge text.
    expect(zoneBadgeLabel("borderline", "bmi")).toBe("Borderline");
    expect(zoneBadgeLabel("danger", "bmi")).toBe("High");
    expect(zoneBadgeLabel("danger")).toBe("High");
  });

  it("enforces strict Continue validation and mandatory vs skippable onboarding steps", () => {
    const byId = Object.fromEntries(ONBOARDING_STEPS.map((s) => [s.id, s]));
    for (const req of ["name", "age", "sex", "body", "diet"] as const) {
      expect(byId[req]?.optional).toBe(false);
    }
    for (const opt of ["bloodGroup", "conditions", "medications", "allergies", "avatar"] as const) {
      expect(byId[opt]?.optional).toBe(true);
    }

    const empty = { ...EMPTY_PROFILE, name: "" };
    for (const step of ONBOARDING_STEPS) {
      expect(isStepReadyToContinue(step.id, empty)).toBe(false);
    }
    expect(isStepReadyToContinue("name", { ...empty, name: "Asha" })).toBe(true);
    expect(isStepReadyToContinue("age", { ...empty, age: 42 })).toBe(true);
    expect(isStepReadyToContinue("sex", { ...empty, sex: "female" })).toBe(true);
    expect(isStepReadyToContinue("body", { ...empty, heightCm: 165, weightKg: null })).toBe(false);
    expect(isStepReadyToContinue("body", { ...empty, heightCm: 165, weightKg: 60 })).toBe(true);
    expect(isStepReadyToContinue("diet", { ...empty, diet: "vegetarian" })).toBe(true);
    expect(isStepReadyToContinue("bloodGroup", { ...empty, bloodGroup: "O-" })).toBe(true);
    expect(isStepReadyToContinue("conditions", { ...empty, conditions: ["Asthma"] })).toBe(true);
  });

  it("uses one canonical Health Score across Overview and Vitals Trends and keeps Sleep range valid without affecting counts", () => {
    const entries: Entry[] = [
      { id: "v-1", kind: "vitals", at: new Date(now).toISOString(), systolic: 118, diastolic: 76, bmi: 26.5, sleepMinutes: 450 },
      {
        id: "lab-1",
        kind: "lab",
        at: new Date(now).toISOString(),
        title: "Full body blood test",
        source: "Lab",
        metrics: [
          { key: "hemoglobin", value: 14.5 },
          { key: "hba1c", value: 5.4 },
        ],
      },
    ];
    const snap = buildSnapshot(entries, now, "male");
    const panels = panelSummaries(snap, "male");
    const canonical = computeHealthScore(panels, snap, entries);
    const readings = trendReadings(entries, "male");
    const allWindow = rangeWindow("7d", now);
    const healthPoints = overallHealthSeries(readings, { source: "all" }, allWindow);
    const payload = buildTrendInsightPayload([], readings, healthPoints, "the last 7 days", canonical);

    expect(canonical.score).toBe(85);
    expect(payload?.latestReading).toBe("85%");
    expect(payload?.eyebrowMetric).toBe("Health Score");
    expect(payload?.singlePoint).toBe(true);
    expect(payload?.seriesSummary).not.toContain("/100");
    const sleepRow = panels[0]?.rows.find((r) => r.id === "sleep");
    expect(sleepRow).toMatchObject({ range: "7–9", unit: "h" });
    expect(sleepRow?.zone).toBeUndefined();
  });

  it("keeps BP and outside-range counts in parity across Overview, Trends, and Kaya AI when BP lives on a lab report", () => {
    const entries: Entry[] = [
      {
        id: "lab-bp",
        kind: "lab",
        at: new Date(now).toISOString(),
        title: "Sample Full Body Lab Report",
        source: "Lab",
        systolic: 134,
        metrics: [
          { key: "fasting_glucose", value: 112 },
          { key: "pp_glucose", value: 156 },
          { key: "hba1c", value: 6.0 },
          { key: "hemoglobin", value: 14.2 },
        ],
      },
    ];
    const snap = buildSnapshot(entries, now, "male");
    const panels = panelSummaries(snap, "male");
    const bpRow = panels.find((p) => p.group === "vitals")?.rows.find((r) => r.id === "bp");
    const readings = trendReadings(entries, "male");
    const summaryText = snapshotSummary(snap, "male");

    expect(snap.bp?.systolic).toBe(134);
    expect(snap.bp?.zone).toBe("borderline");
    expect(bpRow).toMatchObject({ value: "134/–", range: "< 120/80", zone: "borderline" });
    expect(readings.find((r) => r.metric === "bp")).toMatchObject({ value: 134, zone: "borderline" });
    expect(summaryText).toContain("Blood pressure 134/– mmHg (borderline, reference < 120/80)");

    // Outside-range count matches across all panels (BP + 3 glycemic = 4).
    const outsideCount = panels.reduce((n, p) => n + (p.measured - p.inRange), 0);
    expect(outsideCount).toBe(4);

    // 0/3 in-range panel escalates to danger instead of borderline.
    const glycemic = panels.find((p) => p.group === "glycemic")!;
    expect(glycemic.measured).toBe(3);
    expect(glycemic.inRange).toBe(0);
    expect(glycemic.zone).toBe("danger");
    expect(panelZone(glycemic.rows.filter((r) => r.zone !== undefined))).toBe("danger");

    // 0/3 glycemic + borderline BP is never reported as Normal 92%.
    const score = computeHealthScore(panels, snap, entries);
    expect(score.zone).not.toBe("normal");
    expect(score.score).toBeLessThan(80);
  });

  it("derives BMI-synced weight cleanly and merges checkup lab reports into LabTrendWatcher snapshots without duplicates", () => {
    expect(bmiOf(186, 91)).toBe(26.3);
    const syncedWeight = weightForBmi(186, 25.8);
    expect(syncedWeight).toBeDefined();
    expect(bmiOf(186, syncedWeight)).toBe(25.8);

    const profile = { ...EMPTY_PROFILE, name: "Asha", heightCm: 186, weightKg: 91 };
    const patched = syncProfileFromBmi(profile, 25.8);
    expect(patched?.weightKg).toBe(syncedWeight);
    expect(syncProfileFromBmi(patched!, 25.8)).toBeNull();
    expect(syncProfileFromBmi({ ...profile, heightCm: null }, 25.8)).toBeNull();

    const labEntry: Entry = {
      id: "lab-sync-1",
      kind: "lab",
      at: "2026-12-29T08:30:00.000Z",
      title: "Annual Lab Report",
      source: "Lab",
      systolic: 134,
      metrics: [{ key: "hba1c", value: 6.0 }],
    };
    const derived = deriveLabSnapshotsFromEntries([labEntry], "male");
    expect(derived).toHaveLength(1);
    expect(derived[0]?.biomarkers.some((b) => b.metricKey === "hba1c")).toBe(true);
    expect(derived[0]?.biomarkers.some((b) => b.metricKey === "bp_systolic" && b.refRange === "< 120/80")).toBe(true);

    // Same report stored in lab_report_snapshots deduplicates cleanly.
    const stored = [{ ...derived[0]!, id: "db-1" }];
    expect(mergeLabSnapshots(stored, derived)).toHaveLength(1);
    expect(mergeLabSnapshots([], derived)).toHaveLength(1);
  });

  it("rejects decimals in integer-only vitals while keeping decimal vitals and existing range/empty checks intact", () => {
    // Reject fractional values on integer-only vitals.
    expect(validateVitals({ systolic: 120.5, diastolic: 80 })).toMatch(/whole number/i);
    expect(validateVitals({ systolic: 120, diastolic: 80.5 })).toMatch(/whole number/i);
    expect(validateVitals({ heartRate: 72.5 })).toMatch(/whole number/i);
    expect(validateVitals({ spo2: 98.5 })).toMatch(/whole number/i);
    expect(reviewStatus("systolic", "120.5")).toBe("integer");
    expect(reviewStatus("diastolic", "80.2")).toBe("integer");
    expect(reviewStatus("heartRate", "72.5")).toBe("integer");
    expect(reviewStatus("spo2", "98.5")).toBe("integer");

    // Preserve decimal vitals and lab values.
    expect(validateVitals({ glucose: 105.4 })).toBeNull();
    expect(validateVitals({ bmi: 23.4 })).toBeNull();
    expect(reviewStatus("hba1c", "5.6")).toBe("normal");

    // Regression guardrails: empty, NaN/abc, negative, zero, extreme values stay rejected.
    expect(validateVitals({})).toMatch(/at least one/i);
    expect(validateVitals({ systolic: Number.NaN, diastolic: 80 })).toMatch(/60 and 260/);
    expect(validateVitals({ systolic: -50, diastolic: 80 })).toMatch(/60 and 260/);
    expect(validateVitals({ systolic: 0, diastolic: 80 })).toMatch(/60 and 260/);
    expect(validateVitals({ systolic: 9999999, diastolic: 80 })).toMatch(/60 and 260/);
    expect(reviewStatus("systolic", "abc")).toBe("check");
    expect(reviewStatus("systolic", "-50")).toBe("check");
    expect(reviewStatus("systolic", "0")).toBe("check");
    expect(reviewStatus("systolic", "9999999")).toBe("check");
    expect(reviewStatus("systolic", "")).toBeNull();
  });
});
