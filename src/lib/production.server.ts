import { timedSpan } from "./tracing.server";
import { createHash, timingSafeEqual } from "node:crypto";
import { createClient } from "@supabase/supabase-js";
import { getRequestHeader } from "@tanstack/react-start/server";
import { SECURITY_HEADERS, idempotencyKeySchema, logRecord, roleAllows, type AppRole } from "./production";

export function logEvent(level: "info" | "warn" | "error", route: string, errorCode?: string, extra: { requestId?: string; durationMs?: number; status?: number } = {}) {
  console[level](JSON.stringify(logRecord({ level, route, ...extra, ...(errorCode ? { errorCode } : {}) })));
}
export function privateJson(body: unknown, status = 200, headers: Record<string, string> = {}) {
  return Response.json(body, { status, headers: { ...SECURITY_HEADERS, ...headers } });
}
export async function healthResponse(probe: () => Promise<unknown>, live = false) {
  if (live) return privateJson({ status: "ok" });
  try { await probe(); return privateJson({ status: "ready" }); }
  catch { return privateJson({ status: "unavailable" }, 503); }
}

export async function verifyRequest(request: Request): Promise<string | null> {
  const auth = request.headers.get("authorization");
  const url = process.env["SUPABASE_URL"];
  const key = process.env["SUPABASE_PUBLISHABLE_KEY"] || process.env["SUPABASE_ANON_KEY"];
  if (!auth?.startsWith("Bearer ") || !url || !key) return null;
  const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false }, global: { fetch: (input, init) => fetch(input, { ...init, signal: AbortSignal.timeout(8000) }) } });
  try { const { data, error } = await client.auth.getUser(auth.slice(7)); return error ? null : data.user?.id ?? null; } catch { return null; }
}
/** Elevated roles live separately from editable profiles; no grant API or client-supplied role. */
export async function authorizeRole(request: Request, allowed: readonly AppRole[], verify = verifyRequest, lookup?: (id: string) => Promise<unknown>) {
  const userId = await verify(request);
  if (!userId) return { ok: false as const, status: 401 };
  const read = lookup ?? (async (id: string) => {
    const { getAdminDb } = await import("./db.server");
    const db = await getAdminDb();
    const { data, error } = await db.from("user_roles").select("role").eq("user_id", id).maybeSingle();
    if (error) throw new Error("Role lookup failed");
    return (data as { role?: string } | null)?.role ?? "patient";
  });
  try { return roleAllows(await read(userId), allowed) ? { ok: true as const, userId } : { ok: false as const, status: 403 }; }
  catch { return { ok: false as const, status: 503 }; }
}
export function matchesSecret(actual: string | null, expected: string | undefined) {
  if (!actual || !expected) return false;
  const a = createHash("sha256").update(actual).digest(), b = createHash("sha256").update(expected).digest();
  return timingSafeEqual(a, b);
}

export class OperationError extends Error {
  constructor(public status: number, public code: string) { super(code); }
}
/** Completed responses, never promises, are kept in Supabase Postgres for retry safety. */
export async function deduplicate<T>(userId: string, scope: string, input: unknown, run: () => Promise<T>): Promise<T> {
  let key: string | undefined;
  try { key = getRequestHeader("idempotency-key"); } catch { /* direct tests/internal calls */ }
  if (!key) return run();
  if (!idempotencyKeySchema.safeParse(key).success) throw new OperationError(400, "invalid_idempotency_key");
  const { getAdminDb, pgErrorCode } = await import("./db.server");
  const db = await getAdminDb();
  const digest = createHash("sha256").update(JSON.stringify(input) ?? "null").digest("hex");
  const recordId = createHash("sha256").update(`${userId}:${scope}:${key}`).digest("hex");

  const { error: insErr } = await db.from("idempotency_keys").insert({
    id: recordId,
    user_id: userId,
    digest,
    state: "pending",
    expires_at: new Date(Date.now() + 86400000).toISOString(),
  });
  if (insErr) {
    if (pgErrorCode(insErr) !== "23505") throw insErr;
    const { data: old } = await db
      .from("idempotency_keys")
      .select("digest, state, response")
      .eq("id", recordId)
      .eq("user_id", userId)
      .maybeSingle();
    const row = old as { digest?: string; state?: string; response?: T } | null;
    if (row?.digest !== digest) throw new OperationError(409, "idempotency_conflict");
    if (row.state !== "done") throw new OperationError(409, "submission_in_progress");
    return row.response as T;
  }

  const response = await run();
  const failed = typeof response === "object" && response !== null && "ok" in response && response.ok === false;
  if (failed) await db.from("idempotency_keys").delete().eq("id", recordId).eq("user_id", userId);
  else await db.from("idempotency_keys").update({ state: "done", response }).eq("id", recordId).eq("user_id", userId);
  return response;
}

/** Optional Redis REST transport. No shared-memory fallback, no private response caching at the edge. */
export async function redisCommand(command: unknown[]): Promise<unknown> {
  const url = process.env["UPSTASH_REDIS_REST_URL"], token = process.env["UPSTASH_REDIS_REST_TOKEN"];
  if (!url || !token) return null;
  try {
    const res = await fetch(url, { method: "POST", headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: JSON.stringify(command), signal: AbortSignal.timeout(1200) });
    if (!res.ok) return null;
    const body = await res.json() as { result?: unknown; error?: unknown };
    return body.error ? null : body.result ?? null;
  } catch { return null; }
}
export async function cachedRead<T>(userId: string, name: string, read: () => Promise<T>): Promise<T> {
  const namespace = createHash("sha256").update(userId).digest("hex");
  const version = await redisCommand(["GET", `arogya:${namespace}:version`]) ?? "0";
  const key = `arogya:${namespace}:${version}:${createHash("sha256").update(name).digest("hex")}`;
  const cached = await redisCommand(["GET", key]);
  if (typeof cached === "string") { try { return JSON.parse(cached) as T; } catch { /* cache miss */ } }
  const result = await read();
  if (!(typeof result === "object" && result && "ok" in result && result.ok === false)) await redisCommand(["SET", key, JSON.stringify(result), "EX", 60]);
  return result;
}
export async function invalidateReadCache(userId: string) {
  await redisCommand(["INCR", `arogya:${createHash("sha256").update(userId).digest("hex")}:version`]);
}

/** Shared circuit state is optional Redis metadata, never a process-wide counter. Unconfigured: deadlines still apply. */
export async function serviceFetch(service: "groq" | "google-health", input: string, init: RequestInit): Promise<Response> {
  const key = `arogya:circuit:${service}`;
  const opened = await redisCommand(["GET", `${key}:open`]);
  if (opened) throw new Error("Service temporarily unavailable. Try again shortly.");
  const failures = await redisCommand(["GET", `${key}:failures`]);
  const probing = Number(failures ?? 0) >= 5;
  if (probing) {
    const probe = await redisCommand(["SET", `${key}:probe`, "1", "NX", "EX", 30]);
    if (probe !== "OK") throw new Error("Service temporarily unavailable. Try again shortly.");
  }
  try {
    const response = await timedSpan(service, () => fetch(input, init));
    if (response.status >= 500) {
      const count = await redisCommand(["INCR", `${key}:failures`]);
      await redisCommand(["EXPIRE", `${key}:failures`, 60]);
      if (typeof count === "number" && count >= 5) await redisCommand(["SET", `${key}:open`, "1", "EX", 30]);
    } else if (response.ok) await redisCommand(["DEL", `${key}:failures`]);
    return response;
  } catch (error) {
    const count = await redisCommand(["INCR", `${key}:failures`]);
    await redisCommand(["EXPIRE", `${key}:failures`, 60]);
    if (typeof count === "number" && count >= 5) await redisCommand(["SET", `${key}:open`, "1", "EX", 30]);
    throw error;
  } finally {
    if (probing) await redisCommand(["DEL", `${key}:probe`]);
  }
}
