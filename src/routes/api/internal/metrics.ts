import { createFileRoute } from "@tanstack/react-router";
import { authorizeRole, privateJson } from "@/lib/production.server";
import { percentiles } from "@/lib/production";
import { withDb } from "@/lib/mongo.server";
export const Route = createFileRoute("/api/internal/metrics")({ server: { handlers: { GET: async ({ request }) => {
  const auth = await authorizeRole(request, ["admin"]);
  if (!auth.ok) return privateJson({ error: "Access denied" }, auth.status);
  if (process.env["ENABLE_REQUEST_METRICS"] !== "true") return privateJson({ error: "Metrics collection is not enabled" }, 503);
  try {
    const groups = await withDb(db => db.collection("request_metrics").aggregate<{ _id: string; durations: number[]; errors: number }>([
      { $match: { createdAt: { $gte: new Date(Date.now() - 3600000) } } },
      { $sort: { createdAt: -1 } }, { $limit: 5000 },
      { $group: { _id: "$route", durations: { $push: "$durationMs" }, errors: { $sum: { $cond: [{ $gte: ["$status", 500] }, 1, 0] } } } },
    ]).toArray());
    return privateJson({ windowMinutes: 60, maximumSamples: 5000, routes: groups.map(g => ({ route: g._id, ...percentiles(g.durations), errors: g.errors })) });
  } catch { return privateJson({ error: "Metrics temporarily unavailable" }, 503); }
} } } });
