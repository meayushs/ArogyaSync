import { DbError, getAdminDb, type PgClient } from "./db.server";
import { logEvent, serviceFetch } from "./production.server";
import {
  SAMPLE_WATCH_NOTE,
  WATCH_NOTE,
  WATCH_SCOPES,
  WATCH_TYPES,
  addStepTotals,
  addWatchPoints,
  checkupFromWatchDay,
  civilFilter,
  dayStamp,
  rollUpBody,
  sampleWatchWeek,
  watchDays,
  watchWindow,
  wearerClock,
  type WatchDay,
  type WatchFailure,
  type WatchFold,
  type WatchPart,
  type WatchType,
  type WatchWindow,
  type WearerClock,
} from "./health/watch";

// Google Health for one signed-in user. Tokens live AES-256-GCM encrypted in Supabase Postgres
// `health_connections` (RLS locked to service_role only). They never leave the server.

const AUTH_URL = "https://accounts.google.com/o/oauth2/v2/auth";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const REVOKE_URL = "https://oauth2.googleapis.com/revoke";
const API = "https://health.googleapis.com/v4/users/me/dataTypes";
const STATE_MINUTES = 10;

interface Config {
  clientId: string;
  clientSecret: string;
  redirectUri: string;
}

function config(): Config | null {
  const clientId = process.env["GOOGLE_CLIENT_ID"];
  const clientSecret = process.env["GOOGLE_CLIENT_SECRET"];
  const redirectUri = process.env["GOOGLE_REDIRECT_URI"];
  return clientId && clientSecret && redirectUri ? { clientId, clientSecret, redirectUri } : null;
}

interface ConnectionRow {
  id: string;
  user_id: string;
  provider: "google_health";
  access_token_sealed: string;
  refresh_token_sealed: string;
  expires_at: string;
  scope: string;
  connected_at: string;
  last_synced_at: string | null;
  needs_reconnect: boolean;
}

export type WatchResult<T> = ({ ok: true } & T) | { ok: false; reason: WatchFailure; detail?: string };

async function guarded<T extends object>(run: () => Promise<WatchResult<T>>): Promise<WatchResult<T>> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof DbError) return { ok: false, reason: error.reason };
    throw error;
  }
}

// ---- Token encryption (AES-256-GCM, key derived from the Google client secret) ----

const text = new TextEncoder();
const hex = (bytes: Uint8Array) => [...bytes].map((b) => b.toString(16).padStart(2, "0")).join("");
const toB64 = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes));
const fromB64 = (value: string) => Uint8Array.from(atob(value), (c) => c.charCodeAt(0));

async function tokenKey(cfg: Config) {
  const raw = await crypto.subtle.digest("SHA-256", text.encode(`arogyasync:health-tokens:${cfg.clientSecret}`));
  return crypto.subtle.importKey("raw", raw, "AES-GCM", false, ["encrypt", "decrypt"]);
}

async function seal(value: string, cfg: Config) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await tokenKey(cfg), text.encode(value));
  return `${toB64(iv)}.${toB64(new Uint8Array(sealed))}`;
}

/** The stored token, or null when it can no longer be read (the client secret changed). */
async function unseal(stored: string, cfg: Config) {
  const [iv, body] = stored.split(".");
  if (!iv || !body) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: fromB64(iv) }, await tokenKey(cfg), fromB64(body));
    return new TextDecoder().decode(plain);
  } catch {
    return null;
  }
}

/** A deterministic UUID for one user and one day, so a second sync updates the day instead of duplicating it. */
async function watchDayId(userId: string, date: string) {
  const hash = new Uint8Array(await crypto.subtle.digest("SHA-256", text.encode(`watch:${userId}:${date}`))).slice(0, 16);
  hash[6] = ((hash[6] ?? 0) & 0x0f) | 0x50;
  hash[8] = ((hash[8] ?? 0) & 0x3f) | 0x80;
  const h = hex(hash);
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`;
}

// ---- Connecting ----

/** Starts a connection for a signed-in user: a one-time ticket the browser carries to Google and back. */
export const beginConnect = (userId: string) =>
  guarded<{ url: string }>(async () => {
    if (!config()) return { ok: false, reason: "not_configured" };
    const state = hex(crypto.getRandomValues(new Uint8Array(32)));
    const db = await getAdminDb();
    const { error } = await db.from("oauth_states").insert({
      id: state,
      user_id: userId,
      created_at: new Date().toISOString(),
    });
    if (error) throw new DbError("unavailable");
    return { ok: true, url: `/api/auth/google-health?state=${state}` };
  });

/** Where Google's consent screen lives for this ticket, or null when Google Health is not set up. */
export function consentUrl(state: string): string | null {
  const cfg = config();
  if (!cfg || !/^[0-9a-f]{64}$/.test(state)) return null;
  const url = new URL(AUTH_URL);
  url.search = new URLSearchParams({
    client_id: cfg.clientId,
    redirect_uri: cfg.redirectUri,
    response_type: "code",
    access_type: "offline",
    prompt: "consent",
    include_granted_scopes: "true",
    scope: WATCH_SCOPES.join(" "),
    state,
  }).toString();
  return url.toString();
}

interface TokenReply {
  access_token?: unknown;
  refresh_token?: unknown;
  expires_in?: unknown;
  scope?: unknown;
}

async function tokenRequest(cfg: Config, params: Record<string, string>) {
  const res = await serviceFetch("google-health", TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as TokenReply;
  return { ok: res.ok, body };
}

export type ConnectOutcome = "connected" | "expired" | "failed" | "not_configured";

/** Finishes the round trip from Google: checks the one-time ticket, swaps the code for tokens and stores them. */
export async function finishConnect(code: string, state: string): Promise<ConnectOutcome> {
  const cfg = config();
  if (!cfg) return "not_configured";
  if (!/^[0-9a-f]{64}$/.test(state)) return "expired";
  try {
    const db = await getAdminDb();
    // Atomically delete and return the ticket so it can only be used once.
    const { data: ticket, error: delErr } = await db
      .from("oauth_states")
      .delete()
      .eq("id", state)
      .select("user_id, created_at")
      .maybeSingle();
    if (delErr || !ticket) return "expired";
    const row = ticket as { user_id: string; created_at: string };
    if (Date.now() - new Date(row.created_at).getTime() > STATE_MINUTES * 60_000) return "expired";

    const { ok, body } = await tokenRequest(cfg, {
      grant_type: "authorization_code",
      code,
      redirect_uri: cfg.redirectUri,
    });
    if (!ok || typeof body.access_token !== "string") {
      logEvent("error", "google-health", "provider_failure");
      return "failed";
    }
    const { data: held } = await db
      .from("health_connections")
      .select("refresh_token_sealed")
      .eq("user_id", row.user_id)
      .maybeSingle();
    const refresh =
      typeof body.refresh_token === "string"
        ? await seal(body.refresh_token, cfg)
        : (held as { refresh_token_sealed?: string } | null)?.refresh_token_sealed;
    if (!refresh) {
      logEvent("error", "google-health", "provider_failure");
      return "failed";
    }

    const now = new Date();
    const { error: upErr } = await db.from("health_connections").upsert(
      {
        user_id: row.user_id,
        provider: "google_health",
        access_token_sealed: await seal(body.access_token, cfg),
        refresh_token_sealed: refresh,
        expires_at: new Date(now.getTime() + (Number(body.expires_in) || 3600) * 1000).toISOString(),
        scope: typeof body.scope === "string" ? body.scope : "",
        connected_at: now.toISOString(),
        needs_reconnect: false,
        updated_at: now.toISOString(),
      },
      { onConflict: "user_id" },
    );
    if (upErr) return "failed";
    return "connected";
  } catch (error) {
    if (error instanceof DbError) return "failed";
    logEvent("error", "google-health", "provider_failure");
    return "failed";
  }
}

export const watchStatus = (userId: string) =>
  guarded<{ configured: boolean; connected: boolean; needsReconnect: boolean; lastSyncedAt: string | null }>(async () => {
    const db = await getAdminDb();
    const { data, error } = await db
      .from("health_connections")
      .select("needs_reconnect, last_synced_at")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new DbError("unavailable");
    const held = data as { needs_reconnect?: boolean; last_synced_at?: string | null } | null;
    return {
      ok: true as const,
      configured: config() !== null,
      connected: !!held && !held.needs_reconnect,
      needsReconnect: !!held?.needs_reconnect,
      lastSyncedAt: held?.last_synced_at ?? null,
    };
  });

export const disconnectWatch = (userId: string) =>
  guarded<{ removed: boolean }>(async () => {
    const db = await getAdminDb();
    const { data, error } = await db
      .from("health_connections")
      .delete()
      .eq("user_id", userId)
      .select("refresh_token_sealed")
      .maybeSingle();
    if (error) throw new DbError("unavailable");
    const held = data as { refresh_token_sealed?: string } | null;
    const cfg = config();
    const token = held?.refresh_token_sealed && cfg ? await unseal(held.refresh_token_sealed, cfg) : null;
    if (token) {
      await serviceFetch("google-health", REVOKE_URL, {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ token }),
        signal: AbortSignal.timeout(8000),
      }).catch(() => undefined);
    }
    return { ok: true as const, removed: !!held };
  });

// ---- Reading the watch ----

async function accessToken(db: PgClient, held: ConnectionRow, cfg: Config): Promise<string | null> {
  if (new Date(held.expires_at).getTime() - 60_000 > Date.now()) {
    const token = await unseal(held.access_token_sealed, cfg);
    if (token) return token;
  }
  const refresh = await unseal(held.refresh_token_sealed, cfg);
  if (!refresh) return null;
  const { ok, body } = await tokenRequest(cfg, { grant_type: "refresh_token", refresh_token: refresh });
  if (!ok || typeof body.access_token !== "string") {
    logEvent("error", "google-health", "provider_failure");
    return null;
  }
  await db
    .from("health_connections")
    .update({
      access_token_sealed: await seal(body.access_token, cfg),
      expires_at: new Date(Date.now() + (Number(body.expires_in) || 3600) * 1000).toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("user_id", held.user_id);
  return body.access_token;
}

class GoogleError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

export async function readWatchType(
  token: string,
  type: (typeof WATCH_TYPES)[number],
  window: WatchWindow,
  fold: WatchFold,
  clock: WearerClock,
  now: Date,
) {
  let used = 0;
  let pageToken = "";
  for (let page = 0; page < type.maxPages; page += 1) {
    let res: Response;
    if (type.read === "dailyRollUp") {
      res = await serviceFetch("google-health", `${API}/${type.path}/dataPoints:dailyRollUp`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify(rollUpBody(window, type.pageSize, pageToken || undefined)),
        signal: AbortSignal.timeout(20_000),
      });
    } else {
      const query = new URLSearchParams({ pageSize: String(type.pageSize), filter: civilFilter(type.time, window) });
      if (pageToken) query.set("pageToken", pageToken);
      res = await serviceFetch(
        "google-health",
        `${API}/${type.path}/dataPoints${type.read === "reconcile" ? ":reconcile" : ""}?${query.toString()}`,
        {
          headers: { Authorization: `Bearer ${token}` },
          signal: AbortSignal.timeout(20_000),
        },
      );
    }
    const body = (await res.json().catch(() => ({}))) as {
      dataPoints?: unknown;
      rollupDataPoints?: unknown;
      nextPageToken?: unknown;
      error?: { message?: unknown };
    };
    if (!res.ok) {
      throw new GoogleError(res.status, typeof body.error?.message === "string" ? body.error.message : `HTTP ${res.status}`);
    }
    used +=
      type.read === "dailyRollUp"
        ? addStepTotals(fold, body.rollupDataPoints, (date) => dayStamp(date, clock, now))
        : addWatchPoints(fold, type.key, body.dataPoints);
    if (typeof body.nextPageToken !== "string" || !body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return used;
}

/** Saves one checkup row per watch day, merging kept fields when a single data type failed. */
async function saveDays(db: PgClient, userId: string, days: WatchDay[], note: string, kept: readonly WatchType[] = []) {
  if (!days.length) return;
  const ids = await Promise.all(days.map((d) => watchDayId(userId, d.date)));
  const { data: existingRows } = await db
    .from("checkups")
    .select("id, panels")
    .eq("user_id", userId)
    .in("id", ids);
  const existingMap = new Map<string, Record<string, Record<string, number>>>(
    ((existingRows ?? []) as Array<{ id: string; panels: Record<string, Record<string, number>> }>).map((r) => [
      r.id,
      r.panels ?? {},
    ]),
  );

  const now = new Date().toISOString();
  const rows = days.map((day, idx) => {
    const id = ids[idx]!;
    const built = checkupFromWatchDay(id, day, note);
    const prevPanels = existingMap.get(id) ?? {};
    const prevVitals: Record<string, number> = { ...(prevPanels["coreVitals"] ?? {}) };
    const nextVitals: Record<string, number> = { ...(built.panels.coreVitals ?? {}) };
    // Preserve previous reading for any type whose fetch failed; delete cleared types explicitly.
    for (const type of WATCH_TYPES) {
      const key = type.key === "sleep" ? "sleepMinutes" : type.key;
      if (kept.includes(type.key)) {
        if (prevVitals[key] !== undefined) nextVitals[key] = prevVitals[key];
      } else if (nextVitals[key] === undefined) {
        delete nextVitals[key];
      }
    }
    return {
      id,
      user_id: userId,
      recorded_at: built.recordedAt,
      source: built.source,
      kind: built.kind,
      title: built.title ?? null,
      origin: built.origin ?? null,
      note: built.note ?? null,
      raw_file_name: built.rawFileName ?? null,
      panels: { ...prevPanels, ...built.panels, coreVitals: nextVitals },
      updated_at: now,
    };
  });
  const { error } = await db.from("checkups").upsert(rows, { onConflict: "id" });
  if (error) throw new DbError("unavailable");
}

/** Removes a step total stored by an earlier sync from days that Google now reports without one. */
async function clearSteps(db: PgClient, userId: string, dates: string[]) {
  if (!dates.length) return;
  const ids = await Promise.all(dates.map((date) => watchDayId(userId, date)));
  const { data } = await db
    .from("checkups")
    .select("id, panels")
    .eq("user_id", userId)
    .eq("source", "watch")
    .eq("note", WATCH_NOTE)
    .in("id", ids);
  const rows = (data ?? []) as Array<{ id: string; panels: Record<string, Record<string, number>> }>;
  await Promise.all(
    rows.map(async (r) => {
      const vitals = { ...(r.panels?.["coreVitals"] ?? {}) };
      if (!("steps" in vitals)) return;
      delete vitals["steps"];
      await db
        .from("checkups")
        .update({ panels: { ...r.panels, coreVitals: vitals }, updated_at: new Date().toISOString() })
        .eq("id", r.id)
        .eq("user_id", userId);
    }),
  );
}

export type SyncResult = WatchResult<{ days: number; lastSyncedAt: string; parts: Record<WatchType, WatchPart> }>;

export const syncWatch = (
  userId: string,
  device?: { today?: string | undefined; offsetMinutes?: number | undefined },
): Promise<SyncResult> =>
  guarded<{ days: number; lastSyncedAt: string; parts: Record<WatchType, WatchPart> }>(async () => {
    const cfg = config();
    if (!cfg) return { ok: false, reason: "not_configured" };
    const db = await getAdminDb();
    const { data, error } = await db
      .from("health_connections")
      .select("*")
      .eq("user_id", userId)
      .maybeSingle();
    if (error) throw new DbError("unavailable");
    const held = data as ConnectionRow | null;
    if (!held) return { ok: false, reason: "not_connected" };
    const token = await accessToken(db, held, cfg);
    if (!token) {
      await db.from("health_connections").update({ needs_reconnect: true }).eq("user_id", userId);
      return { ok: false, reason: "reconnect" };
    }

    const started = new Date();
    const clock = wearerClock(device, started);
    const window = watchWindow(clock.today);
    const fold: WatchFold = new Map();
    const parts = {} as Record<WatchType, WatchPart>;
    const problems: GoogleError[] = [];
    await Promise.all(
      WATCH_TYPES.map(async (type) => {
        try {
          parts[type.key] = (await readWatchType(token, type, window, fold, clock, started)) > 0 ? "ok" : "empty";
        } catch (err) {
          parts[type.key] = "failed";
          const problem =
            err instanceof GoogleError ? err : new GoogleError(0, err instanceof Error ? err.name : "unknown error");
          problems.push(problem);
          logEvent("error", "google-health", "provider_failure");
        }
      }),
    );
    if (problems.length === WATCH_TYPES.length) {
      if (problems.every((p) => p.status === 401)) {
        await db.from("health_connections").update({ needs_reconnect: true }).eq("user_id", userId);
        return { ok: false, reason: "reconnect" };
      }
      return { ok: false, reason: "google", detail: problems[0]?.message.slice(0, 300) ?? "" };
    }

    const days = watchDays(fold, window.days);
    const failed = WATCH_TYPES.map((t) => t.key).filter((key) => parts[key] === "failed");
    await saveDays(db, userId, days, WATCH_NOTE, failed);
    if (parts.steps !== "failed") {
      await clearSteps(
        db,
        userId,
        window.days.filter((date) => !days.some((d) => d.date === date)),
      );
    }
    const now = new Date();
    await db.from("health_connections").update({ last_synced_at: now.toISOString() }).eq("user_id", userId);
    return { ok: true, days: days.length, lastSyncedAt: now.toISOString(), parts };
  });

/** Adds seven days of sample watch values so the app can be tried without a physical watch. */
export const loadSampleWatch = (userId: string) =>
  guarded<{ days: number }>(async () => {
    const db = await getAdminDb();
    const days = sampleWatchWeek(new Date());
    await saveDays(db, userId, days, SAMPLE_WATCH_NOTE);
    return { ok: true as const, days: days.length };
  });
