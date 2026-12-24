import { createFileRoute } from "@tanstack/react-router";
import { consentUrl } from "@/lib/watch.server";

const go = (location: string) => new Response(null, { status: 302, headers: { Location: location, "Cache-Control": "no-store" } });

// Sends the browser to Google's consent screen. The one-time ticket in `state` was issued to a signed-in
// user by the startWatchConnect server function; the callback checks it, so this step holds no data.
export const Route = createFileRoute("/api/auth/google-health/")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const state = new URL(request.url).searchParams.get("state") ?? "";
        return go(consentUrl(state) ?? "/log?health=unavailable");
      },
    },
  },
});
