import { createFileRoute } from "@tanstack/react-router";
import { getAdminDb } from "@/lib/db.server";
import { healthResponse } from "@/lib/production.server";

export const Route = createFileRoute("/api/public/health")({
  server: {
    handlers: {
      GET: ({ request }) =>
        healthResponse(async () => {
          const db = await getAdminDb();
          const { error } = await db.from("profiles").select("id", { head: true }).limit(1);
          if (error) throw new Error("db_unavailable");
        }, new URL(request.url).searchParams.get("mode") === "live"),
    },
  },
});
