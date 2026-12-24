import { z } from "zod";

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

export const DIETS = ["vegetarian", "eggetarian", "non_vegetarian", "jain"] as const;
export type Diet = (typeof DIETS)[number];

export const DIET_LABEL: Record<Diet, string> = {
  vegetarian: "Vegetarian",
  eggetarian: "Eggetarian",
  non_vegetarian: "Non-Vegetarian",
  jain: "Jain",
};

const DIET_RULE: Record<Diet, string> = {
  vegetarian: "vegetarian: no meat, fish or eggs",
  eggetarian: "eggetarian: eggs are fine, no meat or fish",
  non_vegetarian: "non-vegetarian: home-cooked egg, chicken and fish dishes are fine",
  jain: "Jain: no meat, fish or eggs, and no onion, garlic, potato, carrot or other root vegetables",
};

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
export function profileContext(p: ProfileFields, s: Settings): string {
  const bmi = bmiOf(p.heightCm, p.weightKg);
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
  if (p.allergies.length) lines.push(`Allergies: ${p.allergies.join(", ")}. Never suggest these.`);
  if (p.diet) lines.push(`Diet is ${DIET_RULE[p.diet]}. Every food suggestion must fit this.`);
  lines.push(
    s.aiStyle === "detailed"
      ? "Reply style: detailed. Explain the reasoning behind each point in plain words, using the upper end of each length given."
      : "Reply style: concise and clinical. Use the lower end of each length given, with no filler.",
  );
  return lines.join("\n");
}
