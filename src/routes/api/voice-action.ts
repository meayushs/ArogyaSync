import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { privateJson, verifyRequest } from "@/lib/production.server";
import { parseVoiceAction } from "@/lib/voice-action.server";

const bodySchema = z
  .object({
    transcript: z.string().trim().min(1).max(600),
    localHour: z.number().int().min(0).max(23).optional(),
  })
  .strict();

/**
 * Cloudflare Worker REST endpoint for Voice-to-Action (Hinglish/English -> structured JSON).
 * Verifies the caller's Supabase JWT; never exposes GROQ_API_KEY to the browser.
 */
export const Route = createFileRoute("/api/voice-action")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const userId = await verifyRequest(request);
        if (!userId) return privateJson({ ok: false, error: "unauthorized" }, 401);

        let raw: unknown;
        try {
          raw = await request.json();
        } catch {
          return privateJson({ ok: false, error: "invalid_json" }, 400);
        }

        const parsed = bodySchema.safeParse(raw);
        if (!parsed.success) {
          return privateJson({ ok: false, error: "invalid_input" }, 400);
        }

        const result = await parseVoiceAction(parsed.data.transcript, parsed.data.localHour);
        if (!result.ok) {
          const status = result.reason === "rate_limit" ? 429 : result.reason === "timeout" ? 504 : 502;
          return privateJson(result, status);
        }
        return privateJson(result, 200);
      },
    },
  },
});
