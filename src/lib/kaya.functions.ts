import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { HISTORY_LIMIT, TURN_MAX } from "./health/kaya";
import { groqChat, groqExplain, groqMeals } from "./kaya.server";

// Every function needs a signed-in user, reads that user's own latest values from MongoDB on the server,
// and returns { ok: false, reason, detail } when Groq cannot answer, where detail is what Groq itself said.
// There are no stock replies.

const turn = z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(TURN_MAX) });

export const askKaya = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ question: z.string().trim().min(1).max(500), history: z.array(turn).max(HISTORY_LIMIT).default([]) }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const res = await groqChat(context, data.question, data.history);
    return res.ok ? ({ ok: true, reply: res.data } as const) : ({ ok: false, reason: res.reason, detail: res.detail ?? null } as const);
  });

export const explainLab = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ values: z.string().min(2).max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    const res = await groqExplain(context, data.values);
    return res.ok ? ({ ok: true, explanation: res.data } as const) : ({ ok: false, reason: res.reason, detail: res.detail ?? null } as const);
  });

export const suggestMeals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const res = await groqMeals(context);
    return res.ok ? ({ ok: true, swaps: res.data } as const) : ({ ok: false, reason: res.reason, detail: res.detail ?? null } as const);
  });
