/**
 * Centralized clinical attribution, reference-source, and AI processing disclosures.
 * Update `MEDICAL_REVIEWER` here when an MBBS/MD reviewer is onboarded so every screen stays aligned.
 */

export interface ReviewerCredit {
  name: string;
  credentials: string;
  role: string;
  scope: string;
}

export const UX_LITERACY_REVIEWER: ReviewerCredit = {
  name: "Dr. Prateek Jain",
  credentials: "BHMS",
  role: "Senior Homeopathic Consultant",
  scope: "Health literacy & UX review",
};

/** Optional MBBS/MD clinical reviewer slot — set to add medical sign-off across the app from one place. */
export const MEDICAL_REVIEWER: ReviewerCredit | null = null;

export const REFERENCE_GUIDELINES = "WHO, AHA, and ICMR-NIN";

function formatCompact(ux: ReviewerCredit, medical: ReviewerCredit | null): string {
  return medical
    ? `Health literacy & UX reviewed by ${ux.name}, ${ux.credentials}; clinical content reviewed by ${medical.name}, ${medical.credentials}. Reference ranges follow ${REFERENCE_GUIDELINES} guidelines. ArogyaSync supports conversations with your doctor and does not diagnose.`
    : `Health literacy & UX reviewed by ${ux.name}, ${ux.credentials}. Reference ranges follow ${REFERENCE_GUIDELINES} guidelines. ArogyaSync supports conversations with your doctor and does not diagnose.`;
}

function formatFooterShort(ux: ReviewerCredit, medical: ReviewerCredit | null): string {
  return medical
    ? `Built by ByteForce. UX reviewed by ${ux.name}, ${ux.credentials}. Clinical review by ${medical.name}, ${medical.credentials}. Reference ranges follow ${REFERENCE_GUIDELINES} guidelines. Does not diagnose.`
    : `Built by ByteForce. Health literacy & UX reviewed by ${ux.name}, ${ux.credentials}. Reference ranges follow ${REFERENCE_GUIDELINES} guidelines. ArogyaSync supports conversations with your doctor and does not diagnose.`;
}

export const REVIEWER_COMPACT_TEXT = formatCompact(UX_LITERACY_REVIEWER, MEDICAL_REVIEWER);
export const REVIEWER_FOOTER_SHORT = formatFooterShort(UX_LITERACY_REVIEWER, MEDICAL_REVIEWER);

export const DATA_RESIDENCY_BADGE_LABEL = "Stored in Mumbai (ap-south-1)";

export const GROQ_DISCLOSURE = {
  title: "Where your data is stored vs. processed",
  storedSummary:
    "Core health records, profiles, medication logs, and uploaded report files are stored in Supabase Mumbai (ap-south-1) with Row Level Security (RLS).",
  aiSummary:
    "When you use AI features (KayaSaiyam AI, report safety checks & parsing, meal photo estimation, or food lookup), only the specific request payload needed for inference is sent to Groq's external inference API.",
  neverSent:
    "Account passwords, unrelated records, and other family members' profiles are never sent to Groq.",
  shortNotice:
    "AI inference uses Groq (external to Mumbai storage) with only this request's content — never your password or unrelated records.",
} as const;
