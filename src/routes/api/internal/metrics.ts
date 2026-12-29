import { createFileRoute } from "@tanstack/react-router";
import { getAdminDb } from "@/lib/db.server";
import { authorizeRole, privateJson } from "@/lib/production.server";
import { percentiles } from "@/lib/production";

export const Route = createFileRoute("/api/internal/metrics")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const auth = await authorizeRole(request, ["admin"]);
        if (!auth.ok) return privateJson({ error: "Access denied" }, auth.status);
        if (process.env["ENABLE_REQUEST_METRICS"] !== "true") {
          return privateJson({ error: "Metrics collection is not enabled" }, 503);
        }
        try {
          const db = await getAdminDb();
          const since = new Date(Date.now() - 3_600_000).toISOString();
          const { data, error } = await db
            .from("request_metrics")
            .select("route, duration_ms, status")
            .gte("created_at", since)
            .order("created_at", { ascending: false })
            .limit(5000);
          if (error) throw new Error("metrics_unavailable");
          const byRoute = new Map<string, { durations: number[]; errors: number }>();
          for (const row of (data ?? []) as Array<{ route: string; duration_ms: number; status: number }>) {
            const bucket = byRoute.get(row.route) ?? { durations: [], errors: 0 };
            bucket.durations.push(row.duration_ms);
            if (row.status >= 500) bucket.errors += 1;
            byRoute.set(row.route, bucket);
          }
          return privateJson({
            windowMinutes: 60,
            maximumSamples: 5000,
            routes: [...byRoute.entries()].map(([route, b]) => ({
              route,
              ...percentiles(b.durations),
              errors: b.errors,
            })),
          });
        } catch {
          return privateJson({ error: "Metrics temporarily unavailable" }, 503);
        }
      },
    },
  },
});
