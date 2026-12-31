export type LegalDoc = "privacy" | "terms";
export type LegalOrigin =
  | "signup"
  | "signin"
  | "auth"
  | "overview"
  | "log"
  | "daily-care"
  | "trends"
  | "kaya"
  | "profile"
  | "settings";

const LEGAL_ORIGIN_PATH: Record<LegalOrigin, "/" | "/auth" | "/log" | "/daily-care" | "/trends" | "/kaya" | "/profile" | "/settings"> = {
  signup: "/auth",
  signin: "/auth",
  auth: "/auth",
  overview: "/",
  log: "/log",
  "daily-care": "/daily-care",
  trends: "/trends",
  kaya: "/kaya",
  profile: "/profile",
  settings: "/settings",
};

const PATHNAME_TO_ORIGIN: Record<string, LegalOrigin> = {
  "/": "overview",
  "/log": "log",
  "/daily-care": "daily-care",
  "/calories": "daily-care",
  "/pills": "daily-care",
  "/trends": "trends",
  "/kaya": "kaya",
  "/profile": "profile",
  "/settings": "settings",
  "/auth": "auth",
};

export function legalOriginFromPathname(pathname: string | null | undefined): LegalOrigin {
  if (!pathname) return "overview";
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  return PATHNAME_TO_ORIGIN[clean] ?? "overview";
}

export const LEGAL_VERSION = "Version 1.0";
export const LEGAL_CONSENT_VERSION = "1.0";
export const LEGAL_DATE = "December 28, 2026";
export const LEGAL_JURISDICTION = "Republic of India";
export const LEGAL_EMAIL = "support.arogyasync@gmail.com";
export const LEGAL_GRIEVANCE_OFFICER = "ArogyaSync Grievance & Privacy Desk";
export const LEGAL_ADDRESS = "Mumbai, Maharashtra, India";
export const LEGAL_STORAGE_KEY = "arogyasync.legal.consent.v1";
export const LEGAL_UPDATED_EVENT = "arogyasync:legal-updated";

export interface LegalConsentState {
  version: string;
  privacyVisited: boolean;
  termsVisited: boolean;
  privacyAcceptedAt: string | null;
  termsAcceptedAt: string | null;
}

export const EMPTY_LEGAL_CONSENT: LegalConsentState = {
  version: LEGAL_VERSION,
  privacyVisited: false,
  termsVisited: false,
  privacyAcceptedAt: null,
  termsAcceptedAt: null,
};

function defaultStorage(): Storage | undefined {
  return typeof window === "undefined" ? undefined : window.localStorage;
}

/** Reads the user's visited/accepted legal document state (resets acceptances if version changes). */
export function readLegalConsent(
  storage: Pick<Storage, "getItem"> | undefined = defaultStorage(),
): LegalConsentState {
  if (!storage) return { ...EMPTY_LEGAL_CONSENT };
  try {
    const raw = storage.getItem(LEGAL_STORAGE_KEY);
    if (!raw) return { ...EMPTY_LEGAL_CONSENT };
    const parsed = JSON.parse(raw) as Partial<LegalConsentState> | null;
    if (!parsed || typeof parsed !== "object" || parsed.version !== LEGAL_VERSION) {
      return { ...EMPTY_LEGAL_CONSENT };
    }
    return {
      version: LEGAL_VERSION,
      privacyVisited: parsed.privacyVisited === true,
      termsVisited: parsed.termsVisited === true,
      privacyAcceptedAt: typeof parsed.privacyAcceptedAt === "string" ? parsed.privacyAcceptedAt : null,
      termsAcceptedAt: typeof parsed.termsAcceptedAt === "string" ? parsed.termsAcceptedAt : null,
    };
  } catch {
    return { ...EMPTY_LEGAL_CONSENT };
  }
}

function writeLegalConsent(
  next: LegalConsentState,
  storage: Pick<Storage, "setItem"> | undefined = defaultStorage(),
) {
  if (!storage) return;
  try {
    storage.setItem(LEGAL_STORAGE_KEY, JSON.stringify(next));
    if (typeof window !== "undefined") {
      window.dispatchEvent(new CustomEvent(LEGAL_UPDATED_EVENT, { detail: next }));
    }
  } catch {
    // Storage can be restricted in strict privacy modes.
  }
}

/** Immediately marks a legal document as opened/visited so its auth checkbox unlocks. */
export function markLegalVisited(
  doc: LegalDoc,
  storage: Pick<Storage, "getItem" | "setItem"> | undefined = defaultStorage(),
): LegalConsentState {
  const current = readLegalConsent(storage);
  const next: LegalConsentState =
    doc === "privacy"
      ? { ...current, privacyVisited: true }
      : { ...current, termsVisited: true };
  writeLegalConsent(next, storage);
  return next;
}

/** Marks a legal document as visited AND accepted (broadcasts to open auth tabs via localStorage). */
export function markLegalAccepted(
  doc: LegalDoc,
  storage: Pick<Storage, "getItem" | "setItem"> | undefined = defaultStorage(),
  now: string = new Date().toISOString(),
): LegalConsentState {
  const current = readLegalConsent(storage);
  const next: LegalConsentState =
    doc === "privacy"
      ? { ...current, privacyVisited: true, privacyAcceptedAt: now }
      : { ...current, termsVisited: true, termsAcceptedAt: now };
  writeLegalConsent(next, storage);
  return next;
}

/** Strict visited-first gate: a checkbox cannot be ticked until its document has been opened. */
export function isLegalDocVisited(doc: LegalDoc, state: LegalConsentState): boolean {
  return doc === "privacy"
    ? state.privacyVisited || state.privacyAcceptedAt !== null
    : state.termsVisited || state.termsAcceptedAt !== null;
}

export function isLegalDocAccepted(doc: LegalDoc, state: LegalConsentState): boolean {
  return doc === "privacy"
    ? state.privacyAcceptedAt !== null
    : state.termsAcceptedAt !== null;
}

export function canToggleLegalCheckbox(doc: LegalDoc, state: LegalConsentState): boolean {
  return isLegalDocVisited(doc, state);
}

export function canSubmitAuthWithConsent(privacyChecked: boolean, termsChecked: boolean): boolean {
  return privacyChecked && termsChecked;
}

/**
 * One-time account-backed legal consent gate for existing/legacy accounts:
 * Returns true when `user_metadata.legal_consent_version !== "1.0"`.
 * Returning users who already accepted v1.0 bypass it permanently across devices.
 */
export function shouldShowLegalConsentGate(
  meta: { legal_consent_version?: unknown } | undefined | null,
): boolean {
  return meta?.legal_consent_version !== LEGAL_CONSENT_VERSION;
}

export function parseLegalOrigin(raw: unknown): LegalOrigin | undefined {
  if (typeof raw === "string" && raw in LEGAL_ORIGIN_PATH) return raw as LegalOrigin;
  return undefined;
}

export type LegalBackTarget =
  | { to: "/auth"; search: { mode?: "signup" } }
  | { to: "/" | "/log" | "/daily-care" | "/trends" | "/kaya" | "/profile" | "/settings"; search: Record<string, never> };

/** Resolves a single-click direct destination for `← Back` (never history-looping or open-redirecting). */
export function resolveLegalBackTarget(
  from: LegalOrigin | undefined,
  isSignedIn: boolean,
): LegalBackTarget {
  if (from === "signup") return { to: "/auth", search: { mode: "signup" } };
  if (from === "signin" || from === "auth") return { to: "/auth", search: {} };
  if (from && from in LEGAL_ORIGIN_PATH) {
    const dest = LEGAL_ORIGIN_PATH[from];
    if (dest !== "/auth") return { to: dest, search: {} };
  }
  return isSignedIn ? { to: "/", search: {} } : { to: "/auth", search: {} };
}

export interface CookieRow {
  category: string;
  purpose: string;
  duration: string;
  consentStatus: string;
}

export const COOKIE_POLICY_ROWS: readonly CookieRow[] = [
  {
    category: "Strictly Necessary",
    purpose: "Maintains authenticated user sessions, CSRF security tokens, load balancing, and consent preference state.",
    duration: "Session / Up to 30 days",
    consentStatus: "Always Active",
  },
  {
    category: "Functional Preferences",
    purpose: "Remembers interface settings such as display units (e.g., mg/dL vs. mmol/L), language, and layout preferences.",
    duration: "Up to 12 months",
    consentStatus: "Optional",
  },
  {
    category: "Analytics (Aggregated)",
    purpose: "Helps measure page performance and identify technical errors using aggregated, non-advertising usage metrics.",
    duration: "Up to 12 months",
    consentStatus: "Opt-in Required",
  },
];

export interface DataRightRow {
  right: string;
  description: string;
  howToExercise: string;
  timeline: string;
}

export const DATA_RIGHTS_ROWS: readonly DataRightRow[] = [
  {
    right: "Right to Access",
    description: "Obtain a summary of personal health data processed and the identities of authorised Data Processors sharing the data.",
    howToExercise: "Account Settings → Export Data / Email Grievance Officer",
    timeline: "Within 15–30 days",
  },
  {
    right: "Right to Correction & Updating",
    description: "Correct inaccurate or misleading personal data and update outdated health logs or contact details.",
    howToExercise: "Directly in Profile / Health Log Settings",
    timeline: "Immediate / 7 days",
  },
  {
    right: "Right to Withdraw Consent",
    description: "Revoke consent for processing personal health information or optional communications without penalty.",
    howToExercise: "Account Privacy Settings → Withdraw Consent",
    timeline: "Immediate effect",
  },
  {
    right: "Right to Erasure (Deletion)",
    description: "Request permanent deletion of your account and associated health records when no longer required for legal compliance.",
    howToExercise: "Account Settings → Delete Account / Written Request",
    timeline: "Active purge within 30 days",
  },
  {
    right: "Right to Nominate",
    description: "Nominate another individual to exercise your data rights in the event of death or incapacity.",
    howToExercise: "Account Privacy Settings → Add Nominee",
    timeline: "Immediate upon verification",
  },
];

export interface LegalReference {
  title: string;
  body: string;
}

export const INDIAN_LEGAL_REFERENCES: readonly LegalReference[] = [
  {
    title: "Digital Personal Data Protection Act, 2023 (DPDP Act)",
    body: "Primary legislation governing the processing of digital personal data in India. Establishes obligations for Data Fiduciaries (notice under Section 5, consent under Section 6, children’s data under Section 9, reasonable security safeguards and breach intimation under Section 8) and rights for Data Principals (access, correction, erasure, grievance redressal, and nomination under Sections 11–14).",
  },
  {
    title: "Information Technology Act, 2000 (Section 43A & Section 72A)",
    body: "Provides the foundational legal framework for electronic records, cyber offences, liability for failure to protect sensitive personal data, and punishment for disclosure of information in breach of lawful contract.",
  },
  {
    title: "Information Technology (Reasonable Security Practices and Procedures and Sensitive Personal Data or Information) Rules, 2011",
    body: "Historically classifies physical, physiological, and mental health condition, and medical records/history as Sensitive Personal Data or Information (SPDI), mandating documented security standards and explicit consent.",
  },
  {
    title: "CERT-In Cybersecurity Directions (2022)",
    body: "Issued by the Indian Computer Emergency Response Team under Section 70B(6) of the IT Act, 2000, establishing mandatory reporting timelines for specified cybersecurity incidents and maintenance of ICT system logs within Indian jurisdiction.",
  },
  {
    title: "Ayushman Bharat Digital Mission (ABDM) — Health Data Management Policy",
    body: "Reference framework issued by the National Health Authority (NHA) outlining privacy-by-design, informed consent, and security principles applicable to digital health ecosystems participating in India’s health stack.",
  },
];
