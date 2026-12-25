import type { Diet } from "./profile";

// Pure dietary restriction detection and compliance validation shared by server and tests.

export interface DietaryCheckResult {
  ok: boolean;
  violations: string[];
}

const MEAT_AND_SEAFOOD: readonly { label: string; pattern: RegExp }[] = [
  { label: "chicken", pattern: /\bchicken\b/gi },
  { label: "mutton", pattern: /\bmutton\b/gi },
  { label: "lamb", pattern: /\blamb\b/gi },
  { label: "beef", pattern: /\bbeef\b/gi },
  { label: "pork", pattern: /\bpork\b/gi },
  { label: "bacon", pattern: /\bbacon\b/gi },
  { label: "ham", pattern: /\bham\b/gi },
  { label: "turkey", pattern: /\bturkey\b/gi },
  { label: "duck", pattern: /\bduck\b/gi },
  { label: "poultry", pattern: /\bpoultry\b/gi },
  { label: "meat", pattern: /\bmeats?\b/gi },
  { label: "meatball", pattern: /\bmeatballs?\b/gi },
  { label: "steak", pattern: /\bsteaks?\b/gi },
  { label: "sausage", pattern: /\bsausages?\b/gi },
  { label: "salami", pattern: /\bsalami\b/gi },
  { label: "pepperoni", pattern: /\bpepperoni\b/gi },
  { label: "fish", pattern: /\bfish(?:es)?\b/gi },
  { label: "salmon", pattern: /\bsalmon\b/gi },
  { label: "tuna", pattern: /\btuna\b/gi },
  { label: "sardine", pattern: /\bsardines?\b/gi },
  { label: "mackerel", pattern: /\bmackerel\b/gi },
  { label: "rohu", pattern: /\brohu\b/gi },
  { label: "katla", pattern: /\bkatla\b/gi },
  { label: "hilsa", pattern: /\bhilsa\b/gi },
  { label: "pomfret", pattern: /\bpomfret\b/gi },
  { label: "prawn", pattern: /\bprawns?\b/gi },
  { label: "shrimp", pattern: /\bshrimps?\b/gi },
  { label: "crab", pattern: /\bcrabs?\b/gi },
  { label: "lobster", pattern: /\blobsters?\b/gi },
  { label: "seafood", pattern: /\bseafood\b/gi },
  { label: "shellfish", pattern: /\bshellfish\b/gi },
  { label: "squid", pattern: /\bsquid\b/gi },
  { label: "anchovy", pattern: /\banchov(?:y|ies)\b/gi },
  { label: "gelatin", pattern: /\bgelatine?\b/gi },
  { label: "bone broth", pattern: /\bbone\s+broth\b/gi },
];

const EGGS: readonly { label: string; pattern: RegExp }[] = [
  { label: "egg", pattern: /\beggs?\b/gi },
  { label: "omelette", pattern: /\bomelettes?\b/gi },
  { label: "omelet", pattern: /\bomelets?\b/gi },
  { label: "anda", pattern: /\band[ae]\b/gi },
  { label: "frittata", pattern: /\bfrittatas?\b/gi },
  { label: "quiche", pattern: /\bquiches?\b/gi },
];

const DAIRY_AND_HONEY: readonly { label: string; pattern: RegExp; allowBefore?: RegExp }[] = [
  {
    label: "milk",
    pattern: /\bmilk\b/gi,
    allowBefore: /\b(?:soy|soya|almond|oat|coconut|rice|plant|cashew|hemp|pea|dairy-free|plant-based|non-dairy|nondairy)\s+$/i,
  },
  { label: "paneer", pattern: /\bpaneer\b/gi },
  { label: "curd", pattern: /\bcurd\b/gi },
  { label: "dahi", pattern: /\bdahi\b/gi },
  {
    label: "yogurt",
    pattern: /\byogh?urt\b/gi,
    allowBefore: /\b(?:soy|soya|coconut|almond|oat|plant|plant-based|vegan|dairy-free|non-dairy|nondairy)\s+$/i,
  },
  { label: "chaas", pattern: /\bchaas\b/gi },
  { label: "buttermilk", pattern: /\bbuttermilk\b/gi },
  { label: "lassi", pattern: /\blassi\b/gi },
  { label: "raita", pattern: /\braita\b/gi },
  { label: "ghee", pattern: /\bghee\b/gi },
  {
    label: "butter",
    pattern: /\bbutter\b/gi,
    allowBefore: /\b(?:peanut|almond|cashew|nut|seed|sunflower|sesame|cocoa|shea|vegan|plant-based|dairy-free)\s+$/i,
  },
  {
    label: "cheese",
    pattern: /\bcheese\b/gi,
    allowBefore: /\b(?:vegan|plant-based|dairy-free|non-dairy|nondairy|soy|tofu)\s+$/i,
  },
  {
    label: "cream",
    pattern: /\bcream\b/gi,
    allowBefore: /\b(?:coconut|cashew|peanut|vegan|plant-based|dairy-free|non-dairy|nondairy)\s+$/i,
  },
  { label: "malai", pattern: /\bmalai\b/gi },
  { label: "khoya", pattern: /\bkhoya\b/gi },
  { label: "mawa", pattern: /\bmawa\b/gi },
  { label: "whey", pattern: /\bwhey\b/gi },
  { label: "honey", pattern: /\bhoney\b/gi },
];

const JAIN_ROOT_VEG: readonly { label: string; pattern: RegExp }[] = [
  { label: "onion", pattern: /\bonions?\b/gi },
  { label: "garlic", pattern: /\bgarlic\b/gi },
  { label: "potato", pattern: /\bpotato(?:es)?\b/gi },
  { label: "carrot", pattern: /\bcarrots?\b/gi },
  { label: "radish", pattern: /\bradish(?:es)?\b/gi },
  { label: "mooli", pattern: /\bmooli\b/gi },
  { label: "beetroot", pattern: /\bbeetroots?\b/gi },
  { label: "beet", pattern: /\bbeets?\b/gi },
  { label: "ginger", pattern: /\bginger\b/gi },
  { label: "turnip", pattern: /\bturnips?\b/gi },
  { label: "shallot", pattern: /\bshallots?\b/gi },
  { label: "leek", pattern: /\bleeks?\b/gi },
];

const NEGATION_RE =
  /\b(?:no|not|non|never|avoid(?:s|ing)?|skip(?:s|ping)?|without|exclude[sd]?|excluding|omit(?:s|ting)?|eliminate[sd]?|eliminating|forbid(?:s|den|ding)?|strictly\s+no|free\s+(?:of|from)|instead\s+of|rather\s+than|swap(?:ping)?\s+out|replace[sd]?(?!\s+.*\bwith\b)|substitute[sd]?\s+(?:for|out)|won['’]?t\s+(?:suggest|recommend|include|add)|will\s+not\s+(?:suggest|recommend|include|add)|don['’]?t\s+(?:eat|use|have|include|add|consume)|do\s+not\s+(?:eat|use|have|include|add|consume)|can['’]?t\s+(?:eat|have|consume)|cannot\s+(?:eat|have|consume)|doesn['’]?t\s+(?:contain|include|use|have)|does\s+not\s+(?:contain|include|use|have)|zero)\b/i;

const PIVOT_RE =
  /[.!?;:\n]|\b(?:but|however|instead(?!\s+of)|rather(?!\s+than)|just|try|have|eat|include|add|make|pair|serve|enjoy|opt|choose|recommend|suggest|go\s+with)\b/gi;

const NEGATED_SUFFIX_RE =
  /^(?:[-\s]?free|[-\s]?less|\s+(?:is|are|should\s+be|must\s+be)\s+(?:not\s+allowed|forbidden|avoided|excluded|skipped|omitted|eliminated|off\s+the\s+table))\b/i;

/** Returns true when a matched term appears inside a negation like "no eggs", "avoid chicken", or "egg-free". */
function isNegated(text: string, start: number, end: number): boolean {
  const after = text.slice(end, end + 40);
  if (NEGATED_SUFFIX_RE.test(after)) return true;

  // Keep only the text in the current sentence/clause after any recommending pivot verb.
  const rawBefore = text.slice(Math.max(0, start - 90), start);
  let cut = 0;
  for (const m of rawBefore.matchAll(PIVOT_RE)) {
    cut = (m.index ?? 0) + m[0].length;
  }
  const before = rawBefore.slice(cut);
  // If a bare "with" follows "replace" (e.g. "replace rice with eggs"), it is not negated.
  if (/\bwith\b/i.test(before) && !/\b(?:no|not|without|avoid(?:s|ing)?|skip(?:s|ping)?|instead\s+of|rather\s+than|free\s+(?:of|from))\b/i.test(before)) {
    return false;
  }
  return NEGATION_RE.test(before);
}

/**
 * Extracts explicit dietary restrictions mentioned in user chat messages.
 * Questions like "Can I eat eggs?" intentionally return no restriction so only the saved profile applies.
 */
export function detectChatDiets(messages: readonly string[]): Diet[] {
  const found = new Set<Diet>();
  for (const raw of messages) {
    const text = raw.toLowerCase();
    // Skip negated identity statements such as "not vegetarian", "not vegan", "not jain".
    if (/(?<!not\s)(?<!no longer\s)\bvegan\b|\bplant[-\s]?based\s+(?:only|diet)\b/.test(text)) {
      found.add("vegan");
    }
    if (
      /(?<!not\s)(?<!no longer\s)\bjain\b/.test(text) ||
      /\bno\s+(?:onion|garlic|root\s+veg(?:etables?)?)\b/.test(text)
    ) {
      found.add("jain");
    }
    if (
      /(?<!not\s)(?<!non[-\s])(?<!no longer\s)\b(?:pure\s+)?veg(?:etarian)?\b/.test(text) ||
      /\blacto[-\s]?veg(?:etarian)?\b/.test(text) ||
      /\b(?:no|avoid|don['’]?t\s+eat|do\s+not\s+eat)\s+eggs?\b/.test(text) ||
      /\begg[-\s]?free\b|\beggless\b/.test(text)
    ) {
      found.add("vegetarian");
    }
    if (
      /(?<!not\s)(?<!no longer\s)\b(?:eggetarian|ovo[-\s]?veg(?:etarian)?)\b/.test(text) ||
      /\b(?:no|avoid|don['’]?t\s+eat|do\s+not\s+eat)\s+(?:meat|chicken|fish|seafood|mutton)\b/.test(text)
    ) {
      found.add("eggetarian");
    }
  }
  return [...found];
}

const STRICTNESS: Record<Diet, number> = {
  non_vegetarian: 0,
  eggetarian: 1,
  vegetarian: 2,
  vegan: 3,
  jain: 3,
};

/**
 * Combines the saved MongoDB diet preference with any dietary restrictions stated in chat.
 * Always keeps the stricter restriction(s). Overlapping incompatible strict diets (e.g. jain + vegan) are both enforced.
 */
export function resolveEffectiveDiets(saved: Diet | null, mentioned: readonly Diet[] = []): Diet[] {
  const pool = new Set<Diet>();
  if (saved) pool.add(saved);
  for (const d of mentioned) pool.add(d);

  if (pool.size === 0) return [];
  // If anything stricter than non_vegetarian is present, drop non_vegetarian.
  const hasStrict = [...pool].some((d) => STRICTNESS[d] > 0);
  if (hasStrict) pool.delete("non_vegetarian");

  // If vegetarian, vegan, or jain is active, eggetarian is strictly superseded (no eggs + no meat).
  if (pool.has("vegetarian") || pool.has("vegan") || pool.has("jain")) {
    pool.delete("eggetarian");
  }
  // If vegan or jain is active, plain vegetarian is strictly superseded (both forbid eggs, meat, fish, seafood).
  if (pool.has("vegan") || pool.has("jain")) {
    pool.delete("vegetarian");
  }
  return [...pool];
}

/**
 * Checks generated text against the active dietary preference(s) using word boundaries and negation filtering.
 * When `diets` is empty (unset preference), defaults safely to Indian Lacto-Vegetarian rules.
 */
export function checkDietaryCompliance(text: string, diets: readonly Diet[]): DietaryCheckResult {
  const active: readonly Diet[] = diets.length ? diets : ["vegetarian"];
  if (active.length === 1 && active[0] === "non_vegetarian") {
    return { ok: true, violations: [] };
  }

  const rules: { label: string; pattern: RegExp; allowBefore?: RegExp }[] = [...MEAT_AND_SEAFOOD];
  const forbidEggs = active.some((d) => d === "vegetarian" || d === "vegan" || d === "jain");
  const forbidDairy = active.includes("vegan");
  const forbidRootVeg = active.includes("jain");

  if (forbidEggs) rules.push(...EGGS);
  if (forbidDairy) rules.push(...DAIRY_AND_HONEY);
  if (forbidRootVeg) rules.push(...JAIN_ROOT_VEG);

  const violations = new Set<string>();
  for (const rule of rules) {
    const flags = rule.pattern.flags.includes("g") ? rule.pattern.flags : `${rule.pattern.flags}g`;
    const re = new RegExp(rule.pattern.source, flags);
    for (const match of text.matchAll(re)) {
      const start = match.index ?? 0;
      const end = start + match[0].length;
      if (rule.allowBefore) {
        const prefix = text.slice(Math.max(0, start - 24), start);
        if (rule.allowBefore.test(prefix)) continue;
      }
      if (!isNegated(text, start, end)) {
        violations.add(rule.label);
        break;
      }
    }
  }

  return { ok: violations.size === 0, violations: [...violations] };
}

/** Builds a strict single-turn corrective retry prompt instructing Groq to replace forbidden items. */
export function buildDietaryCorrectionPrompt(
  diets: readonly Diet[],
  violations: readonly string[],
  mode: "chat" | "json",
): string {
  const effective: readonly Diet[] = diets.length ? diets : ["vegetarian"];
  const dietNames = effective
    .map((d) =>
      d === "vegetarian"
        ? "Vegetarian (Indian Lacto-Vegetarian — NO eggs, meat, poultry, fish, seafood, gelatin, or bone broth)"
        : d === "eggetarian"
          ? "Eggetarian (NO meat, poultry, fish, or seafood)"
          : d === "vegan"
            ? "Vegan (NO eggs, meat, poultry, fish, seafood, dairy, whey, ghee, paneer, curd, or honey)"
            : d === "jain"
              ? "Jain (NO eggs, meat, poultry, fish, seafood, gelatin, bone broth, onion, garlic, potato, carrot, radish, beetroot, or other root vegetables)"
              : "Non-Vegetarian",
    )
    .join(" AND ");
  const substituteHint = effective.includes("vegan")
    ? "dal, rajma, chole, chana, sprouts, tofu, soya chunks, besan, peanuts, almonds, and seeds"
    : effective.includes("jain")
      ? "moong dal, paneer, curd/dahi, chana, sprouts, soya chunks, besan, peanuts, almonds, and seeds without onion, garlic, or root vegetables"
      : "paneer, dal, rajma, chole, chana, sprouts, tofu, soya chunks, curd/dahi, Greek yogurt, besan, peanuts, almonds, and seeds";

  const formatNote =
    mode === "json"
      ? "Return the exact same JSON schema only, with no markdown and no commentary outside the JSON object."
      : "Keep the same helpful, calm plain-text tone with no markdown symbols and no exclamation marks.";

  return `DIETARY VIOLATION CORRECTION: Your previous reply violated the user's dietary rule (${dietNames}) by including these forbidden item(s): ${violations.join(", ")}. Rewrite the reply replacing every forbidden item with an appropriate compliant Indian substitute such as ${substituteHint}. Do not mention the forbidden items even by name in the replacement suggestions. ${formatNote}`;
}
