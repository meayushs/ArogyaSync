import { z } from "zod";

const SYSTEM = `You are KayaSaiyam AI, a calm chronic-care companion for Indian households managing diabetes and high blood pressure.
Write like a trusted family physician: plain words, short sentences, no jargon, no exclamation marks, no marketing language.
Systolic bands used by the app: under 125 normal, 125 to 140 borderline, above 140 danger zone.
Food advice must be realistic Indian home cooking (jowar or bajra roti, moong dal chilla, methi thepla, low-salt sabzi, dal, chaas). Never suggest Western plans such as quinoa or avocado.
Never diagnose, never change medicine doses, and never mention alerts, guardians or SOS features.
Reply with JSON only.`;

export const answerSchema = z.object({
  meaning: z.string().min(1).max(1200),
  today: z.array(z.string().min(1).max(400)).min(1).max(5),
  doctor: z.string().min(1).max(600),
});

export const explainSchema = z.object({
  summary: z.string().min(1).max(800),
  items: z.array(z.object({ label: z.string().min(1).max(120), text: z.string().min(1).max(500) })).max(12),
});

async function callGroq(user: string): Promise<unknown> {
  const key = process.env["GROQ_API_KEY"];
  if (!key) return null;
  try {
    const res = await fetch("https://api.groq.com/openai/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: "openai/gpt-oss-120b",
        temperature: 0.3,
        reasoning_effort: "low",
        max_completion_tokens: 1500,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: SYSTEM },
          { role: "user", content: user },
        ],
      }),
      signal: AbortSignal.timeout(12_000),
    });
    if (!res.ok) {
      console.error("Groq request failed", res.status);
      return null;
    }
    const body = (await res.json()) as { choices?: { message?: { content?: string } }[] };
    const content = body.choices?.[0]?.message?.content;
    return content ? JSON.parse(content) : null;
  } catch (error) {
    console.error("Groq request error", error instanceof Error ? error.message : "unknown");
    return null;
  }
}

export async function groqAnswer(question: string, context: string) {
  const raw = await callGroq(
    `Patient readings: ${context || "none logged"}.\nQuestion: ${question}\n\nReturn JSON: {"meaning": string (2-3 sentences on what this means for this patient), "today": string[] (2-4 concrete steps for today), "doctor": string (when to see the doctor)}`,
  );
  const parsed = answerSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}

export async function groqExplain(values: string) {
  const raw = await callGroq(
    `Explain these lab values to the patient in plain language. Values with their zone: ${values}.\n\nReturn JSON: {"summary": string (2 sentences overall), "items": [{"label": string (metric name with value and unit), "text": string (1-2 plain sentences, include the usual target)}]} with one item for each value that is not normal, and no items for normal values.`,
  );
  const parsed = explainSchema.safeParse(raw);
  return parsed.success ? parsed.data : null;
}
