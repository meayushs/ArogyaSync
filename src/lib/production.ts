import { z } from "zod";

export const PAGE_SIZE = 100;
export const cursorSchema = z.object({ at: z.string().datetime(), id: z.string().min(1).max(100).regex(/^[a-zA-Z0-9_-]+$/) }).strict();
export type RecordCursor = z.infer<typeof cursorSchema>;
export const pageSchema = z.object({ cursor: cursorSchema.nullable().optional() }).strict().optional();
export const idempotencyKeySchema = z.string().uuid();

/** Reject dangerous keys, rather than silently changing a medical payload. */
export function assertSafeKeys(value: unknown, depth = 0): void {
  if (depth > 20) throw new Error("Input is too deeply nested.");
  if (!value || typeof value !== "object") return;
  if (Array.isArray(value)) { for (const item of value) assertSafeKeys(item, depth + 1); return; }
  for (const [key, item] of Object.entries(value)) {
    if (key.startsWith("$") || key.includes(".") || ["__proto__", "prototype", "constructor"].includes(key)) throw new Error("Invalid input field.");
    assertSafeKeys(item, depth + 1);
  }
}

export type AppRole = "patient" | "clinician" | "admin";
export function roleAllows(role: unknown, allowed: readonly AppRole[]): boolean {
  return (role === "admin" || role === "clinician" || role === "patient") && allowed.includes(role);
}
export function cursorFilter(userId: string, cursor?: RecordCursor | null, dateKey = "recordedAt") {
  return { userId, ...(cursor ? { $or: [{ [dateKey]: { $lt: new Date(cursor.at) } }, { [dateKey]: new Date(cursor.at), _id: { $lt: cursor.id } }] } : {}) };
}
export function percentiles(values: number[]) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b);
  const at = (p: number) => sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)] ?? 0;
  return { count: sorted.length, p50: at(.5), p95: at(.95), p99: at(.99) };
}
export const SECURITY_HEADERS = {
  "X-Content-Type-Options": "nosniff",
  "Referrer-Policy": "strict-origin-when-cross-origin",
  "Cache-Control": "no-store",
  // Preview is intentionally embedded by Lovable; private API responses cannot be embedded.
  "X-Frame-Options": "DENY",
};
export function safeRequestId(value: string | null) {
  return value && /^[a-zA-Z0-9_-]{8,80}$/.test(value) ? value : crypto.randomUUID();
}
/** Only categorical/numeric metadata is allowed. No free-text errors, prompts, URLs, bodies or identity fields. */
export function logRecord(input: { level: "info" | "warn" | "error"; route: string; requestId?: string; durationMs?: number; status?: number; errorCode?: string }) {
  return { timestamp: new Date().toISOString(), level: input.level,
    route: /^[a-zA-Z0-9/_:-]{1,160}$/.test(input.route) ? input.route : "unknown",
    ...(input.requestId ? { requestId: safeRequestId(input.requestId) } : {}),
    ...(input.durationMs !== undefined ? { durationMs: Math.max(0, Math.round(input.durationMs)) } : {}),
    ...(input.status !== undefined ? { status: input.status } : {}),
    ...(input.errorCode && /^[a-zA-Z0-9_-]{1,80}$/.test(input.errorCode) ? { errorCode: input.errorCode } : {}),
  };
}
