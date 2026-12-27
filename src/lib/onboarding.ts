import { EMPTY_PROFILE, profileFieldsSchema, type Diet, type ProfileFields, type SexChoice } from "./health/profile";

const STORAGE_KEY = "arogyasync.onboarding.pending";

export interface OnboardingPendingRecord {
  userId?: string | undefined;
  email?: string | undefined;
  createdAt: number;
}

const normEmail = (email: string | undefined) => email?.trim().toLowerCase() ?? "";

function readRaw(storage: Pick<Storage, "getItem"> | undefined): OnboardingPendingRecord[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? parsed.filter((r): r is OnboardingPendingRecord => typeof r === "object" && r !== null)
      : [];
  } catch {
    return [];
  }
}

function writeRaw(storage: Pick<Storage, "setItem" | "removeItem"> | undefined, list: OnboardingPendingRecord[]) {
  if (!storage) return;
  try {
    if (list.length === 0) storage.removeItem(STORAGE_KEY);
    else storage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    // Storage can be unavailable in private browsing modes.
  }
}

function defaultStorage(): Storage | undefined {
  return typeof window === "undefined" ? undefined : window.localStorage;
}

/** Records that a brand-new account just signed up and should see guided onboarding once. */
export function markOnboardingPending(
  userId: string | undefined,
  email: string | undefined,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | undefined = defaultStorage(),
) {
  const cleanEmail = normEmail(email);
  if (!userId && !cleanEmail) return;
  const list = readRaw(storage).filter(
    (r) => !(userId && r.userId === userId) && !(cleanEmail && normEmail(r.email) === cleanEmail),
  );
  list.push({
    ...(userId ? { userId } : {}),
    ...(cleanEmail ? { email: cleanEmail } : {}),
    createdAt: Date.now(),
  });
  writeRaw(storage, list);
}

const DRAFT_KEY_PREFIX = "arogyasync.onboarding.draft.";

/**
 * Account-backed onboarding gate using Supabase `user_metadata.onboarding_completed`:
 * - `false` -> ALWAYS lock the account to onboarding (across refreshes, logouts, and devices).
 * - `true` or `undefined` (legacy accounts) -> ALWAYS bypass directly to Overview.
 */
export function shouldShowOnboarding(
  meta: { onboarding_completed?: unknown } | undefined | null,
): boolean {
  return meta?.onboarding_completed === false;
}

/** Saves an in-progress onboarding draft locally so mid-flow refreshes preserve entered values without marking complete. */
export function saveOnboardingDraft(
  userId: string,
  draft: Partial<OnboardingDraft>,
  storage: Pick<Storage, "setItem"> | undefined = defaultStorage(),
) {
  if (!storage || !userId) return;
  try {
    storage.setItem(`${DRAFT_KEY_PREFIX}${userId}`, JSON.stringify(draft));
  } catch {
    // Ignore storage quota/privacy failures.
  }
}

export function loadOnboardingDraft(
  userId: string,
  storage: Pick<Storage, "getItem"> | undefined = defaultStorage(),
): Partial<OnboardingDraft> | null {
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(`${DRAFT_KEY_PREFIX}${userId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    return typeof parsed === "object" && parsed !== null ? (parsed as Partial<OnboardingDraft>) : null;
  } catch {
    return null;
  }
}

export function clearOnboardingDraft(
  userId: string,
  storage: Pick<Storage, "removeItem"> | undefined = defaultStorage(),
) {
  if (!storage || !userId) return;
  try {
    storage.removeItem(`${DRAFT_KEY_PREFIX}${userId}`);
  } catch {
    // Ignore storage failures.
  }
}

/** True ONLY when this exact user has an explicit pending sign-up onboarding flag. */
export function isOnboardingPending(
  userId: string,
  email: string | undefined,
  storage: Pick<Storage, "getItem"> | undefined = defaultStorage(),
): boolean {
  const cleanEmail = normEmail(email);
  return readRaw(storage).some(
    (r) => (userId && r.userId === userId) || (cleanEmail && normEmail(r.email) === cleanEmail),
  );
}

/** Clears onboarding state on completion or on normal existing-user login. */
export function clearOnboardingPending(
  userId: string | undefined,
  email: string | undefined,
  storage: Pick<Storage, "getItem" | "setItem" | "removeItem"> | undefined = defaultStorage(),
) {
  const cleanEmail = normEmail(email);
  const next = readRaw(storage).filter(
    (r) => !(userId && r.userId === userId) && !(cleanEmail && normEmail(r.email) === cleanEmail),
  );
  writeRaw(storage, next);
}

export type OnboardingStepId =
  | "name"
  | "age"
  | "sex"
  | "body"
  | "bloodGroup"
  | "conditions"
  | "medications"
  | "allergies"
  | "diet"
  | "avatar";

export interface OnboardingStepDef {
  id: OnboardingStepId;
  /** Exact ProfileFields keys managed by this step. */
  fields: readonly (keyof ProfileFields)[];
  title: string;
  description: string;
  /** Core clinical parameters are mandatory (no Skip button). */
  optional: boolean;
}

/** Covers 100% of Health Profile parameters in one calm sequential flow with concise 2-sentence guidance. */
export const ONBOARDING_STEPS: readonly OnboardingStepDef[] = [
  {
    id: "name",
    fields: ["name"],
    title: "What should we call you?",
    description:
      "Your name personalizes your ArogyaSync dashboard and appears cleanly on exported doctor-ready PDF summaries. You can update it anytime later from Health Profile.",
    optional: false,
  },
  {
    id: "age",
    fields: ["age"],
    title: "How old are you?",
    description:
      "Age helps calibrate age-appropriate reference ranges across your blood work and vital signs. It also helps our Calorie Counter estimate accurate daily nutrition targets.",
    optional: false,
  },
  {
    id: "sex",
    fields: ["sex"],
    title: "Biological sex",
    description:
      "Several lab markers—including hemoglobin, RBC count, PCV, and HDL cholesterol—have distinct reference ranges by biological sex. This ensures your values are banded accurately.",
    optional: false,
  },
  {
    id: "body",
    fields: ["heightCm", "weightKg"],
    title: "Height and weight",
    description:
      "ArogyaSync uses your height and weight to calculate your BMI and establish a realistic starting baseline in Core Vitals. Switching between metric and imperial updates your inputs instantly.",
    optional: false,
  },
  {
    id: "diet",
    fields: ["diet"],
    title: "Dietary preference",
    description:
      "KayaSaiyam AI checks this setting on every single request so it never recommends forbidden ingredients. Indian Lacto-Vegetarian strictly excludes eggs, meat, poultry, fish, and seafood.",
    optional: false,
  },
  {
    id: "bloodGroup",
    fields: ["bloodGroup"],
    title: "Blood group",
    description:
      "Keeping your blood group on file makes your essential medical basics easy to find during consultations or emergencies. Skip this for now if you aren't sure—you can add it anytime.",
    optional: true,
  },
  {
    id: "conditions",
    fields: ["conditions"],
    title: "Existing conditions",
    description:
      "Knowing conditions like diabetes, hypertension, or thyroid concerns helps KayaSaiyam AI keep every food and lifestyle suggestion safe for you. Select any that apply or add your own below.",
    optional: true,
  },
  {
    id: "medications",
    fields: ["medications"],
    title: "Current medications",
    description:
      "Listing your regular medicines gives helpful context when interpreting lab trends and preparing doctor PDFs. KayaSaiyam AI never recommends starting, stopping, or changing any dose.",
    optional: true,
  },
  {
    id: "allergies",
    fields: ["allergies"],
    title: "Allergies",
    description:
      "Any food or medicine allergies you list are strictly excluded from KayaSaiyam AI meal swaps and diet advice. Add each allergen individually, or skip if you have none.",
    optional: true,
  },
  {
    id: "avatar",
    fields: ["avatar"],
    title: "Profile photo",
    description:
      "Adding a photo personalizes your avatar across the header bar and account menu. Every uploaded photo runs through our private safety check before it is saved.",
    optional: true,
  },
];

/** Concise, medically accurate 1-line contextual notes revealed on selection. */
export const BLOOD_GROUP_NOTE: Record<string, string> = {
  "O-": "Universal red blood cell donor; can receive only O- red cells in emergencies.",
  "O+": "Most common blood group; compatible red cell donor for all Rh-positive types.",
  "A+": "Can receive A+, A-, O+, or O- red cells; helpful context for transfusion readiness.",
  "A-": "Rare Rh-negative type; can donate red cells to A and AB recipients.",
  "B+": "Common across India; can receive B+, B-, O+, or O- red cells.",
  "B-": "Rare Rh-negative type; can donate red cells to B and AB recipients.",
  "AB+": "Universal red blood cell recipient and universal plasma donor.",
  "AB-": "Rarest blood group; universal plasma donor, compatible with Rh-negative red cells.",
};

export const SEX_NOTE: Record<SexChoice, string> = {
  female: "Uses female-specific reference ranges for hemoglobin, RBC, PCV, and HDL cholesterol.",
  male: "Uses male-specific reference ranges for hemoglobin, RBC, PCV, and HDL cholesterol.",
  other: "Shows both male and female reference ranges beside sex-specific markers for clarity.",
};

export const DIET_NOTE: Record<Diet, string> = {
  vegetarian: "Indian Lacto-Vegetarian: strictly excludes eggs, meat, poultry, fish, and seafood.",
  eggetarian: "Includes eggs alongside vegetarian foods; strictly excludes meat, poultry, and fish.",
  vegan: "Strictly plant-based: excludes eggs, meat, fish, dairy (paneer, curd, ghee), and honey.",
  non_vegetarian: "Includes all foods unless restricted by your allergies or medical conditions.",
  jain: "Strict vegetarian with no eggs, meat, fish, onion, garlic, or root vegetables.",
};

export interface OnboardingDraft {
  name: string;
  age: number | null;
  sex: SexChoice | null;
  heightCm: number | null;
  weightKg: number | null;
  bloodGroup: ProfileFields["bloodGroup"];
  conditions: string[];
  medications: string[];
  allergies: string[];
  diet: Diet | null;
  avatar: string | null;
}

/**
 * Single source of truth for enabling `Continue →` / `Finish setup` and blocking empty Enter submits.
 * Even optional steps keep `Continue →` disabled until the user selects/adds a value (users can use `Skip`).
 */
export function isStepReadyToContinue(stepId: OnboardingStepId, draft: OnboardingDraft): boolean {
  switch (stepId) {
    case "name":
      return draft.name.trim().length >= 2;
    case "age":
      return draft.age !== null && Number.isInteger(draft.age) && draft.age >= 1 && draft.age <= 120;
    case "sex":
      return draft.sex !== null;
    case "body":
      return (
        draft.heightCm !== null &&
        Number.isFinite(draft.heightCm) &&
        draft.heightCm >= 50 &&
        draft.heightCm <= 250 &&
        draft.weightKg !== null &&
        Number.isFinite(draft.weightKg) &&
        draft.weightKg >= 2 &&
        draft.weightKg <= 400
      );
    case "diet":
      return draft.diet !== null;
    case "bloodGroup":
      return draft.bloodGroup !== null;
    case "conditions":
      return draft.conditions.length > 0;
    case "medications":
      return draft.medications.length > 0;
    case "allergies":
      return draft.allergies.length > 0;
    case "avatar":
      return draft.avatar !== null;
  }
}

/** Initializes onboarding draft from the saved/sign-up profile without losing any field. */
export function onboardingInitialFields(account: ProfileFields, fallbackName = ""): ProfileFields {
  return {
    ...EMPTY_PROFILE,
    ...account,
    name: account.name.trim() || fallbackName.trim(),
    conditions: [...account.conditions],
    medications: [...account.medications],
    allergies: [...account.allergies],
  };
}

/** Validates a draft before saving through the exact same Health Profile schema. */
export function validateOnboardingFields(fields: ProfileFields): { ok: true; data: ProfileFields } | { ok: false; message: string } {
  const parsed = profileFieldsSchema.safeParse(fields);
  if (parsed.success) return { ok: true, data: parsed.data };
  const first = parsed.error.issues[0];
  return { ok: false, message: first?.message ?? "Please check your profile details." };
}
