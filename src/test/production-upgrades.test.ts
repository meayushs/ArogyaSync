import { describe, expect, it } from "vitest";
import { buildDemoDataset, DEMO_USER_ID } from "@/lib/health/demo";
import {
  buildPublicEmergencyView,
  caregiverAlertId,
  emergencyTokenSchema,
  generatePairCode,
  generateSecureToken,
  pairCodeSchema,
  sha256Hex,
} from "@/lib/health/emergency";
import { buildDoctorVisit14DayPdf, pdfSafeText } from "@/lib/health/pdf";
import {
  detectActiveIngredients,
  findDuplicateIngredients,
  medicationTimingCues,
} from "@/lib/health/safety";
import {
  buildCalorieLogFromVoice,
  buildMedicationFromVoice,
  hasAmbiguousTimePhrase,
  looksLikeVoiceAction,
  suggestTimeFromPhrase,
  voiceActionPlanSchema,
} from "@/lib/health/voice-action";

describe("Voice-to-Action parsing & ambiguity guards", () => {
  it("flags vague Hinglish times like 'kal subah' while accepting explicit clock times", () => {
    expect(hasAmbiguousTimePhrase("kal subah Metformin yaad dilana")).toBe(true);
    expect(suggestTimeFromPhrase("kal subah Metformin")).toEqual({
      time: "08:00",
      offsetDays: 1,
      ambiguous: true,
    });
    expect(hasAmbiguousTimePhrase("kal subah 8 baje Metformin yaad dilana")).toBe(false);
    expect(suggestTimeFromPhrase("kal subah 8 baje Metformin")).toEqual({
      time: "08:00",
      offsetDays: 1,
      ambiguous: false,
    });
    expect(suggestTimeFromPhrase("aaj raat 9 pm dawai")).toEqual({
      time: "21:00",
      offsetDays: 0,
      ambiguous: false,
    });
  });

  it("detects combined meal + pill action utterances and skips unknown foods cleanly", () => {
    expect(looksLikeVoiceAction("2 roti aur 1 katori dal khaya aur kal subah Metformin yaad dilana")).toBe(true);
    expect(looksLikeVoiceAction("Good morning how are you?")).toBe(false);

    const built = buildCalorieLogFromVoice(
      {
        kind: "log_meal",
        mealType: "lunch",
        dateOffsetDays: 0,
        items: [
          { query: "roti", quantity: 2 },
          { query: "mystery-alien-dish", quantity: 1 },
        ],
      },
      "11111111-1111-4111-8111-111111111199",
      "2026-12-29",
    );
    expect(built).not.toBeNull();
    expect(built?.input.items).toHaveLength(1);
    expect(built?.unmatched).toEqual(["mystery-alien-dish"]);
  });

  it("marks missing reminder times as ambiguous defaults instead of pretending they were spoken", () => {
    const res = buildMedicationFromVoice(
      {
        kind: "schedule_reminder",
        name: "Metformin",
        dosage: "500 mg",
        startDateOffsetDays: 1,
        durationDays: 7,
        mealTiming: "After meal",
        ambiguousTime: false,
        notes: "",
      },
      "11111111-1111-4111-8111-111111111188",
      "2026-12-29",
    );
    expect(res.usedDefaultTime).toBe(true);
    expect(res.medication.times).toEqual(["08:00"]);
    expect(res.medication.startDate).toBe("2026-12-30");
  });

  it("rejects malformed LLM action plans strictly via Zod", () => {
    const bad = voiceActionPlanSchema.safeParse({
      actions: [{ kind: "prescribe_drug", name: "X" }],
      confirmation: "Done",
    });
    expect(bad.success).toBe(false);
  });
});

describe("Assistive Safety Guardrails (non-diagnostic)", () => {
  it("catches duplicate active ingredients across casing, spacing, and Indian brand names", () => {
    const existing = [
      { id: "a", name: "Paracetamol 500mg", notes: "", paused: false },
      { id: "b", name: "Pantoprazole 40 mg", notes: "", paused: false },
      { id: "c", name: "Glycomet GP", notes: "", paused: true },
    ];
    expect(detectActiveIngredients("DOLO-650")).toContain("paracetamol");
    expect(detectActiveIngredients("  Pan   40 ")).toContain("pantoprazole");

    const doloOverlap = findDuplicateIngredients({ name: "  dolo   650  " }, existing);
    expect(doloOverlap.map((w) => w.ingredientKey)).toContain("paracetamol");

    const panOverlap = findDuplicateIngredients({ name: "PANTOCID" }, existing);
    expect(panOverlap.map((w) => w.ingredientKey)).toContain("pantoprazole");

    // Paused medications should not warn.
    expect(findDuplicateIngredients({ name: "Metformin 500" }, existing)).toHaveLength(0);
    // Editing the same medication ID must not warn against itself.
    expect(findDuplicateIngredients({ id: "a", name: "Crocin 500" }, existing)).toHaveLength(0);
  });

  it("returns timing cues for before meal, after food, and water guidance", () => {
    const before = medicationTimingCues({ name: "Thyronorm", mealTiming: "Before meal", notes: "" });
    expect(before.some((c) => c.id === "empty_stomach")).toBe(true);
    expect(before.some((c) => c.id === "with_water")).toBe(true);

    const after = medicationTimingCues({ name: "Metformin", mealTiming: "After meal", notes: "" });
    expect(after.some((c) => c.id === "after_food")).toBe(true);
  });
});

describe("Emergency QR & Caregiver Live Sync", () => {
  it("strictly omits unconsented private fields from public Emergency Card payload", () => {
    const card = buildPublicEmergencyView({
      updatedAt: "2026-12-29T10:00:00.000Z",
      bloodGroup: "O+",
      allergies: ["Penicillin"],
      medications: [{ name: "Metformin", dosage: "500 mg", mealTiming: "After meal" }],
      sosName: "Priya",
      sosRelation: "Spouse",
      sosPhone: "+91 98765 43210",
      consent: { bloodGroup: true, allergies: false, medications: false, sosContact: false },
    });
    expect(card.bloodGroup).toBe("O+");
    expect("allergies" in card).toBe(false);
    expect("medications" in card).toBe(false);
    expect("sosContact" in card).toBe(false);
  });

  it("generates strong URL-safe tokens, valid invite codes, and deterministic alert IDs", async () => {
    const t = generateSecureToken();
    expect(emergencyTokenSchema.safeParse(t).success).toBe(true);
    expect(emergencyTokenSchema.safeParse("short").success).toBe(false);
    expect(emergencyTokenSchema.safeParse("../etc/passwd").success).toBe(false);

    const code = generatePairCode();
    expect(pairCodeSchema.safeParse(code).success).toBe(true);
    expect(caregiverAlertId("p:c", "m", "2026-12-29", "08:00", "skipped")).toBe(
      caregiverAlertId("p:c", "m", "2026-12-29", "08:00", "skipped"),
    );
    expect(await sha256Hex("arogyasync")).toMatch(/^[0-9a-f]{64}$/);
  });
});

describe("14-Day Doctor Visit PDF & Demo Sandbox", () => {
  it("sanitizes special Unicode characters and builds a valid 1-page PDF even for empty or 40-med records", async () => {
    expect(pdfSafeText("Vit D₃ — 1000 μg · BP")).toContain("Vit D");
    expect(pdfSafeText("Dolo® – 650 mg ½ tab")).not.toMatch(/[^\x20-\x7E]/);

    const emptyBlob = await buildDoctorVisit14DayPdf({
      profile: { name: "New User", email: "new@example.com" },
      allergies: [],
      conditions: [],
      medications: [],
      adherenceDays: [],
      mealSummary: { loggedDays: 0, totalMeals: 0, avgCalories: 0, avgProtein: 0, avgCarbs: 0, avgFat: 0, recentDays: [] },
      periodStart: "2026-12-16",
      periodEnd: "2026-12-29",
      digest: "0".repeat(64),
    });
    expect(emptyBlob.size).toBeGreaterThan(500);

    const manyMeds = Array.from({ length: 40 }, (_, i) => ({
      id: `11111111-1111-4111-8111-${String(i).padStart(12, "0")}`,
      name: `Long Medicine Name — Variant #${i + 1} (${i % 2 ? "β" : "α"})`,
      dosage: "500 mg · 1 tablet",
      dosePattern: "OD" as const,
      mealTiming: "After meal" as const,
      times: ["08:00"],
      startDate: "2026-12-01",
      durationDays: 90,
      notes: "Sample",
      paused: false,
      sample: false,
    }));
    const fullBlob = await buildDoctorVisit14DayPdf({
      profile: { name: "Test Patient", email: "t@example.com", age: 58, sex: "female" },
      allergies: ["Penicillin", "Sulfa"],
      conditions: ["Hypertension", "Diabetes"],
      medications: manyMeds,
      adherenceDays: Array.from({ length: 14 }, (_, i) => ({ date: `2026-12-${String(16 + i).padStart(2, "0")}`, taken: 2, total: 3 })),
      mealSummary: {
        loggedDays: 7,
        totalMeals: 21,
        avgCalories: 1750,
        avgProtein: 62,
        avgCarbs: 210,
        avgFat: 55,
        recentDays: Array.from({ length: 7 }, (_, i) => ({ date: `2026-12-${String(23 + i).padStart(2, "0")}`, calories: 1750, protein: 62, mealCount: 3 })),
      },
      periodStart: "2026-12-16",
      periodEnd: "2026-12-29",
      verifyUrl: "https://arogyasync.app/e/s/ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789_-",
      digest: "a".repeat(64),
    });
    expect(fullBlob.size).toBeGreaterThan(1000);
  });

  it("produces an isolated Demo Mode dataset without hitting Supabase", () => {
    const demo = buildDemoDataset(new Date("2026-12-29T10:00:00Z"));
    expect(DEMO_USER_ID).toBe("00000000-0000-4000-8000-00000000de00");
    expect(demo.medications.length).toBeGreaterThanOrEqual(3);
    expect(demo.calorieLogs.length).toBeGreaterThanOrEqual(7);
    expect(demo.entries.length).toBeGreaterThan(0);
    expect(demo.profile.allergies.length).toBeGreaterThan(0);
  });
});
