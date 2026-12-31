import { z } from "zod";
import { resolveEffectiveDiets } from "./diet";

// The health profile and the app preferences kept in the user's document. Pure rules shared by browser and server.

export const SEX_CHOICES = ["female", "male", "other"] as const;
export type SexChoice = (typeof SEX_CHOICES)[number];

export const BLOOD_GROUPS = ["A+", "A-", "B+", "B-", "O+", "O-", "AB+", "AB-"] as const;

export const COMMON_CONDITIONS = [
  "Type 2 Diabetes",
  "Hypertension",
  "Hypothyroidism",
  "Fatty Liver",
  "High Cholesterol",
  "PCOS",
  "Kidney Disease",
  "Asthma",
] as const;

export const DIETS = ["vegetarian", "eggetarian", "non_vegetarian", "vegan", "jain"] as const;
export type Diet = (typeof DIETS)[number];

export const DIET_LABEL: Record<Diet, string> = {
  vegetarian: "Vegetarian (No eggs)",
  eggetarian: "Eggetarian",
  non_vegetarian: "Non-Vegetarian",
  vegan: "Vegan",
  jain: "Jain",
};

export const DIET_RULE: Record<Diet, string> = {
  vegetarian:
    "Vegetarian (Indian Lacto-Vegetarian): STRICTLY FORBID eggs in all forms (eggs, egg whites, boiled eggs, omelette, egg bhurji, egg mayo, egg-containing bakes), meat, poultry, fish, seafood, gelatin, and bone broth. Recommend rich vegetarian protein alternatives instead (paneer, dal, rajma, chole, chana, sprouts, tofu, soya chunks, curd/dahi, Greek yogurt, besan, peanuts, almonds, seeds).",
  eggetarian:
    "Eggetarian: Vegetarian plus eggs are allowed. STRICTLY FORBID meat, poultry, fish, and seafood.",
  vegan:
    "Vegan: Strictly plant-based. STRICTLY FORBID eggs, meat, poultry, fish, seafood, dairy (milk, paneer, curd, dahi, ghee, butter, cheese, cream, whey), and honey. Recommend plant-based protein alternatives instead (dal, rajma, chole, chana, sprouts, tofu, soya chunks, besan, peanuts, almonds, seeds).",
  non_vegetarian:
    "Non-Vegetarian: All foods are allowed unless restricted by allergies or medical conditions.",
  jain:
    "Jain: Strict vegetarian — STRICTLY FORBID eggs in all forms, meat, poultry, fish, seafood, gelatin, bone broth, and no onion, garlic, potato, carrot, radish, beetroot or other root vegetables.",
};

export const UNSET_DIET_RULE =
  "Dietary preference is not set yet. Default strictly to vegetarian-friendly (Indian Lacto-Vegetarian) options — STRICTLY FORBID eggs in all forms (eggs, egg whites, boiled eggs, omelette, egg bhurji, egg mayo, egg-containing bakes), meat, poultry, fish, seafood, gelatin, and bone broth. When giving food or meal advice, gently note that they can set their dietary preference in Profile/Settings.";

const tags = (each: number, most: number) => z.array(z.string().trim().min(1).max(each)).max(most);

export const profileFieldsSchema = z.object({
  name: z.string().trim().min(2).max(80),
  age: z.number().int().min(1).max(120).nullable(),
  sex: z.enum(SEX_CHOICES).nullable(),
  heightCm: z.number().min(50).max(250).nullable(),
  weightKg: z.number().min(2).max(400).nullable(),
  bloodGroup: z.enum(BLOOD_GROUPS).nullable(),
  conditions: tags(60, 20),
  medications: tags(80, 30),
  allergies: tags(80, 30),
  diet: z.enum(DIETS).nullable(),
  /** A small square picture, kept as a data URL. */
  avatar: z
    .string()
    .max(140_000)
    .regex(/^data:image\/(jpeg|png|webp);base64,[A-Za-z0-9+/=]+$/)
    .nullable(),
});
export type ProfileFields = z.infer<typeof profileFieldsSchema>;

export const settingsSchema = z.object({
  units: z.enum(["metric", "imperial"]),
  glucoseUnit: z.enum(["mgdl", "mmol"]),
  aiStyle: z.enum(["concise", "detailed"]),
});
export type Settings = z.infer<typeof settingsSchema>;
export type GlucoseUnit = Settings["glucoseUnit"];

export const DEFAULT_SETTINGS: Settings = {
  units: "metric",
  glucoseUnit: "mgdl",
  aiStyle: "concise",
};

export const EMPTY_PROFILE: ProfileFields = {
  name: "",
  age: null,
  sex: null,
  heightCm: null,
  weightKg: null,
  bloodGroup: null,
  conditions: [],
  medications: [],
  allergies: [],
  diet: null,
  avatar: null,
};

/** Reads a stored document field by field, so one bad field never hides the rest. */
export function profileFromStored(stored: Record<string, unknown>): ProfileFields {
  const out: Record<string, unknown> = { ...EMPTY_PROFILE };
  for (const key of Object.keys(EMPTY_PROFILE) as (keyof ProfileFields)[]) {
    const parsed = profileFieldsSchema.shape[key].safeParse(stored[key]);
    if (parsed.success) out[key] = parsed.data;
    else if (key === "name" && typeof stored[key] === "string") out[key] = stored[key];
  }
  return out as ProfileFields;
}

export function settingsFromStored(stored: unknown): Settings {
  const given =
    typeof stored === "object" && stored !== null ? (stored as Record<string, unknown>) : {};
  const out: Record<string, unknown> = { ...DEFAULT_SETTINGS };
  for (const key of Object.keys(DEFAULT_SETTINGS) as (keyof Settings)[]) {
    const parsed = settingsSchema.shape[key].safeParse(given[key]);
    if (parsed.success) out[key] = parsed.data;
  }
  return out as Settings;
}

/** Body mass index from height and weight, to one decimal. Absent when either is missing. */
export function bmiOf(
  heightCm: number | null | undefined,
  weightKg: number | null | undefined,
): number | undefined {
  if (!heightCm || !weightKg) return undefined;
  const m = heightCm / 100;
  const bmi = Math.round((weightKg / (m * m)) * 10) / 10;
  return bmi >= 10 && bmi <= 70 ? bmi : undefined;
}

const round1 = (n: number) => Math.round(n * 10) / 10;

/** Derives the weight (kg) matching a logged BMI at the saved height (cm), rounded to 1 decimal. */
export function weightForBmi(heightCm: number, bmi: number): number | undefined {
  if (
    !Number.isFinite(heightCm) ||
    !Number.isFinite(bmi) ||
    heightCm < 50 ||
    heightCm > 250 ||
    bmi < 10 ||
    bmi > 70
  ) {
    return undefined;
  }
  const m = heightCm / 100;
  const target = round1(bmi);
  const raw = round1(target * m * m);
  const candidates = [raw, round1(raw - 0.1), round1(raw + 0.1)].filter((w) => w >= 2 && w <= 400);
  const exact = candidates.find((w) => bmiOf(heightCm, w) === target);
  return exact ?? candidates[0];
}

/**
 * Returns an updated ProfileFields copy when a newly logged/uploaded BMI differs from the
 * profile's computed BMI and a height is available to keep weightKg in sync.
 */
export function syncProfileFromBmi(
  account: ProfileFields,
  bmi: number | undefined,
): ProfileFields | null {
  if (bmi === undefined || !account.heightCm) return null;
  const rounded = round1(bmi);
  if (bmiOf(account.heightCm, account.weightKg) === rounded) return null;
  const nextWeight = weightForBmi(account.heightCm, rounded);
  if (nextWeight === undefined || nextWeight === account.weightKg) return null;
  return { ...account, weightKg: nextWeight };
}

export const kgToLb = (kg: number) => round1(kg * 2.20462);
export const lbToKg = (lb: number) => round1(lb / 2.20462);

export function cmToFtIn(cm: number): { ft: number; inch: number } {
  const total = Math.round(cm / 2.54);
  return { ft: Math.floor(total / 12), inch: total % 12 };
}
export const ftInToCm = (ft: number, inch: number) => round1((ft * 12 + inch) * 2.54);

export const GLUCOSE_UNIT_LABEL: Record<GlucoseUnit, string> = { mgdl: "mg/dL", mmol: "mmol/L" };

/** A blood sugar value stored in mg/dL, written in the chosen unit. */
export function glucoseText(mgdl: number, unit: GlucoseUnit): string {
  return unit === "mmol" ? (mgdl / 18.016).toFixed(1) : String(mgdl);
}

/** Converts every number in a reference range such as "70–100" or "below 140". */
export function glucoseRangeText(range: string, unit: GlucoseUnit): string {
  return unit === "mmol"
    ? range.replace(/\d+(\.\d+)?/g, (n) => glucoseText(Number(n), unit))
    : range;
}

/** The lines about the person that go into KayaSaiyam AI's instructions. */
export function profileContext(p: ProfileFields, s: Settings, chatDiets: readonly Diet[] = [], fallbackBmi?: number): string {
  const bmi = bmiOf(p.heightCm, p.weightKg) ?? fallbackBmi;
  const who = [
    p.age ? `${p.age} years old` : null,
    p.sex === "female" || p.sex === "male" ? p.sex : null,
    bmi !== undefined ? `BMI ${bmi}` : null,
    p.bloodGroup ? `blood group ${p.bloodGroup}` : null,
  ].filter(Boolean);
  const lines = [`PATIENT${who.length ? ` (${who.join(", ")})` : ""}`];
  if (p.conditions.length)
    lines.push(
      `Known conditions: ${p.conditions.join(", ")}. Keep every suggestion safe for these.`,
    );
  if (p.medications.length)
    lines.push(`Current medicines: ${p.medications.join(", ")}. Never suggest changing them.`);
  if (p.allergies.length)
    lines.push(`Allergies (STRICTLY FORBID): ${p.allergies.join(", ")}. Never suggest these or dishes containing them.`);
  const activeDiets = resolveEffectiveDiets(p.diet, chatDiets);
  if (activeDiets.length === 0) {
    lines.push(`DIETARY RULE (NON-NEGOTIABLE): ${UNSET_DIET_RULE}`);
  } else {
    for (const d of activeDiets) {
      lines.push(`DIETARY RULE (NON-NEGOTIABLE): ${DIET_RULE[d]}`);
    }
    lines.push("Every single food, snack, breakfast, meal, and protein suggestion MUST strictly obey this dietary rule.");
  }
  lines.push(
    s.aiStyle === "detailed"
      ? "Reply style: detailed. Explain the reasoning behind each point in plain words, using the upper end of each length given."
      : "Reply style: concise and clinical. Use the lower end of each length given, with no filler.",
  );
  return lines.join("\n");
}
