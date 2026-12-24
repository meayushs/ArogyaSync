import { createFileRoute } from "@tanstack/react-router";
import { finishConnect } from "@/lib/watch.server";

const back = (outcome: string) =>
  new Response(null, { status: 302, headers: { Location: `/?health=${outcome}`, "Cache-Control": "no-store" } });

// Google returns here after consent. The user is identified by the one-time ticket in `state`,
// which was issued to them while signed in; nothing is stored without a valid ticket.
export const Route = createFileRoute("/api/auth/google-health/callback")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const params = new URL(request.url).searchParams;
        const code = params.get("code");
        if (params.get("error") || !code) return back("denied");
        return back(await finishConnect(code, params.get("state") ?? ""));
      },
    },
  },
});
