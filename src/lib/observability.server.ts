import { createMiddleware } from "@tanstack/react-start";
import { safeRequestId } from "./production";
import { logEvent, OperationError, privateJson } from "./production.server";

export const requestObservability = createMiddleware().server(async ({ next, request }) => {
  const start = performance.now();
  const requestId = safeRequestId(request.headers.get("x-request-id"));
  const path = new URL(request.url).pathname;
  // Never retain arbitrary URLs, search text or path identifiers.
  const route = path.startsWith("/_serverFn/") ? "server-function" : ["/api/health", "/api/internal/metrics", "/api/internal/backup", "/auth", "/", "/trends", "/log", "/kaya"].includes(path) ? path : "other";
  let status = 200;
  try {
    const result = await next();
    if (result instanceof Response) {
      status = result.status;
      const headers = new Headers(result.headers);
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
      headers.set("X-Request-Id", requestId);
      headers.set("Server-Timing", `app;dur=${Math.round(performance.now() - start)}`);
      if (path.startsWith("/api/") || path.startsWith("/_serverFn/")) {
        headers.set("Cache-Control", "no-store"); headers.set("X-Frame-Options", "DENY");
      }
      return new Response(result.body, { status: result.status, statusText: result.statusText, headers });
    }
    return result;
  } catch (error) {
    status = error instanceof OperationError ? error.status : 500;
    if (error instanceof OperationError) return privateJson({ error: error.code }, status, { "X-Request-Id": requestId, ...(status === 409 ? { "Retry-After": "3" } : {}) });
    throw error;
  } finally {
    const durationMs = Math.round(performance.now() - start);
    logEvent(status >= 500 ? "error" : "info", route, undefined, { requestId, durationMs, status });
    // Explicit opt-in: persistent metadata only. No PHI, identity, URLs, query strings or request bodies.
    if (process.env["ENABLE_REQUEST_METRICS"] === "true" && path !== "/api/health") {
      try { const { withDb } = await import("./mongo.server"); await withDb(db => db.collection("request_metrics").insertOne({ route, durationMs, status, createdAt: new Date() })); }
      catch { logEvent("warn", "metrics", "write_failed"); }
    }
  }
});
