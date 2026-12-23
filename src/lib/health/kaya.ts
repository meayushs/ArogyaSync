export interface KayaAnswer {
  meaning: string;
  today: string[];
  doctor: string;
}

export interface LabExplanation {
  summary: string;
  items: { label: string; text: string }[];
}

export interface MealSwap {
  meal: string;
  from: string;
  to: string;
  how: string;
  reason: string;
}

/** Why a KayaSaiyam AI request failed. */
export type KayaFailure = "no_key" | "key_rejected" | "rate_limit" | "timeout" | "upstream" | "bad_output" | "signed_out" | "records";

export const FAILURE_TEXT: Record<KayaFailure, string> = {
  no_key: "KayaSaiyam AI is not connected. The Groq key is missing on the server.",
  key_rejected: "Groq rejected the saved key. Replace the Groq key and try again.",
  rate_limit: "Groq is receiving too many requests right now. Wait a minute and try again.",
  timeout: "Groq took too long to reply. Try again.",
  upstream: "Groq returned an error. Try again in a moment.",
  bad_output: "The reply could not be read. Ask again, or rephrase the question.",
  signed_out: "Your session has ended. Sign in again to ask KayaSaiyam AI.",
  records: "Your saved records could not be read from the database, so KayaSaiyam AI cannot answer yet. Try again in a moment.",
};

// Diet guidance is Indian home food only; Western diet-plan staples are never shown.
const NOT_HOME_FOOD = /quinoa|avocado|kale\b|chia|tofu|oat\s*milk|almond\s*milk|granola|smoothie bowl|salmon|olive oil|greek yog/i;

export function isIndianHomeFood(text: string) {
  return !NOT_HOME_FOOD.test(text);
}

/** Reason for a request that threw before the server could answer. */
export function failureFrom(error: unknown): KayaFailure {
  return error instanceof Error && /unauthori[sz]ed/i.test(error.message) ? "signed_out" : "upstream";
}
