import { z } from "zod";
import { FOOD_DATABASE, MEAL_TYPES, type CalorieLogInput, type FoodItem, type MealType } from "./calories";
import { dateShift, localDate, timeSchema, type Medication } from "./medications";

/**
 * Pure schemas, Indian-food resolver, and Hinglish/English time normalizer for
 * Voice-to-Action in KayaSaiyam AI. Shared by browser, Cloudflare Worker, and tests.
 */

export const voiceMealActionSchema = z
  .object({
    kind: z.literal("log_meal"),
    mealType: z.enum(MEAL_TYPES),
    dateOffsetDays: z.number().int().min(-7).max(0).default(0),
    items: z
      .array(
        z.object({
          query: z.string().trim().min(1).max(80),
          quantity: z.number().finite().positive().max(20).default(1),
          unit: z.string().trim().min(1).max(30).optional(),
        }),
      )
      .min(1)
      .max(10),
    note: z.string().trim().max(180).optional(),
  })
  .strict();

export const voiceReminderActionSchema = z
  .object({
    kind: z.literal("schedule_reminder"),
    name: z.string().trim().min(1).max(80),
    dosage: z.string().trim().min(1).max(60).default("1 tablet"),
    times: z.array(timeSchema).min(1).max(4).optional(),
    startDateOffsetDays: z.number().int().min(0).max(30).default(0),
    durationDays: z.number().int().min(1).max(365).default(7),
    mealTiming: z.enum(["Before meal", "After meal", "Anytime"]).default("Anytime"),
    ambiguousTime: z.boolean().default(false),
    notes: z.string().trim().max(240).default(""),
  })
  .strict();

export const voiceActionSchema = z.discriminatedUnion("kind", [
  voiceMealActionSchema,
  voiceReminderActionSchema,
]);

export type VoiceMealAction = z.infer<typeof voiceMealActionSchema>;
export type VoiceReminderAction = z.infer<typeof voiceReminderActionSchema>;
export type VoiceAction = z.infer<typeof voiceActionSchema>;

export const voiceActionPlanSchema = z
  .object({
    actions: z.array(voiceActionSchema).max(6).default([]),
    needsClarification: z.boolean().default(false),
    clarification: z.string().trim().max(240).default(""),
    confirmation: z.string().trim().min(1).max(260),
    isActionRequest: z.boolean().default(true),
  })
  .strict();

export type VoiceActionPlan = z.infer<typeof voiceActionPlanSchema>;

const AMBIGUOUS_TIME_RE = /\b(kal\s+subah|kal\s+shaam|kal\s+raat|aaj\s+subah|aaj\s+shaam|aaj\s+raat|subah|shaam|dopahar|raat|tomorrow\s+morning|tomorrow\s+evening|tomorrow\s+night|tonight|morning|evening|afternoon|night)\b/i;
const EXPLICIT_CLOCK_RE = /\b([01]?\d|2[0-3])(?::([0-5]\d))?\s*(am|pm|baje)?\b/i;

/**
 * Checks whether a transcript contains a relative/ambiguous Hinglish or English time phrase
 * (e.g., "kal subah", "aaj raat") without an exact numeric clock time.
 */
export function hasAmbiguousTimePhrase(transcript: string): boolean {
  const lower = transcript.toLowerCase();
  if (!AMBIGUOUS_TIME_RE.test(lower)) return false;
  // Treat explicit "8 baje", "08:00", "9 pm", "7:30 am" as concrete clock times.
  const explicit = /\b([01]?\d|2[0-3])\s*:\s*([0-5]\d)\b|\b([1-9]|1[0-2])\s*(am|pm|baje)\b/i;
  return !explicit.test(lower);
}

/** Suggests safe editable default clock time(s) for relative Hinglish/English phrases. */
export function suggestTimeFromPhrase(transcript: string): {
  time: string;
  offsetDays: number;
  ambiguous: boolean;
} {
  const lower = transcript.toLowerCase();
  const offsetDays = /\b(kal|tomorrow)\b/.test(lower) ? 1 : 0;

  const hhmm = /\b([01]?\d|2[0-3]):([0-5]\d)\b/.exec(lower);
  if (hhmm) {
    return {
      time: `${String(hhmm[1]).padStart(2, "0")}:${hhmm[2]}`,
      offsetDays,
      ambiguous: false,
    };
  }
  const baje = /\b([1-9]|1[0-2])\s*(am|pm|baje)\b/i.exec(lower);
  if (baje) {
    let h = Number(baje[1]);
    const unit = (baje[2] ?? "").toLowerCase();
    if (unit === "pm" && h < 12) h += 12;
    else if (unit === "am" && h === 12) h = 0;
    else if (unit === "baje") {
      if (/\b(raat|shaam|evening|night)\b/.test(lower) && h < 12) h += 12;
      else if (/\b(dopahar|afternoon)\b/.test(lower) && h >= 1 && h <= 5) h += 12;
    }
    return { time: `${String(h).padStart(2, "0")}:00`, offsetDays, ambiguous: false };
  }

  if (/\b(subah|morning)\b/.test(lower)) return { time: "08:00", offsetDays, ambiguous: true };
  if (/\b(dopahar|afternoon)\b/.test(lower)) return { time: "14:00", offsetDays, ambiguous: true };
  if (/\b(shaam|evening)\b/.test(lower)) return { time: "18:00", offsetDays, ambiguous: true };
  if (/\b(raat|night|tonight)\b/.test(lower)) return { time: "21:00", offsetDays, ambiguous: true };
  return { time: "08:00", offsetDays, ambiguous: EXPLICIT_CLOCK_RE.test(lower) ? false : true };
}

/** Matches a spoken food query against the curated Indian food database (returns null if unknown). */
export function matchSpokenFood(query: string): FoodItem | null {
  const norm = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  if (!norm) return null;

  let best: { food: FoodItem; score: number } | null = null;
  for (const food of FOOD_DATABASE) {
    const candidates = [food.name.toLowerCase(), ...food.aliases.map((a) => a.toLowerCase())];
    for (const c of candidates) {
      let score = 0;
      if (c === norm) score = 100;
      else if (c.includes(norm) || norm.includes(c)) score = 70 + Math.min(20, norm.length);
      else {
        const words = norm.split(" ").filter((w) => w.length >= 3);
        const hits = words.filter((w) => c.includes(w)).length;
        if (hits > 0 && words.length > 0) score = Math.round((hits / words.length) * 60);
      }
      if (score > (best?.score ?? 0)) best = { food, score };
    }
  }
  return best && best.score >= 45 ? best.food : null;
}

/** Builds a validated CalorieLogInput from a parsed VoiceMealAction using the curated DB. */
export function buildCalorieLogFromVoice(
  action: VoiceMealAction,
  id: string,
  baseDate: string = localDate(),
): { input: CalorieLogInput; unmatched: string[] } | null {
  const unmatched: string[] = [];
  const items: CalorieLogInput["items"] = [];
  for (const req of action.items) {
    const match = matchSpokenFood(req.query);
    if (!match) {
      unmatched.push(req.query);
      continue;
    }
    const mult = Math.min(20, Math.max(0.25, req.quantity));
    const scale = (v: number) => Math.round(v * mult * 100) / 100;
    items.push({
      foodId: match.id,
      name: match.name,
      quantity: mult,
      unit: req.unit?.slice(0, 40) || match.servingLabel,
      grams: Math.round(match.servingGrams * mult),
      nutrients: {
        calories: Math.round(match.nutrients.calories * mult),
        protein: scale(match.nutrients.protein),
        carbs: scale(match.nutrients.carbs),
        fat: scale(match.nutrients.fat),
        fiber: scale(match.nutrients.fiber),
        iron: scale(match.nutrients.iron),
        calcium: Math.round(match.nutrients.calcium * mult),
        vitaminD: scale(match.nutrients.vitaminD),
        vitaminB12: scale(match.nutrients.vitaminB12),
        vitaminC: scale(match.nutrients.vitaminC),
        zinc: scale(match.nutrients.zinc),
      },
    });
  }
  if (items.length === 0) return null;
  const date = dateShift(baseDate, action.dateOffsetDays);
  return {
    input: {
      id,
      date,
      recordedAt: new Date().toISOString(),
      mealType: action.mealType,
      source: "manual",
      items,
      note: action.note ?? "Logged via Voice-to-Action",
    },
    unmatched,
  };
}

/** Builds a validated Medication draft from a parsed VoiceReminderAction. */
export function buildMedicationFromVoice(
  action: VoiceReminderAction,
  id: string,
  baseDate: string = localDate(),
): { medication: Medication; usedDefaultTime: boolean } {
  const times =
    action.times && action.times.length > 0
      ? [...new Set(action.times)].slice(0, 4)
      : ["08:00"];
  const dosePattern: Medication["dosePattern"] =
    times.length === 1 ? "OD" : times.length === 2 ? "BD" : times.length === 3 ? "TID" : "Custom";
  return {
    medication: {
      id,
      name: action.name.slice(0, 80),
      dosage: action.dosage.slice(0, 60),
      dosePattern,
      mealTiming: action.mealTiming,
      times,
      startDate: dateShift(baseDate, action.startDateOffsetDays),
      durationDays: action.durationDays,
      notes: action.notes.slice(0, 300),
      paused: false,
      sample: false,
    },
    usedDefaultTime: !action.times || action.times.length === 0 || action.ambiguousTime,
  };
}

/** Quick heuristic check so plain health questions go straight to normal KayaSaiyam chat. */
export function looksLikeVoiceAction(transcript: string): boolean {
  const t = transcript.toLowerCase();
  const mealCue = /\b(khaya|khaa|khai|liya|piya|ate|had|log|add)\b.*\b(roti|dal|chawal|rice|poha|idli|dosa|paratha|chai|milk|doodh|paneer|egg|anda|breakfast|lunch|dinner|snack|nashta|khana|khane|samosa|sabzi|curd|dahi|banana|kela|apple|seb|chilla|upma|khichdi|omelette|bowl|katori|plate|glass)\b/i;
  const medCue = /\b(remind|reminder|yaad|alarm|schedule|tablet|pill|medicine|dawai|goli|capsule|dose)\b/i;
  return mealCue.test(t) || medCue.test(t);
}

/** Infers meal type from transcript keywords or current local hour. */
export function inferMealType(transcript: string, now = new Date()): MealType {
  const t = transcript.toLowerCase();
  if (/\b(breakfast|nashta|subah|morning)\b/.test(t)) return "breakfast";
  if (/\b(lunch|dopahar|afternoon)\b/.test(t)) return "lunch";
  if (/\b(dinner|raat|night)\b/.test(t)) return "dinner";
  if (/\b(snack|chai|shaam|evening)\b/.test(t)) return "snacks";
  const h = now.getHours();
  if (h < 11) return "breakfast";
  if (h < 16) return "lunch";
  if (h < 19) return "snacks";
  return "dinner";
}
