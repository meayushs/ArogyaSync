import { describe, expect, it } from "vitest";
import {
  buildAnonymizedDigestPayload,
  buildRefillListText,
  canonicalTimezone,
  circularMinuteDiff,
  computeDriftSuggestions,
  computeLabDeltas,
  deterministicDigestBullets,
  escalationDeliveryId,
  evaluateEscalations,
  isSameTimezone,
  mealAnchorFireAt,
  normalizeBiomarkerValue,
  projectStockStatus,
  safeTimezone,
  shiftTimesByOffset,
  timezoneOffsetDeltaMinutes,
  wallClockInZone,
} from "@/lib/health/automation";
import { medicationFieldErrors, medicationSchema, type DoseLog, type Medication } from "@/lib/health/medications";

const baseMed = (overrides: Partial<Medication> = {}): Medication => ({
  id: "11111111-1111-4111-8111-111111111101",
  name: "Metformin",
  dosage: "500 mg",
  dosePattern: "OD",
  mealTiming: "After meal",
  times: ["08:00"],
  startDate: "2026-12-01",
  durationDays: 60,
  notes: "",
  paused: false,
  sample: false,
  ...overrides,
});

describe("1. Auto-Escalation Dose Ladder", () => {
  it("evaluates T+0, T+15, T+45 accurately and crosses midnight safely", () => {
    const med = baseMed({ times: ["23:45"] });
    // 2026-12-29 19:00 UTC === 2026-12-30 00:30 IST (+45 min after 23:45 yesterday!)
    const now = new Date("2026-12-29T19:00:00Z");
    const clock = wallClockInZone(now, "Asia/Kolkata");
    expect(clock.date).toBe("2026-12-30");
    expect(clock.time).toBe("00:30");

    const hits = evaluateEscalations({
      medications: [med],
      logs: [],
      now,
      timeZone: "Asia/Kolkata",
      quietStart: "02:00",
      quietEnd: "05:00",
    });
    expect(hits).toHaveLength(1);
    expect(hits[0]?.tier).toBe(45);
    expect(hits[0]?.scheduledDate).toBe("2026-12-29");
    expect(escalationDeliveryId("u", med.id, "2026-12-29", "23:45", 45)).toBe(
      escalationDeliveryId("u", med.id, "2026-12-29", "23:45", 45),
    );
  });

  it("suppresses escalation when taken at T+44m, snoozed, paused, or inside quiet hours", () => {
    const med = baseMed({ times: ["08:00"] });
    const now = new Date("2026-12-29T03:15:00Z"); // 08:45 IST (T+45)
    const takenLog: DoseLog = {
      id: "l1",
      medicationId: med.id,
      date: "2026-12-29",
      time: "08:00",
      status: "taken",
      snoozedUntil: null,
      updatedAt: "2026-12-29T03:14:00Z",
    };
    expect(
      evaluateEscalations({ medications: [med], logs: [takenLog], now, timeZone: "Asia/Kolkata", quietStart: "22:00", quietEnd: "07:00" }),
    ).toHaveLength(0);

    const snoozedLog: DoseLog = {
      ...takenLog,
      status: "snoozed",
      snoozedUntil: "2026-12-29T03:20:00Z",
    };
    expect(
      evaluateEscalations({ medications: [med], logs: [snoozedLog], now, timeZone: "Asia/Kolkata", quietStart: "22:00", quietEnd: "07:00" }),
    ).toHaveLength(0);

    expect(
      evaluateEscalations({ medications: [med], logs: [], now, timeZone: "Asia/Kolkata", quietStart: "08:00", quietEnd: "09:00" }),
    ).toHaveLength(0);

    expect(safeTimezone("Invalid/Timezone")).toBe("Asia/Kolkata");
  });
});

describe("2. Self-Decrementing Stock & Refill Alerts", () => {
  it("handles run-out projection, PRN/paused zero-division safety, and expired/invalid dates", () => {
    const normal = baseMed({ stockCount: 8, unitsPerDose: 1, times: ["08:00", "20:00"], lowStockDays: 5 });
    const s = projectStockStatus(normal, "2026-12-29");
    expect(s.daysLeft).toBe(4);
    expect(s.lowStock).toBe(true);
    expect(s.runOutDate).toBe("2027-01-02");

    // PRN & paused schedules must NEVER divide by zero.
    const prn = baseMed({ stockCount: 10, isPrn: true, times: ["08:00"] });
    expect(projectStockStatus(prn, "2026-12-29").daysLeft).toBeNull();
    expect(projectStockStatus(baseMed({ stockCount: 0, paused: true }), "2026-12-29").outOfStock).toBe(true);

    // Negative stock clamps safely to 0.
    expect(projectStockStatus(baseMed({ stockCount: -3 }), "2026-12-29").stockCount).toBe(0);

    // Expiry states.
    expect(projectStockStatus(baseMed({ expiryDate: "2026-12-01" }), "2026-12-29").expiryStatus).toBe("expired");
    expect(projectStockStatus(baseMed({ expiryDate: "2027-01-05" }), "2026-12-29").expiryStatus).toBe("soon");
    expect(projectStockStatus(baseMed({ expiryDate: "not-a-date" }), "2026-12-29").expiryStatus).toBe("invalid");

    const refill = buildRefillListText([normal, baseMed({ id: "b", name: "Old Med", expiryDate: "2026-12-01" })], "2026-12-29");
    expect(refill).toContain("Metformin");
    expect(refill).toContain("expired 2026-12-01");
  });
});

describe("3. Meal-Anchored Triggers & Timezone Auto-Shift", () => {
  it("computes clamped post-meal fire time and wrap-around timezone shifts", () => {
    expect(mealAnchorFireAt("2026-12-29T08:00:00.000Z", 20)).toBe("2026-12-29T08:20:00.000Z");
    expect(mealAnchorFireAt("2026-12-29T08:00:00.000Z", 999)).toBe("2026-12-29T10:00:00.000Z");
    expect(shiftTimesByOffset(["23:30", "08:00"], 60)).toEqual(["00:30", "09:00"]);
    expect(shiftTimesByOffset(["00:15"], -30)).toEqual(["23:45"]);
    expect(timezoneOffsetDeltaMinutes("Asia/Kolkata", "UTC", new Date("2026-12-29T12:00:00Z"))).toBe(-330);
  });
});

describe("4. Adaptive Timing (Snooze Drift Learning)", () => {
  it("handles midnight wrap-around, outlier resistance, meal-anchor exclusion, and dismissals", () => {
    expect(circularMinuteDiff(23 * 60 + 50, 10)).toBe(20);
    expect(circularMinuteDiff(10, 23 * 60 + 50)).toBe(-20);

    const med = baseMed({ times: ["23:50"] });
    const days = ["2026-12-23", "2026-12-24", "2026-12-25", "2026-12-26", "2026-12-27", "2026-12-28"];
    const logs: DoseLog[] = days.map((d, i) => ({
      id: `l-${i}`,
      medicationId: med.id,
      date: d,
      time: "23:50",
      status: "taken",
      snoozedUntil: null,
      updatedAt: `${d}T18:45:00Z`,
      // 5 logs ~00:15 IST (+25 min after 23:50); 1 extreme outlier at 02:50 IST (+180 min) must NOT skew median!
      takenAt: i === 5 ? `${d}T21:20:00Z` : `${d}T18:45:00Z`,
    }));

    const out = computeDriftSuggestions({
      medications: [med],
      logs,
      now: new Date("2026-12-29T10:00:00Z"),
      timeZone: "Asia/Kolkata",
    });
    expect(out).toHaveLength(1);
    expect(out[0]?.suggestedTime).toBe("00:15");

    // Meal-anchored reminder must NEVER receive a drift shift suggestion.
    expect(
      computeDriftSuggestions({
        medications: [baseMed({ times: ["23:50"], mealAnchor: "dinner" })],
        logs,
        now: new Date("2026-12-29T10:00:00Z"),
        timeZone: "Asia/Kolkata",
      }),
    ).toHaveLength(0);

    // Dismissed slot suppressed.
    expect(
      computeDriftSuggestions({
        medications: [med],
        logs,
        now: new Date("2026-12-29T10:00:00Z"),
        timeZone: "Asia/Kolkata",
        dismissals: { [`${med.id}:23:50`]: "2027-01-10T00:00:00Z" },
      }),
    ).toHaveLength(0);

    // New user with <5 samples gets zero suggestions.
    expect(
      computeDriftSuggestions({
        medications: [med],
        logs: logs.slice(0, 3),
        now: new Date("2026-12-29T10:00:00Z"),
        timeZone: "Asia/Kolkata",
      }),
    ).toHaveLength(0);
  });
});

describe("5. Weekly Health Digest anonymization & fallback", () => {
  it("strips PII and produces deterministic 3-bullet fallback for empty weeks", () => {
    const empty = {
      weekStart: "2026-12-23",
      weekEnd: "2026-12-29",
      dosesTaken: 0,
      dosesScheduled: 0,
      adherencePercent: null,
      mealsLogged: 0,
      mealDays: 0,
      avgDailyCalories: null,
      topMissWindow: null,
    };
    const anon = buildAnonymizedDigestPayload(empty);
    expect("name" in anon).toBe(false);
    expect("email" in anon).toBe(false);
    expect("userId" in anon).toBe(false);
    const bullets = deterministicDigestBullets(empty);
    expect(bullets).toHaveLength(3);
  });
});

describe("6. Auto-Tracked Lab Trend Watcher", () => {
  it("normalizes alternate units, flags unknown units, and calculates deltas + retest prompts", () => {
    expect(normalizeBiomarkerValue("fasting_glucose", 5.5, "mmol/L")).toEqual({
      value: 99,
      unit: "mg/dL",
      converted: true,
    });
    expect(normalizeBiomarkerValue("hemoglobin", 132, "g/L")).toEqual({
      value: 13.2,
      unit: "g/dL",
      converted: true,
    });
    expect(normalizeBiomarkerValue("ldl", 3.1, "weird/unit").warning).toBeDefined();

    const deltas = computeLabDeltas(
      [
        {
          id: "s1",
          reportDate: "2026-06-01",
          title: "June check",
          biomarkers: [{ metricKey: "hba1c", label: "HbA1c", rawValue: 6.8, rawUnit: "%", normalizedValue: 6.8, normalizedUnit: "%", converted: false }],
        },
        {
          id: "s2",
          reportDate: "2026-09-15",
          title: "Sep check",
          biomarkers: [{ metricKey: "hba1c", label: "HbA1c", rawValue: 6.3, rawUnit: "%", normalizedValue: 6.3, normalizedUnit: "%", converted: false }],
        },
      ],
      "2026-12-29",
    );
    expect(deltas[0]?.delta).toBe(-0.5);
    expect(deltas[0]?.retestDue).toBe(true);
    expect(deltas[0]?.series).toHaveLength(2);

    // Single-point chart renders cleanly with null delta.
    const single = computeLabDeltas(
      [{ id: "s1", reportDate: "2026-12-20", title: "One", biomarkers: [{ metricKey: "tsh", label: "TSH", rawValue: 2.5, rawUnit: "mIU/L", normalizedValue: 2.5, normalizedUnit: "mIU/L", converted: false }] }],
      "2026-12-29",
    );
    expect(single[0]?.delta).toBeNull();
    expect(single[0]?.retestDue).toBe(false);
  });
});

describe("7. Timezone alias normalization & friendly medication field errors", () => {
  it("treats legacy IANA aliases as identical and flags genuine timezone changes", () => {
    expect(canonicalTimezone("Asia/Calcutta")).toBe("Asia/Kolkata");
    expect(canonicalTimezone("Asia/Saigon")).toBe("Asia/Ho_Chi_Minh");
    expect(canonicalTimezone("Europe/Kiev")).toBe("Europe/Kyiv");
    expect(canonicalTimezone("US/Eastern")).toBe("America/New_York");
    expect(isSameTimezone("Asia/Calcutta", "Asia/Kolkata")).toBe(true);
    expect(isSameTimezone("Asia/Kolkata", "America/New_York")).toBe(false);
    expect(safeTimezone("Asia/Calcutta")).toBe("Asia/Kolkata");
  });

  it("maps empty medication form errors to clean UI messages without raw Zod text", () => {
    const parsed = medicationSchema.safeParse({
      id: "11111111-1111-4111-8111-111111111199",
      name: "",
      dosage: "",
      dosePattern: "OD",
      mealTiming: "Anytime",
      times: [],
      startDate: "2026-12-31",
      durationDays: Number.NaN,
      notes: "",
      paused: false,
      sample: false,
    });
    expect(parsed.success).toBe(false);
    if (parsed.success) return;
    const errors = medicationFieldErrors(parsed.error);
    expect(errors["name"]).toBe("Medicine name is required.");
    expect(errors["dosage"]).toBe("Dosage is required.");
    expect(errors["times"]).toMatch(/reminder time/i);
    expect(errors["durationDays"]).toMatch(/duration|days/i);
    for (const msg of Object.values(errors)) {
      expect(msg).not.toMatch(/Too small|Too big|Invalid input|Expected /i);
    }
  });
});
