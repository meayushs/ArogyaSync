import { describe, expect, it } from "vitest";
import {
  COOKIE_POLICY_ROWS,
  DATA_RIGHTS_ROWS,
  EMPTY_LEGAL_CONSENT,
  INDIAN_LEGAL_REFERENCES,
  LEGAL_ADDRESS,
  LEGAL_CONSENT_VERSION,
  LEGAL_DATE,
  LEGAL_EMAIL,
  LEGAL_GRIEVANCE_OFFICER,
  LEGAL_JURISDICTION,
  LEGAL_STORAGE_KEY,
  LEGAL_VERSION,
  canSubmitAuthWithConsent,
  canToggleLegalCheckbox,
  isLegalDocAccepted,
  isLegalDocVisited,
  legalOriginFromPathname,
  markLegalAccepted,
  markLegalVisited,
  parseLegalOrigin,
  readLegalConsent,
  resolveLegalBackTarget,
  shouldShowLegalConsentGate,
} from "@/lib/legal";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("legal suite metadata and placeholder-free content", () => {
  it("uses resolved production metadata with zero bracketed placeholders", () => {
    expect(LEGAL_EMAIL).toBe("support.arogyasync@gmail.com");
    expect(LEGAL_VERSION).toBe("Version 1.0");
    expect(LEGAL_DATE).toBe("December 28, 2026");
    expect(LEGAL_JURISDICTION).toBe("Republic of India");
    expect(LEGAL_GRIEVANCE_OFFICER).toBe("ArogyaSync Grievance & Privacy Desk");
    expect(LEGAL_ADDRESS).toBe("Mumbai, Maharashtra, India");

    const allStrings = [
      LEGAL_EMAIL,
      LEGAL_VERSION,
      LEGAL_DATE,
      LEGAL_JURISDICTION,
      LEGAL_GRIEVANCE_OFFICER,
      LEGAL_ADDRESS,
      ...COOKIE_POLICY_ROWS.flatMap((r) => [r.category, r.purpose, r.duration, r.consentStatus]),
      ...DATA_RIGHTS_ROWS.flatMap((r) => [r.right, r.description, r.howToExercise, r.timeline]),
      ...INDIAN_LEGAL_REFERENCES.flatMap((r) => [r.title, r.body]),
    ];
    for (const s of allStrings) {
      expect(s).not.toMatch(/\[[^\]]+\]/);
      expect(s).not.toContain("arogya-sync.example");
    }
  });

  it("includes exact DPDP cookie categories, 5 statutory data rights with resolved timelines, and 5 Indian legal references", () => {
    expect(COOKIE_POLICY_ROWS.map((r) => r.category)).toEqual([
      "Strictly Necessary",
      "Functional Preferences",
      "Analytics (Aggregated)",
    ]);
    expect(DATA_RIGHTS_ROWS.map((r) => r.timeline)).toEqual([
      "Within 15–30 days",
      "Immediate / 7 days",
      "Immediate effect",
      "Active purge within 30 days",
      "Immediate upon verification",
    ]);
    expect(INDIAN_LEGAL_REFERENCES).toHaveLength(5);
  });
});

describe("visited-first legal consent gating", () => {
  it("locks both checkboxes initially and blocks auth submission", () => {
    const store = memoryStorage();
    const state = readLegalConsent(store);
    expect(state).toEqual(EMPTY_LEGAL_CONSENT);
    expect(canToggleLegalCheckbox("privacy", state)).toBe(false);
    expect(canToggleLegalCheckbox("terms", state)).toBe(false);
    expect(canSubmitAuthWithConsent(false, false)).toBe(false);
    expect(canSubmitAuthWithConsent(true, false)).toBe(false);
    expect(canSubmitAuthWithConsent(false, true)).toBe(false);
    expect(canSubmitAuthWithConsent(true, true)).toBe(true);
  });

  it("unlocks each checkbox independently after its document is visited", () => {
    const store = memoryStorage();
    const afterPrivacyVisit = markLegalVisited("privacy", store);
    expect(isLegalDocVisited("privacy", afterPrivacyVisit)).toBe(true);
    expect(isLegalDocVisited("terms", afterPrivacyVisit)).toBe(false);
    expect(canToggleLegalCheckbox("privacy", afterPrivacyVisit)).toBe(true);
    expect(canToggleLegalCheckbox("terms", afterPrivacyVisit)).toBe(false);
    expect(isLegalDocAccepted("privacy", afterPrivacyVisit)).toBe(false);

    const afterTermsVisit = markLegalVisited("terms", store);
    expect(canToggleLegalCheckbox("privacy", afterTermsVisit)).toBe(true);
    expect(canToggleLegalCheckbox("terms", afterTermsVisit)).toBe(true);
  });

  it("records acceptance timestamps and resets when legal document version changes", () => {
    const store = memoryStorage();
    const acceptedPrivacy = markLegalAccepted("privacy", store, "2026-12-28T18:30:00.000Z");
    expect(isLegalDocVisited("privacy", acceptedPrivacy)).toBe(true);
    expect(isLegalDocAccepted("privacy", acceptedPrivacy)).toBe(true);
    expect(acceptedPrivacy.privacyAcceptedAt).toBe("2026-12-28T18:30:00.000Z");
    expect(isLegalDocAccepted("terms", acceptedPrivacy)).toBe(false);

    // Simulating a future legal version resets stale acceptances cleanly.
    store.setItem(
      LEGAL_STORAGE_KEY,
      JSON.stringify({ ...acceptedPrivacy, version: "Version 0.9" }),
    );
    expect(readLegalConsent(store)).toEqual(EMPTY_LEGAL_CONSENT);
  });
});

describe("first-login legal consent gate and direct Back navigation", () => {
  it("bypasses returning users with legal_consent_version 1.0 and gates legacy accounts once", () => {
    expect(LEGAL_CONSENT_VERSION).toBe("1.0");
    // Returning user who already accepted v1.0 bypasses completely.
    expect(shouldShowLegalConsentGate({ legal_consent_version: "1.0" })).toBe(false);
    // Legacy user without metadata or outdated version hits the one-time gate.
    expect(shouldShowLegalConsentGate(undefined)).toBe(true);
    expect(shouldShowLegalConsentGate(null)).toBe(true);
    expect(shouldShowLegalConsentGate({})).toBe(true);
    expect(shouldShowLegalConsentGate({ legal_consent_version: "0.9" })).toBe(true);
  });

  it("maps origin destinations cleanly for 1-click Back navigation", () => {
    expect(parseLegalOrigin("signup")).toBe("signup");
    expect(parseLegalOrigin("signin")).toBe("signin");
    expect(parseLegalOrigin("auth")).toBe("auth");
    expect(parseLegalOrigin("overview")).toBe("overview");
    expect(parseLegalOrigin("trends")).toBe("trends");
    expect(parseLegalOrigin("kaya")).toBe("kaya");
    expect(parseLegalOrigin("daily-care")).toBe("daily-care");
    expect(parseLegalOrigin("log")).toBe("log");
    expect(parseLegalOrigin("profile")).toBe("profile");
    expect(parseLegalOrigin("settings")).toBe("settings");
    expect(parseLegalOrigin("evil")).toBeUndefined();
    expect(parseLegalOrigin("https://evil.example")).toBeUndefined();

    expect(legalOriginFromPathname("/")).toBe("overview");
    expect(legalOriginFromPathname("/trends")).toBe("trends");
    expect(legalOriginFromPathname("/trends/")).toBe("trends");
    expect(legalOriginFromPathname("/kaya")).toBe("kaya");
    expect(legalOriginFromPathname("/daily-care")).toBe("daily-care");
    expect(legalOriginFromPathname("/calories")).toBe("daily-care");
    expect(legalOriginFromPathname("/pills")).toBe("daily-care");
    expect(legalOriginFromPathname("/log")).toBe("log");
    expect(legalOriginFromPathname("/profile")).toBe("profile");
    expect(legalOriginFromPathname("/settings")).toBe("settings");
    expect(legalOriginFromPathname("/unknown-path")).toBe("overview");

    expect(resolveLegalBackTarget("signup", false)).toEqual({ to: "/auth", search: { mode: "signup" } });
    expect(resolveLegalBackTarget("signin", false)).toEqual({ to: "/auth", search: {} });
    expect(resolveLegalBackTarget("auth", false)).toEqual({ to: "/auth", search: {} });
    expect(resolveLegalBackTarget("overview", true)).toEqual({ to: "/", search: {} });
    expect(resolveLegalBackTarget("trends", true)).toEqual({ to: "/trends", search: {} });
    expect(resolveLegalBackTarget("kaya", true)).toEqual({ to: "/kaya", search: {} });
    expect(resolveLegalBackTarget("daily-care", true)).toEqual({ to: "/daily-care", search: {} });
    expect(resolveLegalBackTarget("log", true)).toEqual({ to: "/log", search: {} });
    expect(resolveLegalBackTarget("profile", true)).toEqual({ to: "/profile", search: {} });
    expect(resolveLegalBackTarget("settings", true)).toEqual({ to: "/settings", search: {} });
    expect(resolveLegalBackTarget(undefined, true)).toEqual({ to: "/", search: {} });
    expect(resolveLegalBackTarget(undefined, false)).toEqual({ to: "/auth", search: {} });
  });
});
