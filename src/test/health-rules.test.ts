import { describe, expect, it } from "vitest";
import { validateVitals } from "@/components/app/VitalsForm";
import { tailorSwaps } from "@/lib/health/diet";
import { SAMPLE_LAB_TEXT, parseLabText } from "@/lib/health/lab-parser";
import { buildSeed } from "@/lib/health/seed";
import { buildSnapshot } from "@/lib/health/snapshot";
import { systolicZone } from "@/lib/health/zones";

describe("systolic bands", () => {
  it("is normal below 125 mmHg", () => {
    expect(systolicZone(124)).toBe("normal");
  });
  it("is borderline from 125 to 140 mmHg", () => {
    expect(systolicZone(125)).toBe("borderline");
    expect(systolicZone(140)).toBe("borderline");
  });
  it("is danger zone above 140 mmHg", () => {
    expect(systolicZone(141)).toBe("danger");
  });
});

describe("lab report extraction", () => {
  it("reads BP, HbA1c, fasting glucose, lipid and kidney markers from the sample report", () => {
    const parsed = parseLabText(SAMPLE_LAB_TEXT);
    const byKey = Object.fromEntries(parsed.metrics.map((m) => [m.key, m.value]));
    expect(parsed.systolic).toBe(138);
    expect(parsed.diastolic).toBe(88);
    expect(byKey).toEqual({
      hba1c: 7.4,
      fasting_glucose: 132,
      pp_glucose: 188,
      total_cholesterol: 214,
      ldl: 137,
      hdl: 42,
      triglycerides: 176,
      creatinine: 1.1,
      urea: 34,
      egfr: 71,
    });
  });
  it("returns nothing for text without lab values", () => {
    expect(parseLabText("Take one tablet after breakfast").metrics).toEqual([]);
  });
});

describe("manual reading rules", () => {
  it("needs both systolic and diastolic", () => {
    expect(validateVitals({ systolic: 130 })).toMatch(/both/);
  });
  it("accepts a glucose-only reading", () => {
    expect(validateVitals({ glucose: 110 })).toBeNull();
  });
  it("rejects an empty reading", () => {
    expect(validateVitals({})).not.toBeNull();
  });
});

describe("demo data and diet", () => {
  const seed = buildSeed(new Date(2026, 11, 23, 22, 0));
  it("seeds two lab reports and at least 7 days of BP and glucose", () => {
    expect(seed.filter((e) => e.kind === "lab")).toHaveLength(2);
    expect(seed.filter((e) => e.kind === "vitals").length).toBeGreaterThanOrEqual(14);
  });
  it("never suggests quinoa or avocado", () => {
    const text = JSON.stringify(tailorSwaps(buildSnapshot(seed, new Date(2026, 11, 23, 22, 0).getTime()), 20)).toLowerCase();
    expect(text).not.toMatch(/quinoa|avocado/);
  });
});
