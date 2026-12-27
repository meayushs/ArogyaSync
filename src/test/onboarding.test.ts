import { describe, expect, it } from "vitest";
import { EMPTY_PROFILE, type ProfileFields } from "@/lib/health/profile";
import {
  ONBOARDING_STEPS,
  clearOnboardingPending,
  isOnboardingPending,
  markOnboardingPending,
  onboardingInitialFields,
  validateOnboardingFields,
} from "@/lib/onboarding";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("sign-up-only profile onboarding gating", () => {
  it("shows onboarding ONLY for newly signed-up accounts and bypasses normal logins", () => {
    const store = memoryStorage();
    // Existing user logging in without signing up never sees onboarding.
    expect(isOnboardingPending("existing-1", "old@example.com", store)).toBe(false);

    // Brand-new signup marks onboarding pending (works for both instant session and email verification).
    markOnboardingPending("new-1", "New@Example.com", store);
    expect(isOnboardingPending("new-1", "new@example.com", store)).toBe(true);
    expect(isOnboardingPending("other-id-before-verify", "new@example.com", store)).toBe(true);
    expect(isOnboardingPending("existing-1", "old@example.com", store)).toBe(false);

    // Completing onboarding clears the flag permanently.
    clearOnboardingPending("new-1", "new@example.com", store);
    expect(isOnboardingPending("new-1", "new@example.com", store)).toBe(false);
    expect(isOnboardingPending("other-id-before-verify", "new@example.com", store)).toBe(false);
  });

  it("clears any stale pending flag when an existing user signs in", () => {
    const store = memoryStorage();
    markOnboardingPending("u-1", "user@example.com", store);
    clearOnboardingPending("u-1", "user@example.com", store);
    expect(isOnboardingPending("u-1", "user@example.com", store)).toBe(false);
  });
});

describe("onboarding parameter coverage and persistence mapping", () => {
  it("includes every Health Profile parameter across sequential steps with no duplicates", () => {
    const expected = Object.keys(EMPTY_PROFILE).sort();
    const covered = ONBOARDING_STEPS.flatMap((s) => s.fields);
    expect(new Set(covered).size).toBe(covered.length);
    expect([...covered].sort()).toEqual(expected);
  });

  it("preserves every profile field cleanly and validates before save", () => {
    const full: ProfileFields = {
      name: "Asha Rao",
      age: 42,
      sex: "female",
      heightCm: 162,
      weightKg: 60,
      bloodGroup: "O+",
      conditions: ["Hypothyroidism"],
      medications: ["Levothyroxine 50 mcg"],
      allergies: ["Peanuts"],
      diet: "vegetarian",
      avatar: null,
    };
    const draft = onboardingInitialFields(full);
    expect(draft).toEqual(full);
    // Copying arrays prevents accidental draft mutation.
    draft.conditions.push("Asthma");
    expect(full.conditions).toEqual(["Hypothyroidism"]);

    expect(validateOnboardingFields(full)).toEqual({ ok: true, data: full });
    expect(validateOnboardingFields({ ...full, name: "A" }).ok).toBe(false);
    expect(validateOnboardingFields({ ...full, age: 150 }).ok).toBe(false);
  });
});
