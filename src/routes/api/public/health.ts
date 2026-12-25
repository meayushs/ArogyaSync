import { createFileRoute } from "@tanstack/react-router";
import { healthResponse } from "@/lib/production.server";
import { withDb } from "@/lib/mongo.server";
export const Route = createFileRoute("/api/public/health")({ server: { handlers: {
  GET: ({ request }) => healthResponse(() => withDb(db => db.command({ ping: 1 })), new URL(request.url).searchParams.get("mode") === "live"),
} } });
