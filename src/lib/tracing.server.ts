import { getRequestHeader } from "@tanstack/react-start/server";

export function traceContext(parent: string | null) {
  const match = /^00-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/.exec(parent ?? "");
  const traceId = match?.[1] && !/^0+$/.test(match[1]) ? match[1] : crypto.randomUUID().replaceAll("-", "");
  const parentSpanId = match?.[2] && !/^0+$/.test(match[2]) ? match[2] : undefined;
  const spanId = crypto.randomUUID().replaceAll("-", "").slice(0, 16);
  return { traceId, spanId, ...(parentSpanId ? { parentSpanId } : {}), traceparent: `00-${traceId}-${spanId}-01` };
}
/** Optional OTLP/HTTP JSON exporter. A configured HTTPS collector receives categorical metadata only. */
export async function exportSpan(name: string, trace: ReturnType<typeof traceContext>, startMs: number, endMs: number, status: number) {
  const endpoint = process.env["OTEL_EXPORTER_OTLP_ENDPOINT"];
  if (!endpoint || !endpoint.startsWith("https://")) return;
  const url = endpoint.endsWith("/v1/traces") ? endpoint : endpoint.replace(/\/$/, "") + "/v1/traces";
  try {
    await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, signal: AbortSignal.timeout(1000), body: JSON.stringify({ resourceSpans: [{ resource: { attributes: [{ key: "service.name", value: { stringValue: "ArogyaSync" } }] }, scopeSpans: [{ scope: { name: "arogya-readiness", version: "1" }, spans: [{ traceId: trace.traceId, spanId: trace.spanId, ...(trace.parentSpanId ? { parentSpanId: trace.parentSpanId } : {}), name, kind: 1, startTimeUnixNano: String(Math.round(startMs * 1000000)), endTimeUnixNano: String(Math.round(endMs * 1000000)), status: { code: status >= 500 ? 2 : 1 }, attributes: [{ key: "http.response.status_code", value: { intValue: String(status) } }] }] }] }] }) });
  } catch { /* telemetry must never break a health request */ }
}
export async function timedSpan<T>(name: "mongo" | "postgres" | "groq" | "google-health", run: () => Promise<T>): Promise<T> {
  if (!process.env["OTEL_EXPORTER_OTLP_ENDPOINT"]) return run();
  let parent: string | null = null;
  try { parent = getRequestHeader("traceparent") ?? null; } catch { /* direct internal test */ }
  const trace = traceContext(parent), start = Date.now();
  let status = 200;
  try { return await run(); } catch (error) { status = 500; throw error; }
  finally { await exportSpan(name, trace, start, Date.now(), status); }
}
