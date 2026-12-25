/** One earlier message of a KayaSaiyam AI conversation. */
export interface ChatTurn {
  role: "user" | "assistant";
  content: string;
}

/** How many earlier messages travel with each new one, so follow-up questions keep their context. */
export const HISTORY_LIMIT = 12;
export const TURN_MAX = 4000;

/** An editable question carried from Overview; blank or non-text input is not a draft. */
export function questionDraft(raw: unknown): string {
  return typeof raw === "string" ? raw.trim().slice(0, 500) : "";
}

/** The most recent messages of a conversation, oldest first, ready to send with the next question. */
export function recentTurns(turns: ChatTurn[], limit = HISTORY_LIMIT): ChatTurn[] {
  return turns
    .filter((t) => t.content.trim().length > 0)
    .slice(-limit)
    .map((t) => ({ role: t.role, content: t.content.slice(0, TURN_MAX) }));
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

export interface TrendInsight {
  baseline: string;
  takeaway: string;
  trendSummary: string;
  actionPlan: string;
  direction: "rising" | "falling" | "stable" | "mixed";
}

/** Why a KayaSaiyam AI request failed. */
export type KayaFailure = "no_key" | "key_rejected" | "rate_limit" | "timeout" | "upstream" | "bad_output" | "signed_out" | "records" | "rejected";

export const FAILURE_TEXT: Record<KayaFailure, string> = {
  no_key: "KayaSaiyam AI is not connected. The Groq key is missing on the server.",
  key_rejected: "Groq rejected the saved key. Replace the Groq key and try again.",
  rate_limit: "Groq is receiving too many requests right now. Wait a minute and try again.",
  timeout: "Groq took too long to reply. Try again.",
  upstream: "Groq returned an error. Try again in a moment.",
  bad_output: "The reply could not be read. Ask again, or rephrase the question.",
  signed_out: "Your session has ended. Sign in again to ask KayaSaiyam AI.",
  rejected: "The attachment was not accepted.",
  records: "Your saved records could not be read from the database, so KayaSaiyam AI cannot answer yet. Try again in a moment.",
};

// Diet guidance is Indian home food only; Western diet-plan staples are never shown.
const NOT_HOME_FOOD = /quinoa|avocado|kale\b|chia|oat\s*milk|almond\s*milk|granola|smoothie bowl|salmon|olive oil/i;

export function isIndianHomeFood(text: string) {
  return !NOT_HOME_FOOD.test(text);
}

/** A request that threw before the server could answer, in the same shape as a server failure. */
export function thrownFailure(error: unknown) {
  const message = error instanceof Error ? error.message : "";
  return {
    ok: false,
    reason: (/unauthori[sz]ed/i.test(message) ? "signed_out" : "upstream") as KayaFailure,
    detail: message ? message.slice(0, 300) : null,
  } as const;
}
