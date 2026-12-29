import { DEFAULT_REMINDERS, dateShift, localDate, type DoseLog, type Medication } from "./medications";
import { DEFAULT_SETTINGS, type ProfileFields, type Settings } from "./profile";
import { buildSeed } from "./seed";
import type { CalorieLog } from "./calories";
import type { Entry } from "./types";

/**
 * Completely isolated, session-scoped Demo Mode sandbox.
 * Never authenticates against Supabase, never queries real user tables,
 * and never creates live emergency QR tokens or caregiver links.
 */

export const DEMO_SESSION_KEY = "arogyasync.demo.v1";
export const DEMO_USER_ID = "00000000-0000-4000-8000-00000000de00";
export const DEMO_EMAIL = "demo@arogyasync.example";

export function isDemoActive(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.sessionStorage.getItem(DEMO_SESSION_KEY) === "1";
  } catch {
    return false;
  }
}

export function enterDemoMode(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.setItem(DEMO_SESSION_KEY, "1");
  } catch {
    // Private browsing fallback handled cleanly in caller.
  }
}

export function exitDemoMode(): void {
  if (typeof window === "undefined") return;
  try {
    window.sessionStorage.removeItem(DEMO_SESSION_KEY);
  } catch {
    // Ignore storage errors.
  }
}

export interface DemoDataset {
  profile: ProfileFields;
  settings: Settings;
  entries: Entry[];
  medications: Medication[];
  logs: DoseLog[];
  reminders: typeof DEFAULT_REMINDERS;
  calorieLogs: CalorieLog[];
}

/** Deterministic, realistic Indian household demo dataset (read-only / session-scoped). */
export function buildDemoDataset(now = new Date()): DemoDataset {
  const today = localDate(now);
  const startDate = dateShift(today, -14);

  const profile: ProfileFields = {
    name: "Aarav Deshmukh (Demo)",
    age: 42,
    sex: "male",
    heightCm: 174,
    weightKg: 76,
    bloodGroup: "O+",
    conditions: ["Type 2 Diabetes", "Hypertension"],
    medications: ["Metformin 500 mg", "Telmisartan 40 mg"],
    allergies: ["Penicillin", "Shellfish"],
    diet: "vegetarian",
    avatar: null,
  };

  const medications: Medication[] = [
    {
      id: "11111111-1111-4111-8111-111111111101",
      name: "Metformin (sample)",
      dosage: "500 mg · 1 tablet",
      dosePattern: "1-0-1",
      mealTiming: "After meal",
      times: ["08:30", "20:30"],
      startDate,
      durationDays: 30,
      notes: "Sample demo schedule — after breakfast and dinner with water.",
      paused: false,
      sample: true,
    },
    {
      id: "11111111-1111-4111-8111-111111111102",
      name: "Telmisartan (sample)",
      dosage: "40 mg · 1 tablet",
      dosePattern: "OD",
      mealTiming: "After meal",
      times: ["09:00"],
      startDate,
      durationDays: 30,
      notes: "Sample morning blood-pressure routine.",
      paused: false,
      sample: true,
    },
    {
      id: "11111111-1111-4111-8111-111111111103",
      name: "Vitamin D3 (sample)",
      dosage: "1000 IU · 1 capsule",
      dosePattern: "OD",
      mealTiming: "After meal",
      times: ["13:30"],
      startDate,
      durationDays: 60,
      notes: "Sample supplement after lunch.",
      paused: false,
      sample: true,
    },
  ];

  const logs: DoseLog[] = [];
  for (let i = 13; i >= 0; i--) {
    const day = dateShift(today, -i);
    for (const m of medications) {
      for (const time of m.times) {
        // Leave a realistic couple of skipped/pending doses for adherence visualization.
        const skipped = i === 3 && time === "20:30";
        const pending = i === 0 && time > "12:00";
        if (pending) continue;
        logs.push({
          id: `${DEMO_USER_ID}:${m.id}:${day}:${time}`,
          medicationId: m.id,
          date: day,
          time,
          status: skipped ? "skipped" : "taken",
          snoozedUntil: null,
          updatedAt: `${day}T${time}:00.000Z`,
        });
      }
    }
  }

  const calorieLogs: CalorieLog[] = Array.from({ length: 7 }, (_, i) => {
    const day = dateShift(today, -i);
    return {
      id: `22222222-2222-4222-8222-22222222220${i + 1}`,
      date: day,
      recordedAt: `${day}T13:30:00.000Z`,
      mealType: "lunch",
      source: "manual",
      items: [
        {
          foodId: "roti",
          name: "Whole Wheat Roti",
          quantity: 2,
          unit: "2 pieces",
          grams: 80,
          nutrients: {
            calories: 210,
            protein: 6.4,
            carbs: 38,
            fat: 2.2,
            fiber: 5.4,
            iron: 1.6,
            calcium: 26,
            vitaminD: 0,
            vitaminB12: 0,
            vitaminC: 0,
            zinc: 1.1,
          },
        },
        {
          foodId: "dal_tadka",
          name: "Dal Tadka",
          quantity: 1,
          unit: "1 bowl / katori",
          grams: 150,
          nutrients: {
            calories: 165,
            protein: 7.5,
            carbs: 22,
            fat: 5.2,
            fiber: 4.5,
            iron: 2.1,
            calcium: 35,
            vitaminD: 0,
            vitaminB12: 0,
            vitaminC: 2.5,
            zinc: 0.9,
          },
        },
      ],
      totals: {
        calories: 375,
        protein: 13.9,
        carbs: 60,
        fat: 7.4,
        fiber: 9.9,
        iron: 3.7,
        calcium: 61,
        vitaminD: 0,
        vitaminB12: 0,
        vitaminC: 2.5,
        zinc: 2.0,
      },
      note: "Sample demo meal log",
    };
  });

  return {
    profile,
    settings: DEFAULT_SETTINGS,
    entries: buildSeed(now),
    medications,
    logs,
    reminders: DEFAULT_REMINDERS,
    calorieLogs,
  };
}
