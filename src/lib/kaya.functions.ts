import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { groqAnswer, groqExplain, groqMeals } from "./kaya.server";

// Every function needs a signed-in user, reads that user's own latest values on the server,
// and returns { ok: false, reason } when Groq cannot answer. There are no stock replies.

export const askKaya = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ question: z.string().trim().min(2).max(500) }).parse(d))
  .handler(async ({ data, context }) => {
    const res = await groqAnswer(context.supabase, context.userId, data.question);
    return res.ok ? ({ ok: true, answer: res.data } as const) : ({ ok: false, reason: res.reason } as const);
  });

export const explainLab = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ values: z.string().min(2).max(4000) }).parse(d))
  .handler(async ({ data, context }) => {
    const res = await groqExplain(context.supabase, context.userId, data.values);
    return res.ok ? ({ ok: true, explanation: res.data } as const) : ({ ok: false, reason: res.reason } as const);
  });

export const suggestMeals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const res = await groqMeals(context.supabase, context.userId);
    return res.ok ? ({ ok: true, swaps: res.data } as const) : ({ ok: false, reason: res.reason } as const);
  });
