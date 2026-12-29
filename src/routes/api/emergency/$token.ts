import { createFileRoute } from "@tanstack/react-router";
import { readPublicEmergencyCard } from "@/lib/emergency.server";
import { privateJson } from "@/lib/production.server";

/**
 * Fast, read-only public Emergency Health Card endpoint served by Cloudflare Workers.
 * Returns strictly user-consented fields ONLY, never caches at the edge, and blocks indexing.
 */
export const Route = createFileRoute("/api/emergency/$token")({
  server: {
    handlers: {
      GET: async ({ params }) => {
        const res = await readPublicEmergencyCard(params.token);
        const extraHeaders = { "X-Robots-Tag": "noindex, nofollow" };
        if (!res.ok) {
          return privateJson(
            {
              ok: false,
              reason: res.reason,
              message:
                res.reason === "revoked"
                  ? "This emergency health card link has been revoked by its owner."
                  : res.reason === "not_found"
                    ? "This emergency health card link is invalid or unavailable."
                    : "Emergency card service is temporarily unavailable.",
            },
            res.status,
            extraHeaders,
          );
        }
        return privateJson({ ok: true, card: res.card }, 200, extraHeaders);
      },
    },
  },
});
