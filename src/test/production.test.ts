import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { assertSafeKeys, cursorFilter, logRecord, pageSchema, percentiles, roleAllows } from "@/lib/production";
import { passwordError } from "@/lib/auth-rules";
import { imageDataUrl } from "@/lib/health/moderation";
import { authorizeRole, cachedRead, deduplicate, healthResponse, invalidateReadCache, matchesSecret, serviceFetch } from "@/lib/production.server";
import { backupKey, encryptBackupChunk, encryptedBackup } from "@/lib/backup.server";
import { hashSecret, verifySecret } from "@/lib/secrets.server";

const state = vi.hoisted(() => ({ header: undefined as string | undefined, docs: new Map<string, Record<string, unknown>>() }));
vi.mock("@tanstack/react-start/server", () => ({ getRequestHeader: () => state.header }));
vi.mock("@/lib/db.server", () => ({
  pgErrorCode: (e: unknown) => (typeof e === "object" && e && "code" in e ? String((e as { code: unknown }).code) : undefined),
  getAdminDb: async () => ({
    from: (table: string) => {
      const filters: Array<(r: Record<string, unknown>) => boolean> = [];
      let op: "select" | "insert" | "update" | "delete" = "select";
      let payload: Record<string, unknown> | undefined;
      const run = async () => {
        if (op === "insert") {
          const id = String(payload?.["id"]);
          if (state.docs.has(id)) return { data: null, error: { code: "23505" } };
          state.docs.set(id, { ...payload });
          return { data: [payload], error: null };
        }
        if (op === "update") {
          for (const [k, d] of state.docs.entries()) if (filters.every((f) => f(d))) state.docs.set(k, { ...d, ...payload });
          return { data: null, error: null };
        }
        if (op === "delete") {
          for (const [k, d] of state.docs.entries()) if (filters.every((f) => f(d))) state.docs.delete(k);
          return { data: null, error: null };
        }
        if (table === "idempotency_keys") {
          return { data: [...state.docs.values()].filter((d) => filters.every((f) => f(d))), error: null };
        }
        return { data: [{ id: "synthetic", user_id: "synthetic-user", note: "synthetic private record" }], error: null };
      };
      const q = {
        select: () => q,
        insert: (p: Record<string, unknown>) => { op = "insert"; payload = p; return q; },
        update: (p: Record<string, unknown>) => { op = "update"; payload = p; return q; },
        delete: () => { op = "delete"; return q; },
        eq: (k: string, v: unknown) => { filters.push((r) => r[k] === v); return q; },
        order: () => q,
        range: async () => run(),
        maybeSingle: async () => { const r = await run(); return { data: (r.data as unknown[] | null)?.[0] ?? null, error: r.error }; },
        then: (ok?: (v: unknown) => unknown, fail?: (e: unknown) => unknown) => run().then(ok, fail),
      };
      return q;
    },
  }),
}));
beforeEach(() => { state.docs.clear(); state.header = undefined; });
afterEach(() => { vi.unstubAllGlobals(); vi.unstubAllEnvs(); });

describe("production input and ownership rules", () => {
  it.each([{ $where: "evil" }, { panels: { "coreVitals.systolic": 120 } }, JSON.parse('{"__proto__":{"admin":true}}')])("rejects operator/prototype input", payload => expect(() => assertSafeKeys(payload)).toThrow());
  it("accepts ordinary finite clinical payloads", () => expect(() => assertSafeKeys({ panels: { coreVitals: { systolic: 120 } } })).not.toThrow());
  it("validates page cursors and rejects injected fields", () => { expect(pageSchema.safeParse({ cursor: { at: "2026-12-25T00:00:00.000Z", id: "abc" } }).success).toBe(true); expect(pageSchema.safeParse({ userId: "another-user" }).success).toBe(false); });
  it("includes ownership on first and subsequent pages with a tie breaker", () => { expect(cursorFilter("owner")).toEqual({ userId: "owner" }); expect(cursorFilter("owner", { at: "2026-12-25T00:00:00.000Z", id: "b" })).toEqual({ userId: "owner", $or: [{ recordedAt: { $lt: new Date("2026-12-25") } }, { recordedAt: new Date("2026-12-25"), _id: { $lt: "b" } }] }); });
  it("does not trust an admin claim from the caller", async () => { const request = new Request("https://app.test/api/internal/metrics", { headers: { "X-Role": "admin" } }); expect(await authorizeRole(request, ["admin"], async () => "patient-id", async () => "patient")).toEqual({ ok: false, status: 403 }); });
  it("denies anonymous and clinician access to admin routes", async () => { expect(await authorizeRole(new Request("https://app.test"), ["admin"], async () => null)).toEqual({ ok: false, status: 401 }); expect(roleAllows("clinician", ["admin"])).toBe(false); });
  it("allows verified server-owned admin roles", async () => expect(await authorizeRole(new Request("https://app.test"), ["admin"], async () => "owner", async () => "admin")).toEqual({ ok: true, userId: "owner" }));
  it("requires strong passwords without changing legacy sign-in", () => { expect(passwordError("longenough")).toBeDefined(); expect(passwordError("LongEnough2026")).toBeUndefined(); });
});

describe("durable submission deduplication", () => {
  beforeEach(() => { state.header = "00000000-0000-4000-8000-000000000001"; });
  it("returns the completed result without repeating a write", async () => { const run = vi.fn(async () => ({ ok: true, saved: 1 })); expect(await deduplicate("u", "save", { value: 120 }, run)).toEqual({ ok: true, saved: 1 }); await deduplicate("u", "save", { value: 120 }, run); expect(run).toHaveBeenCalledTimes(1); });
  it("rejects key reuse with changed payload", async () => { await deduplicate("u", "save", { value: 120 }, async () => ({ ok: true })); await expect(deduplicate("u", "save", { value: 160 }, async () => ({ ok: true }))).rejects.toMatchObject({ status: 409 }); });
  it("scopes the same key by verified user", async () => { const run = vi.fn(async () => ({ ok: true })); await deduplicate("a", "save", {}, run); await deduplicate("b", "save", {}, run); expect(run).toHaveBeenCalledTimes(2); });
  it("permits retry after a reported provider failure", async () => { const run = vi.fn().mockResolvedValueOnce({ ok: false }).mockResolvedValueOnce({ ok: true }); await deduplicate("u", "chat", {}, run); await deduplicate("u", "chat", {}, run); expect(run).toHaveBeenCalledTimes(2); });
  it("does not repeat an uncertain in-progress operation", async () => { await expect(deduplicate("u", "save", {}, async () => { throw new Error("uncertain"); })).rejects.toThrow("uncertain"); await expect(deduplicate("u", "save", {}, async () => ({ ok: true }))).rejects.toMatchObject({ status: 409 }); });
});

describe("operational safety", () => {
  it("health readiness probes DB and fails closed without leaking error contents", async () => { const probe = vi.fn(async () => true); expect(await (await healthResponse(probe)).json()).toEqual({ status: "ready" }); expect(probe).toHaveBeenCalledOnce(); const failed = await healthResponse(async () => { throw new Error("private-host-and-password"); }); expect(failed.status).toBe(503); expect(await failed.text()).not.toContain("private"); expect(failed.headers.get("cache-control")).toBe("no-store"); });
  it("liveness does not need a DB connection", async () => { const probe = vi.fn(); await healthResponse(probe, true); expect(probe).not.toHaveBeenCalled(); });
  it("logs only allowlisted metadata", () => { const log = logRecord({ level: "error", route: "/auth", errorCode: "private@example.com" }); expect(JSON.stringify(log)).not.toContain("private@example.com"); expect(log).not.toHaveProperty("email"); });
  it("computes nearest-rank p50/p95/p99", () => expect(percentiles(Array.from({ length: 100 }, (_, i) => i + 1))).toEqual({ count: 100, p50: 50, p95: 95, p99: 99 }));
  it("requires an actual configured cron secret", () => { expect(matchesSecret("anything", undefined)).toBe(false); expect(matchesSecret("Bearer right", "Bearer right")).toBe(true); expect(matchesSecret("Bearer wrong", "Bearer right")).toBe(false); });
  it("uses WebP signatures and retains JPEG compatibility", () => { expect(imageDataUrl(btoa("RIFFxxxxWEBPxxxx"))).toMatch(/^data:image\/webp;/); expect(imageDataUrl(btoa("\xff\xd8\xffxxxxxxxxxxxxx"))).toMatch(/^data:image\/jpeg;/); expect(() => imageDataUrl(btoa("not-a-valid-image"))).toThrow(); });
  it("encrypts snapshot chunks with sequence authentication", async () => { const salt = new Uint8Array(16); const key = await backupKey("my-private-backup-passphrase", salt); const chunk = await encryptBackupChunk(key, '{"private":"health-data"}', 0); expect(chunk.ciphertext).not.toContain("health-data"); const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv: Buffer.from(chunk.iv, "base64"), additionalData: new TextEncoder().encode("ArogyaSync-backup-v1:0") }, key, Buffer.from(chunk.ciphertext, "base64")); expect(new TextDecoder().decode(plaintext)).toBe('{"private":"health-data"}'); });
  it("hashes application secrets with Argon2id and verifies them", async () => { const hash = await hashSecret("sample-secret"); expect(hash).not.toContain("sample-secret"); expect(await verifySecret("sample-secret", hash)).toBe(true); expect(await verifySecret("wrong-secret", hash)).toBe(false); });
});

describe("optional shared cache and circuit", () => {
  it("falls back directly when Redis is unset", async () => { vi.stubEnv("UPSTASH_REDIS_REST_URL", ""); const fetcher = vi.fn(async () => new Response("ok")); vi.stubGlobal("fetch", fetcher); const read = vi.fn(async () => ({ ok: true, value: 1 })); expect(await cachedRead("u", "page", read)).toEqual({ ok: true, value: 1 }); expect(fetcher).not.toHaveBeenCalled(); });
  it("opens a shared circuit after consecutive failures and returns quickly", async () => {
    vi.stubEnv("UPSTASH_REDIS_REST_URL", "https://redis.test"); vi.stubEnv("UPSTASH_REDIS_REST_TOKEN", "test-token");
    const redis = new Map<string, unknown>(); let calls = 0;
    vi.stubGlobal("fetch", async (input: string, init: RequestInit) => {
      if (input !== "https://redis.test") { calls++; return new Response("busy", { status: 503 }); }
      const [op, key, value] = JSON.parse(String(init.body)) as [string, string, unknown]; let result: unknown = null;
      if (op === "GET") result = redis.get(key) ?? null;
      if (op === "INCR") { result = Number(redis.get(key) ?? 0) + 1; redis.set(key, result); }
      if (op === "SET") { redis.set(key, value); result = "OK"; }
      if (op === "DEL") redis.delete(key);
      return Response.json({ result });
    });
    for (let i = 0; i < 5; i++) await serviceFetch("groq", "https://provider.test", {});
    await expect(serviceFetch("groq", "https://provider.test", {})).rejects.toThrow("temporarily unavailable"); expect(calls).toBe(5);
    await invalidateReadCache("u"); expect([...redis.keys()].some(key => key.endsWith(":version"))).toBe(true);
  });
  it("preserves provider 429 responses rather than adding custom limits", async () => { vi.stubEnv("UPSTASH_REDIS_REST_URL", ""); vi.stubGlobal("fetch", async () => new Response("limited", { status: 429, headers: { "Retry-After": "30" } })); const response = await serviceFetch("groq", "https://provider.test", {}); expect(response.status).toBe(429); expect(response.headers.get("retry-after")).toBe("30"); });
});

describe("optional telemetry", () => {
  it("does no exporter I/O when unset", async () => {
    vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", ""); const fetcher = vi.fn(); vi.stubGlobal("fetch", fetcher);
    const { timedSpan } = await import("@/lib/tracing.server");
    expect(await timedSpan("mongo", async () => 42)).toBe(42); expect(fetcher).not.toHaveBeenCalled();
  });
  it("exports only categorical spans to a configured collector", async () => {
    vi.stubEnv("OTEL_EXPORTER_OTLP_ENDPOINT", "https://collector.test");
    const fetcher = vi.fn(async () => new Response("ok")); vi.stubGlobal("fetch", fetcher);
    const { exportSpan, traceContext } = await import("@/lib/tracing.server");
    const trace = traceContext("00-11111111111111111111111111111111-2222222222222222-01");
    await exportSpan("mongo", trace, 1, 2, 200);
    expect(fetcher).toHaveBeenCalledOnce(); expect(trace.traceId).toBe("11111111111111111111111111111111");
    expect(JSON.stringify(fetcher.mock.calls)).not.toContain("userId");
  });
});

describe("streaming snapshot", () => {
  it("streams a complete encrypted snapshot with bounded cursor reads", async () => {
    const response = await encryptedBackup("my-private-backup-passphrase");
    const text = await response.text();
    expect(text).not.toContain("synthetic private record");
    const snapshot = JSON.parse(text) as { complete: boolean; chunkCount: number; chunks: unknown[] };
    expect(snapshot.complete).toBe(true); expect(snapshot.chunkCount).toBe(7); expect(snapshot.chunks).toHaveLength(7);
    expect(response.headers.get("content-disposition")).toContain("attachment");
  });
});
