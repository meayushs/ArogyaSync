import { createFileRoute } from "@tanstack/react-router";
import { z } from "zod";
import { runEscalationLadderCron, runWeeklyDigestCron } from "@/lib/automation.server";
import { matchesSecret, privateJson } from "@/lib/production.server";

const bodySchema = z
  .object({
    job: z.enum(["escalation", "digest", "all"]).default("escalation"),
  })
  .strict();

/**
 * CRON_SECRET-protected retry endpoint allowing external schedulers to safely retry
 * failed or missed Auto-Escalation Dose Ladder or Weekly Health Digest runs.
 * All writes are strictly idempotent.
 */
export const Route = createFileRoute("/api/internal/cron")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const expected = process.env["CRON_SECRET"]
          ? `Bearer ${process.env["CRON_SECRET"]}`
          : undefined;
        if (!matchesSecret(request.headers.get("authorization"), expected)) {
          return privateJson({ ok: false, error: "unauthorized" }, 401);
        }

        let job: "escalation" | "digest" | "all" = "escalation";
        try {
          const text = await request.text();
          if (text.trim()) {
            const parsed = bodySchema.safeParse(JSON.parse(text));
            if (!parsed.success) return privateJson({ ok: false, error: "invalid_job" }, 400);
            job = parsed.data.job;
          }
        } catch {
          return privateJson({ ok: false, error: "invalid_json" }, 400);
        }

        const now = new Date();
        try {
          const out: Record<string, unknown> = { ok: true, job, ranAt: now.toISOString() };
          if (job === "escalation" || job === "all") {
            out["escalation"] = await runEscalationLadderCron(now);
          }
          if (job === "digest" || job === "all") {
            out["digest"] = await runWeeklyDigestCron(now);
          }
          return privateJson(out, 200);
        } catch {
          return privateJson({ ok: false, error: "cron_failed" }, 500);
        }
      },
    },
  },
});
