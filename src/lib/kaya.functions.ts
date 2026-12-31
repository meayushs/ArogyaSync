import { assertSafeKeys } from "./production";
import { cachedRead, deduplicate } from "./production.server";
import { createServerFn } from "@tanstack/react-start";
import { setResponseStatus } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { HISTORY_LIMIT, TURN_MAX } from "./health/kaya";
import { uploadSchema } from "./health/moderation";
import { TREND_METRICS } from "./health/trends";
import { groqChat, groqExplain, groqMeals, groqTrendInsight } from "./kaya.server";
import { moderateUpload } from "./moderation.server";

// Every function needs a signed-in user, reads that user's own latest values from MongoDB on the server,
// and returns { ok: false, reason, detail } when Groq cannot answer, where detail is what Groq itself said.
// There are no stock replies.

const turn = z.object({ role: z.enum(["user", "assistant"]), content: z.string().min(1).max(TURN_MAX) });

export const askKaya = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return z
      .object({
        question: z.string().trim().min(1).max(500),
        history: z.array(turn).max(HISTORY_LIMIT).default([]),
        attachment: uploadSchema.optional(),
      })
      .strict()
      .parse(d);
  })
  .handler(async ({ data, context }) => deduplicate(context.userId, "ask-kaya", data, async () => {
    // An attachment passes the safety and relevance check before anything is answered. Only its checked
    // transcription travels on to the assistant; a refused file is dropped here and never stored.
    let attached: { label: string; findings: string } | undefined;
    if (data.attachment) {
      const gate = await moderateUpload("kaya", data.attachment, { findings: true });
      if (!gate.ok) {
        if (gate.kind === "unavailable") return { ok: false, reason: gate.reason, detail: gate.detail } as const;
        setResponseStatus(gate.status);
        return { ok: false, reason: "rejected", detail: gate.message } as const;
      }
      attached = { label: gate.label, findings: gate.findings };
    }
    const res = await groqChat(context, data.question, data.history, attached);
    return res.ok
      ? ({ ok: true, reply: res.data, findings: attached ? attached.findings : null } as const)
      : ({ ok: false, reason: res.reason, detail: res.detail ?? null } as const);
  }));

export const explainLab = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        values: z.string().min(2).max(4000),
        language: z.enum(["en", "hi", "mr"]).default("en"),
      })
      .parse(d),
  )
  .handler(async ({ data, context }) => {
    const res = await groqExplain(context, data.values, data.language);
    return res.ok ? ({ ok: true, explanation: res.data } as const) : ({ ok: false, reason: res.reason, detail: res.detail ?? null } as const);
  });

export const suggestMeals = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    const res = await groqMeals(context);
    return res.ok ? ({ ok: true, swaps: res.data } as const) : ({ ok: false, reason: res.reason, detail: res.detail ?? null } as const);
  });

export const getTrendInsight = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return z
      .object({
        metricKeys: z.array(z.enum(TREND_METRICS)).max(TREND_METRICS.length).default([]),
        rangeLabel: z.string().trim().min(1).max(80),
        seriesSummary: z.string().trim().min(1).max(2000),
        latestReading: z.string().trim().min(1).max(160),
        latestTimestamp: z.number().finite().nonnegative(),
      })
      .strict()
      .parse(d);
  })
  .handler(async ({ data, context }) => {
    const cacheKey = `trend-insight:${data.metricKeys.join(",") || "overall"}:${data.rangeLabel}:${data.latestTimestamp}`;
    return cachedRead(context.userId, cacheKey, async () => {
      const res = await groqTrendInsight(context, {
        metricKeys: data.metricKeys,
        rangeLabel: data.rangeLabel,
        seriesSummary: data.seriesSummary,
        latestReading: data.latestReading,
      });
      return res.ok
        ? ({ ok: true, insight: res.data } as const)
        : ({ ok: false, reason: res.reason, detail: res.detail ?? null } as const);
    });
  });
