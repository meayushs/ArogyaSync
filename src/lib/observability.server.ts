import { exportSpan, traceContext } from "./tracing.server";
import { createMiddleware } from "@tanstack/react-start";
import { safeRequestId } from "./production";
import { logEvent, OperationError, privateJson } from "./production.server";

export const requestObservability = createMiddleware().server(async ({ next, request, serverFnMeta }) => {
  const start = performance.now();
  const startedAt = Date.now();
  const trace = traceContext(request.headers.get("traceparent"));
  const requestId = safeRequestId(request.headers.get("x-request-id"));
  const path = new URL(request.url).pathname;
  // Never retain arbitrary URLs, search text or path identifiers.
  const route = path.startsWith("/_serverFn/") ? `fn:${serverFnMeta?.name && /^[A-Za-z0-9_]{1,80}$/.test(serverFnMeta.name) ? serverFnMeta.name : "unknown"}` : ["/api/health", "/api/internal/metrics", "/api/internal/backup", "/auth", "/", "/trends", "/log", "/kaya"].includes(path) ? path : "other";
  let status = 200;
  try {
    const result = await next();
    const response = result instanceof Response ? result : result.response;
    status = response.status;
    const headers = new Headers(response.headers);
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Referrer-Policy", "strict-origin-when-cross-origin");
    headers.set("X-Request-Id", requestId);
    headers.set("traceparent", trace.traceparent);
    headers.set("Server-Timing", `app;dur=${Math.round(performance.now() - start)}`);
    if (path.startsWith("/api/") || path.startsWith("/_serverFn/")) {
      headers.set("Cache-Control", "no-store"); headers.set("X-Frame-Options", "DENY");
    }
    const secured = new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    return result instanceof Response ? secured : { ...result, response: secured };

  } catch (error) {
    status = error instanceof OperationError ? error.status : 500;
    if (error instanceof OperationError) return privateJson({ error: error.code }, status, { "X-Request-Id": requestId, ...(status === 409 ? { "Retry-After": "3" } : {}) });
    throw error;
  } finally {
    const durationMs = Math.round(performance.now() - start);
    await exportSpan(route, trace, startedAt, Date.now(), status);
    logEvent(status >= 500 ? "error" : "info", route, undefined, { requestId, durationMs, status });
    // Explicit opt-in: persistent metadata only. No PHI, identity, URLs, query strings or request bodies.
    if (process.env["ENABLE_REQUEST_METRICS"] === "true" && path !== "/api/health") {
      try {
        const { getAdminDb } = await import("./db.server");
        const db = await getAdminDb();
        await db.from("request_metrics").insert({ route, duration_ms: durationMs, status });
      }
      catch { logEvent("warn", "metrics", "write_failed"); }
    }
  }
});
