import type { Medication } from "./medications";

/**
 * Assistive (non-diagnostic) care-coordination guardrails for medication reminders.
 * Surfaces plain timing cues and non-blocking duplicate active-ingredient notices only.
 */

export const SAFETY_DISCLAIMER =
  "Assistive care coordination only — not a clinical diagnosis, interaction check, or prescribing advice. Confirm changes with your doctor or pharmacist.";

export interface TimingCue {
  id: "after_food" | "empty_stomach" | "with_water" | "anytime";
  short: string;
  detail: string;
}

const WATER_HINT = /\b(water|paani|pani|hydrate|full glass|swallow whole)\b/i;
const EMPTY_STOMACH_HINT = /\b(empty stomach|khali pet|khaali pet|before breakfast|before meal|before food|fasting|thyro|levothyrox|eltroxin|pan[\s-]?d?|pantop|omepraz|rabepraz)\b/i;
const AFTER_FOOD_HINT = /\b(after meal|after food|with food|khane ke baad|post[\s-]?meal)\b/i;

/** Returns calm, practical timing cues derived strictly from the saved schedule and notes. */
export function medicationTimingCues(
  med: Pick<Medication, "name" | "mealTiming" | "notes">,
): TimingCue[] {
  const cues: TimingCue[] = [];
  const text = `${med.name} ${med.notes}`;

  if (med.mealTiming === "Before meal") {
    cues.push({
      id: "empty_stomach",
      short: "Empty stomach / before food",
      detail: "Entered as before a meal — follow the exact gap written on your prescription.",
    });
  } else if (med.mealTiming === "After meal") {
    cues.push({
      id: "after_food",
      short: "After food",
      detail: "Entered to be taken after eating — helps remind your routine around meals.",
    });
  } else if (EMPTY_STOMACH_HINT.test(text)) {
    cues.push({
      id: "empty_stomach",
      short: "Check empty-stomach timing",
      detail: "Many similar entries are taken before food; double-check your prescription label.",
    });
  } else if (AFTER_FOOD_HINT.test(text)) {
    cues.push({
      id: "after_food",
      short: "After food",
      detail: "Your notes mention taking this after food.",
    });
  } else {
    cues.push({
      id: "anytime",
      short: "With or without food",
      detail: "No meal timing recorded. Confirm with your doctor or pharmacist if unsure.",
    });
  }

  if (WATER_HINT.test(text) || cues[0]?.id !== "anytime") {
    cues.push({
      id: "with_water",
      short: "With water",
      detail: "Take with a glass of plain water unless your prescription says otherwise.",
    });
  }

  return cues;
}

/**
 * Common generic active-ingredient groups mapped from widely used Indian & international
 * brand/salt names. Normalizes casing, punctuation, dosage numbers, and extra whitespace.
 */
const INGREDIENT_ALIASES: Record<string, readonly string[]> = {
  paracetamol: ["paracetamol", "acetaminophen", "pcm", "dolo", "crocin", "calpol", "pacimol", "p500", "p650", "sumo", "combiflam", "meftal forte", "saridon"],
  ibuprofen: ["ibuprofen", "brufen", "combiflam", "ibugesic"],
  diclofenac: ["diclofenac", "voveran", "dynapar", "volini"],
  aspirin: ["aspirin", "acetylsalicylic", "ecosprin", "disprin"],
  metformin: ["metformin", "glycomet", "glucophage", "cetapin", "glyciphage", "gemer", "istamet", "janumet"],
  glimepiride: ["glimepiride", "amaryl", "glimy", "gemer", "glimisave"],
  sitagliptin: ["sitagliptin", "januvia", "janumet", "istavel", "istamet"],
  pantoprazole: ["pantoprazole", "pantocid", "pan d", "pan 40", "pan40", "pantodac", "pantop"],
  omeprazole: ["omeprazole", "omez", "ocid"],
  rabeprazole: ["rabeprazole", "rabeloc", "razo", "rabekind"],
  levothyroxine: ["levothyroxine", "thyronorm", "eltroxin", "thyrox"],
  atorvastatin: ["atorvastatin", "atorva", "lipitor", "storvas", "tonact", "rozucor"],
  rosuvastatin: ["rosuvastatin", "rosuvas", "crestor", "rozat"],
  amlodipine: ["amlodipine", "amlong", "stamlo", "amlokind", "telma am"],
  telmisartan: ["telmisartan", "telma", "telvas", "telsartan", "cresar"],
  losartan: ["losartan", "losar", "repace"],
  vitamin_d3: ["cholecalciferol", "vitamin d3", "vit d3", "vitamin d", "vit d", "uprise d3", "d rise", "calcirol"],
  vitamin_b12: ["methylcobalamin", "cyanocobalamin", "vitamin b12", "vit b12", "neurobion", "mecobalamin"],
  iron: ["ferrous", "iron", "orofer", "autrin", "dexorange", "fefol"],
  calcium: ["calcium", "shelcal", "cipcal", "gemcal"],
  cetirizine: ["cetirizine", "levocetirizine", "cetzine", "alerid", "okacet", "montair lc"],
  montelukast: ["montelukast", "montair", "montek"],
  azithromycin: ["azithromycin", "azee", "azithral"],
  amoxicillin: ["amoxicillin", "amoxycillin", "augmentin", "mox", "clav"],
};

const INGREDIENT_LABEL: Record<string, string> = {
  paracetamol: "Paracetamol",
  ibuprofen: "Ibuprofen",
  diclofenac: "Diclofenac",
  aspirin: "Aspirin",
  metformin: "Metformin",
  glimepiride: "Glimepiride",
  sitagliptin: "Sitagliptin",
  pantoprazole: "Pantoprazole",
  omeprazole: "Omeprazole",
  rabeprazole: "Rabeprazole",
  levothyroxine: "Levothyroxine",
  atorvastatin: "Atorvastatin",
  rosuvastatin: "Rosuvastatin",
  amlodipine: "Amlodipine",
  telmisartan: "Telmisartan",
  losartan: "Losartan",
  vitamin_d3: "Vitamin D3",
  vitamin_b12: "Vitamin B12",
  iron: "Iron supplement",
  calcium: "Calcium supplement",
  cetirizine: "Cetirizine / Levocetirizine",
  montelukast: "Montelukast",
  azithromycin: "Azithromycin",
  amoxicillin: "Amoxicillin",
};

/** Strips punctuation, diacritics, extra whitespace, and lowercases for resilient matching. */
export function normalizeMedicineText(raw: string): string {
  return raw
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/\s+/g, " ");
}

function escapeRegExp(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Identifies known active-ingredient keys appearing in a medicine name or note string. */
export function detectActiveIngredients(name: string, notes = ""): string[] {
  const hay = normalizeMedicineText(`${name} ${notes}`);
  if (!hay) return [];
  const compact = hay.replace(/\s+/g, "");
  const found = new Set<string>();

  for (const [ingredient, aliases] of Object.entries(INGREDIENT_ALIASES)) {
    for (const alias of aliases) {
      const normAlias = normalizeMedicineText(alias);
      if (!normAlias) continue;
      const wordRe = new RegExp(`(?:^| )${escapeRegExp(normAlias)}(?:$| )`);
      if (wordRe.test(hay)) {
        found.add(ingredient);
        break;
      }
      // Handle jammed forms like "Dolo650", "Pan40", "VitD3" (only for multi-char tokens >= 4 chars).
      const compactAlias = normAlias.replace(/\s+/g, "");
      if (compactAlias.length >= 4 && compact.includes(compactAlias)) {
        found.add(ingredient);
        break;
      }
    }
  }
  return [...found];
}

export interface DuplicateIngredientWarning {
  ingredientKey: string;
  ingredientLabel: string;
  existingNames: string[];
  message: string;
}

/**
 * Finds non-blocking duplicate name or active-ingredient overlaps against active (non-paused)
 * reminders. Never blocks saving — purely informational for care coordination.
 */
export function findDuplicateIngredients(
  candidate: { id?: string; name: string; notes?: string },
  existing: readonly Pick<Medication, "id" | "name" | "notes" | "paused">[],
): DuplicateIngredientWarning[] {
  const normCandidate = normalizeMedicineText(candidate.name);
  if (!normCandidate) return [];
  const active = existing.filter((m) => !m.paused && m.id !== candidate.id);
  const candidateKeys = detectActiveIngredients(candidate.name, candidate.notes ?? "");

  const byKey = new Map<string, { label: string; names: Set<string> }>();
  for (const key of candidateKeys) {
    for (const med of active) {
      if (detectActiveIngredients(med.name, med.notes).includes(key)) {
        const entry = byKey.get(key) ?? {
          label: INGREDIENT_LABEL[key] ?? key,
          names: new Set<string>(),
        };
        entry.names.add(med.name);
        byKey.set(key, entry);
      }
    }
  }

  // Fallback: catch exact normalized name duplicates even for unlisted/uncommon medicines.
  if (byKey.size === 0) {
    const baseName = normCandidate.replace(/\b\d+\s*(?:mg|mcg|g|ml|iu|tab|tabs|tablet|tablets|cap|caps)?\b/g, "").replace(/\s+/g, " ").trim();
    if (baseName.length >= 3) {
      const sameNames = active
        .filter((m) => {
          const other = normalizeMedicineText(m.name)
            .replace(/\b\d+\s*(?:mg|mcg|g|ml|iu|tab|tabs|tablet|tablets|cap|caps)?\b/g, "")
            .replace(/\s+/g, " ")
            .trim();
          return other === baseName;
        })
        .map((m) => m.name);
      if (sameNames.length > 0) {
        byKey.set(`name:${baseName}`, {
          label: candidate.name.trim(),
          names: new Set(sameNames),
        });
      }
    }
  }

  return [...byKey.entries()].map(([ingredientKey, { label, names }]) => {
    const existingNames = [...names];
    return {
      ingredientKey,
      ingredientLabel: label,
      existingNames,
      message: `Possible overlap with ${existingNames.join(", ")} (${label}). Confirm with your doctor or pharmacist before changing anything.`,
    };
  });
}
