import { EMPTY_PROFILE, profileFieldsSchema, type ProfileFields } from "./health/profile";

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
  optional: boolean;
}

/** Covers 100% of Health Profile parameters in one calm sequential flow. */
export const ONBOARDING_STEPS: readonly OnboardingStepDef[] = [
  {
    id: "name",
    fields: ["name"],
    title: "What should we call you?",
    description: "Used to personalize your health dashboard and doctor-ready PDF summaries.",
    optional: false,
  },
  {
    id: "age",
    fields: ["age"],
    title: "How old are you?",
    description: "Helps calibrate clinical reference ranges and daily nutrition targets.",
    optional: true,
  },
  {
    id: "sex",
    fields: ["sex"],
    title: "Biological sex",
    description: "Markers like hemoglobin and HDL use sex-specific reference ranges.",
    optional: true,
  },
  {
    id: "body",
    fields: ["heightCm", "weightKg"],
    title: "Height and weight",
    description: "Used to calculate your BMI and keep Core Vitals accurate.",
    optional: true,
  },
  {
    id: "bloodGroup",
    fields: ["bloodGroup"],
    title: "Blood group",
    description: "Keeps your essential medical profile complete and easy to reference.",
    optional: true,
  },
  {
    id: "conditions",
    fields: ["conditions"],
    title: "Existing conditions",
    description: "Helps KayaSaiyam AI keep every suggestion safe for your health history.",
    optional: true,
  },
  {
    id: "medications",
    fields: ["medications"],
    title: "Current medications",
    description: "Gives context when reading reports; we never suggest changing your dose.",
    optional: true,
  },
  {
    id: "allergies",
    fields: ["allergies"],
    title: "Allergies",
    description: "Strictly excluded from every food and meal suggestion from KayaSaiyam AI.",
    optional: true,
  },
  {
    id: "diet",
    fields: ["diet"],
    title: "Dietary preference",
    description: "Ensures KayaSaiyam AI strictly follows your diet with no forbidden ingredients.",
    optional: true,
  },
  {
    id: "avatar",
    fields: ["avatar"],
    title: "Profile photo",
    description: "Adds a familiar avatar to your header and account menu.",
    optional: true,
  },
];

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
