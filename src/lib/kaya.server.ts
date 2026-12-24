import { z } from "zod";
import { isIndianHomeFood, type KayaAnswer, type KayaFailure, type LabExplanation, type MealSwap } from "./health/kaya";
import { profileContext } from "./health/profile";
import { entryFromCheckup } from "./health/rows";
import { buildSnapshot, snapshotSummary } from "./health/snapshot";
import type { Sex } from "./health/types";
import { MongoError, withDb } from "./mongo.server";
import { readCheckups, readProfile, saveConsultation } from "./records.server";

/** The signed-in user, as verified from their token. */
export interface Caller {
  userId: string;
  claims: { email?: unknown; user_metadata?: unknown };
}

const RULES = `You are KayaSaiyam AI, a calm care companion inside ArogyaSync, an app Indian households use to track a full-body checkup: blood pressure, sugar, lipids, liver, kidney, blood count, thyroid and vitamins.
Write like a trusted family physician: plain words, short sentences, no jargon, no exclamation marks, no marketing language.
Always answer about THIS patient. Quote their own numbers with units when they are relevant, and say which band each sits in. If a value the question needs has not been recorded, say so plainly.
Systolic bands used by the app: under 125 normal, 125 to 140 borderline, above 140 danger zone.
Food advice must be realistic Indian home cooking (jowar or bajra roti, moong dal chilla, methi thepla, low-salt sabzi, dal, chaas, sprouts, seasonal vegetables). Never suggest Western diet-plan foods such as quinoa, avocado, kale, chia, tofu, seaweed or fish-oil capsules.
Never diagnose, never start, stop or change a medicine dose, and never mention alerts, guardians or SOS features.
Reply with one JSON object only, no markdown.`;

// The model the app was asked to use comes first; the next is used when the key has no access to it.
const MODELS = ["llama-3.3-70b-versatile", "openai/gpt-oss-120b"];
let preferred = 0;

type Result<T> = { ok: true; data: T } | { ok: false; reason: KayaFailure };

async function requestGroq(key: string, model: string, system: string, user: string) {
  return fetch("https://api.groq.com/openai/v1/chat/completions", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_completion_tokens: 2000,
      response_format: { type: "json_object" },
      ...(model.startsWith("openai/") ? { reasoning_effort: "low" } : {}),
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
    }),
    signal: AbortSignal.timeout(25_000),
  });
}

async function callGroq(system: string, user: string): Promise<Result<unknown>> {
  const key = process.env["GROQ_API_KEY"];
  if (!key) {
    console.error("[KayaSaiyam] GROQ_API_KEY is not set on the server.");
    return { ok: false, reason: "no_key" };
  }
  try {
    for (let i = preferred; i < MODELS.length; i++) {
      const model = MODELS[i] ?? "";
      const res = await requestGroq(key, model, system, user);
      if (!res.ok) {
        const detail = (await res.text()).slice(0, 300);
        if ((res.status === 404 || res.status === 400) && /model/i.test(detail) && i + 1 < MODELS.length) {
          console.warn(`[KayaSaiyam] Groq model ${model} is not available to this key (${res.status}); using ${MODELS[i + 1]}.`);
          preferred = i + 1;
          continue;
        }
        console.error(`[KayaSaiyam] Groq request failed with ${res.status} on ${model}: ${detail}`);
        if (res.status === 401 || res.status === 403) return { ok: false, reason: "key_rejected" };
        if (res.status === 429) return { ok: false, reason: "rate_limit" };
        return { ok: false, reason: "upstream" };
      }
      const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      const content = body.choices?.[0]?.message?.content;
      if (!content) {
        console.error(`[KayaSaiyam] Groq returned an empty reply on ${model}.`);
        return { ok: false, reason: "bad_output" };
      }
      try {
        return { ok: true, data: JSON.parse(content) };
      } catch {
        console.error(`[KayaSaiyam] Groq reply was not JSON: ${content.slice(0, 200)}`);
        return { ok: false, reason: "bad_output" };
      }
    }
    return { ok: false, reason: "upstream" };
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === "TimeoutError" || error.name === "AbortError");
    console.error(`[KayaSaiyam] Groq request ${timedOut ? "timed out" : "threw"}: ${error instanceof Error ? error.message : "unknown error"}`);
    return { ok: false, reason: timedOut ? "timeout" : "upstream" };
  }
}

/** Builds the system prompt from the signed-in user's own profile and latest values, read from MongoDB. */
async function systemFor({ userId, claims }: Caller): Promise<Result<string>> {
  let loaded;
  try {
    loaded = await withDb((db) => Promise.all([readCheckups(db, userId, 400), readProfile(db, userId, claims)]));
  } catch (error) {
    if (error instanceof MongoError) return { ok: false, reason: "records" };
    throw error;
  }
  const [checkups, profile] = loaded;
  const entries = checkups.flatMap((c) => entryFromCheckup(c) ?? []);
  // Ranges that differ for men and women are read for the one chosen; "other" reads against the general range.
  const sex: Sex | undefined = profile.sex === "female" || profile.sex === "male" ? profile.sex : undefined;
  const snapshot = buildSnapshot(entries, Date.now(), sex);
  const summary = snapshotSummary(snapshot, sex);
  const week = [
    snapshot.avgSystolic7d !== undefined ? `average systolic ${snapshot.avgSystolic7d} mmHg` : null,
    snapshot.avgFasting7d !== undefined ? `average fasting sugar ${snapshot.avgFasting7d} mg/dL` : null,
    snapshot.avgPost7d !== undefined ? `average post-meal sugar ${snapshot.avgPost7d} mg/dL` : null,
  ].filter(Boolean);
  return {
    ok: true,
    data: `${RULES}

${profileContext(profile, profile.settings)}
Latest recorded values, by panel:
${summary || "Nothing has been recorded yet. Say so, and give general guidance only."}${week.length ? `\nLast 7 days at home: ${week.join(", ")}.` : ""}`,
  };
}

/** Asks Groq about this user, and keeps the exchange in the ai_consultations collection when it succeeds. */
async function consult<T>(caller: Caller, prompt: string, instructions: string, finish: (raw: Result<unknown>) => Result<T>): Promise<Result<T>> {
  const system = await systemFor(caller);
  if (!system.ok) return system;
  const result = finish(await callGroq(system.data, instructions));
  if (result.ok) await saveConsultation(caller.userId, prompt, result.data);
  return result;
}

const text = (max: number) => z.string().trim().min(1).transform((s) => s.slice(0, max));

const answerSchema = z.object({
  meaning: text(1600),
  today: z.array(text(500)).min(1).transform((a) => a.slice(0, 5)),
  doctor: text(800),
});

const explainSchema = z.object({
  summary: text(1000),
  items: z.array(z.object({ label: text(140), text: text(600) })).transform((a) => a.slice(0, 16)),
});

const mealsSchema = z.object({
  swaps: z.array(z.object({ meal: text(30), from: text(140), to: text(140), how: text(400), reason: text(80) })).min(1),
});

function shape<T>(raw: Result<unknown>, schema: z.ZodType<T>, what: string): Result<T> {
  if (!raw.ok) return raw;
  const parsed = schema.safeParse(raw.data);
  if (parsed.success) return { ok: true, data: parsed.data };
  console.error(`[KayaSaiyam] ${what} reply did not match the expected shape: ${parsed.error.issues[0]?.message ?? "unknown"}`);
  return { ok: false, reason: "bad_output" };
}

export function groqAnswer(caller: Caller, question: string): Promise<Result<KayaAnswer>> {
  return consult(
    caller,
    question,
    `Question: ${question}\n\nReturn JSON: {"meaning": string (2-4 sentences on what this means for this patient, quoting their own values), "today": string[] (2-4 concrete steps for today, with Indian home-cooked meal swaps where food is relevant), "doctor": string (when to see the doctor)}`,
    (raw) => shape(raw, answerSchema, "Answer"),
  );
}

export function groqExplain(caller: Caller, values: string): Promise<Result<LabExplanation>> {
  return consult(
    caller,
    `Explain this report: ${values}`,
    `Explain this one report to the patient in plain language. Values on the report with their band: ${values}.\n\nReturn JSON: {"summary": string (2-3 sentences overall), "items": [{"label": string (metric name with value and unit), "text": string (1-2 plain sentences: what it means, the usual reference range, and one Indian home-food or daily-habit step)}]} with one item for each value that is not normal, and no items for normal values.`,
    (raw) => shape(raw, explainSchema, "Report"),
  );
}

export function groqMeals(caller: Caller): Promise<Result<MealSwap[]>> {
  return consult(
    caller,
    "Suggest Indian home-cooked meal swaps for my values",
    `Suggest 6 Indian home-cooked meal swaps chosen for this patient's out-of-range values across all panels (sugar, lipids, liver, kidney, blood count, thyroid, vitamins, blood pressure). Each swap changes one item on the thali.\n\nReturn JSON: {"swaps": [{"meal": "Breakfast" | "Lunch" | "Dinner" | "Chai time" | "Snack" | "Every meal", "from": string (the usual item), "to": string (the home-cooked replacement), "how": string (1-2 sentences on how to make it and why it helps), "reason": string (the patient's value it addresses, e.g. "LDL 137 mg/dL")}]}`,
    (raw): Result<MealSwap[]> => {
      const shaped = shape(raw, mealsSchema, "Meal");
      if (!shaped.ok) return shaped;
      const swaps = shaped.data.swaps.filter((s) => isIndianHomeFood(`${s.from} ${s.to} ${s.how}`)).slice(0, 6);
      return swaps.length ? { ok: true, data: swaps } : { ok: false, reason: "bad_output" };
    },
  );
}
