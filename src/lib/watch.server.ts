import type { Db } from "mongodb";
import {
  SAMPLE_WATCH_NOTE,
  WATCH_DAYS,
  WATCH_NOTE,
  WATCH_SCOPES,
  WATCH_TYPES,
  addWatchPoints,
  checkupFromWatchDay,
  sampleWatchWeek,
  watchDays,
  type WatchDay,
  type WatchFailure,
  type WatchFold,
  type WatchPart,
  type WatchType,
} from "./health/watch";
import { MongoError, withDb } from "./mongo.server";

// Google Health for one signed-in user. The tokens live in the MongoDB `health_connections` collection,
// encrypted, keyed by the user id from their verified sign-in. They never leave the server.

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

interface ConnectionDoc {
  _id: string;
  userId: string;
  provider: "google_health";
  access: string;
  refresh: string;
  expiresAt: Date;
  scope: string;
  connectedAt: Date;
  lastSyncedAt?: Date;
  needsReconnect?: boolean;
}
interface StateDoc {
  _id: string;
  userId: string;
  createdAt: Date;
}
const connections = (db: Db) => db.collection<ConnectionDoc>("health_connections");
const states = (db: Db) => db.collection<StateDoc>("oauth_states");

export type WatchResult<T> = ({ ok: true } & T) | { ok: false; reason: WatchFailure; detail?: string };

async function guarded<T extends object>(run: () => Promise<WatchResult<T>>): Promise<WatchResult<T>> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof MongoError) return { ok: false, reason: error.reason };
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

/** A record id that is always the same for one user and one day, so a second sync updates the day instead of adding it again. */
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
    await withDb((db) => states(db).insertOne({ _id: state, userId, createdAt: new Date() }));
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
  error?: unknown;
  error_description?: unknown;
}

async function tokenRequest(cfg: Config, params: Record<string, string>) {
  const res = await fetch(TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: cfg.clientId, client_secret: cfg.clientSecret, ...params }),
    signal: AbortSignal.timeout(15_000),
  });
  const body = (await res.json().catch(() => ({}))) as TokenReply;
  return { ok: res.ok, body };
}

export type ConnectOutcome = "connected" | "expired" | "failed" | "not_configured";

/** Finishes the round trip from Google: checks the ticket, swaps the code for tokens and stores them for that user. */
export async function finishConnect(code: string, state: string): Promise<ConnectOutcome> {
  const cfg = config();
  if (!cfg) return "not_configured";
  if (!/^[0-9a-f]{64}$/.test(state)) return "expired";
  try {
    return await withDb(async (db) => {
      // The ticket is removed as it is read, so it works once.
      const ticket = await states(db).findOneAndDelete({ _id: state });
      if (!ticket || Date.now() - ticket.createdAt.getTime() > STATE_MINUTES * 60_000) return "expired";
      const { ok, body } = await tokenRequest(cfg, { grant_type: "authorization_code", code, redirect_uri: cfg.redirectUri });
      if (!ok || typeof body.access_token !== "string") {
        console.error(`[Google Health] The code could not be exchanged: ${String(body.error ?? "unknown")}`);
        return "failed";
      }
      const held = await connections(db).findOne({ userId: ticket.userId });
      const refresh = typeof body.refresh_token === "string" ? await seal(body.refresh_token, cfg) : held?.refresh;
      if (!refresh) {
        console.error("[Google Health] Google returned no refresh token.");
        return "failed";
      }
      const now = new Date();
      await connections(db).updateOne(
        { userId: ticket.userId },
        {
          $set: {
            provider: "google_health",
            access: await seal(body.access_token, cfg),
            refresh,
            expiresAt: new Date(now.getTime() + (Number(body.expires_in) || 3600) * 1000),
            scope: typeof body.scope === "string" ? body.scope : "",
            connectedAt: now,
            needsReconnect: false,
          },
          $setOnInsert: { _id: crypto.randomUUID(), userId: ticket.userId },
        },
        { upsert: true },
      );
      return "connected";
    });
  } catch (error) {
    if (error instanceof MongoError) return "failed";
    console.error(`[Google Health] Connecting failed: ${error instanceof Error ? error.name : "unknown error"}`);
    return "failed";
  }
}

export const watchStatus = (userId: string) =>
  guarded<{ configured: boolean; connected: boolean; needsReconnect: boolean; lastSyncedAt: string | null }>(() =>
    withDb(async (db) => {
      const held = await connections(db).findOne({ userId });
      return {
        ok: true as const,
        configured: config() !== null,
        connected: !!held && !held.needsReconnect,
        needsReconnect: !!held?.needsReconnect,
        lastSyncedAt: held?.lastSyncedAt ? held.lastSyncedAt.toISOString() : null,
      };
    }),
  );

export const disconnectWatch = (userId: string) =>
  guarded<{ removed: boolean }>(() =>
    withDb(async (db) => {
      const held = await connections(db).findOneAndDelete({ userId });
      const cfg = config();
      const token = held && cfg ? await unseal(held.refresh, cfg) : null;
      // Asking Google to forget the grant is a courtesy; the stored tokens are already gone.
      if (token) {
        await fetch(REVOKE_URL, {
          method: "POST",
          headers: { "Content-Type": "application/x-www-form-urlencoded" },
          body: new URLSearchParams({ token }),
          signal: AbortSignal.timeout(8000),
        }).catch(() => undefined);
      }
      return { ok: true as const, removed: !!held };
    }),
  );

// ---- Reading the watch ----

/** A usable access token for this connection, renewed with the refresh token when it has run out. */
async function accessToken(db: Db, held: ConnectionDoc, cfg: Config): Promise<string | null> {
  if (held.expiresAt.getTime() - 60_000 > Date.now()) {
    const token = await unseal(held.access, cfg);
    if (token) return token;
  }
  const refresh = await unseal(held.refresh, cfg);
  if (!refresh) return null;
  const { ok, body } = await tokenRequest(cfg, { grant_type: "refresh_token", refresh_token: refresh });
  if (!ok || typeof body.access_token !== "string") {
    console.error(`[Google Health] The access token could not be renewed: ${String(body.error ?? "unknown")}`);
    return null;
  }
  await connections(db).updateOne(
    { userId: held.userId },
    { $set: { access: await seal(body.access_token, cfg), expiresAt: new Date(Date.now() + (Number(body.expires_in) || 3600) * 1000) } },
  );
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

/** Reads one data type page by page into the running totals; returns how many points were used. */
async function readType(token: string, type: (typeof WATCH_TYPES)[number], since: string, fold: WatchFold) {
  let used = 0;
  let pageToken = "";
  for (let page = 0; page < type.maxPages; page += 1) {
    const query = new URLSearchParams({ pageSize: String(type.pageSize), filter: `${type.time} >= "${since}"` });
    if (pageToken) query.set("pageToken", pageToken);
    const res = await fetch(`${API}/${type.path}/dataPoints?${query.toString()}`, {
      headers: { Authorization: `Bearer ${token}` },
      signal: AbortSignal.timeout(20_000),
    });
    const body = (await res.json().catch(() => ({}))) as { dataPoints?: unknown; nextPageToken?: unknown; error?: { message?: unknown } };
    if (!res.ok) throw new GoogleError(res.status, typeof body.error?.message === "string" ? body.error.message : `HTTP ${res.status}`);
    used += addWatchPoints(fold, type.key, body.dataPoints);
    if (typeof body.nextPageToken !== "string" || !body.nextPageToken) break;
    pageToken = body.nextPageToken;
  }
  return used;
}

async function saveDays(db: Db, userId: string, days: WatchDay[], note: string) {
  if (!days.length) return;
  const now = new Date();
  const ops = await Promise.all(
    days.map(async (day) => {
      const { id, recordedAt, ...rest } = checkupFromWatchDay(await watchDayId(userId, day.date), day, note);
      return {
        updateOne: {
          filter: { _id: id, userId },
          update: { $set: { ...rest, recordedAt: new Date(recordedAt), updatedAt: now }, $setOnInsert: { createdAt: now } },
          upsert: true,
        },
      };
    }),
  );
  await db.collection<{ _id: string; userId: string }>("checkups").bulkWrite(ops, { ordered: false });
}

export type SyncResult = WatchResult<{ days: number; lastSyncedAt: string; parts: Record<WatchType, WatchPart> }>;

/** Reads the last seven days from Google Health and saves one record per day. A data type that fails or is empty does not stop the others. */
export const syncWatch = (userId: string): Promise<SyncResult> =>
  guarded(async () => {
    const cfg = config();
    if (!cfg) return { ok: false, reason: "not_configured" };
    return withDb(async (db): Promise<SyncResult> => {
      const held = await connections(db).findOne({ userId });
      if (!held) return { ok: false, reason: "not_connected" };
      const token = await accessToken(db, held, cfg);
      if (!token) {
        await connections(db).updateOne({ userId }, { $set: { needsReconnect: true } });
        return { ok: false, reason: "reconnect" };
      }
      const since = new Date(Date.now() - WATCH_DAYS * 86_400_000).toISOString();
      const fold: WatchFold = new Map();
      const parts = {} as Record<WatchType, WatchPart>;
      const problems: GoogleError[] = [];
      await Promise.all(
        WATCH_TYPES.map(async (type) => {
          try {
            parts[type.key] = (await readType(token, type, since, fold)) > 0 ? "ok" : "empty";
          } catch (error) {
            parts[type.key] = "failed";
            const problem = error instanceof GoogleError ? error : new GoogleError(0, error instanceof Error ? error.name : "unknown error");
            problems.push(problem);
            console.error(`[Google Health] ${type.path} could not be read: ${problem.status} ${problem.message}`);
          }
        }),
      );
      if (problems.length === WATCH_TYPES.length) {
        if (problems.every((p) => p.status === 401)) {
          await connections(db).updateOne({ userId }, { $set: { needsReconnect: true } });
          return { ok: false, reason: "reconnect" };
        }
        return { ok: false, reason: "google", detail: problems[0]?.message.slice(0, 300) ?? "" };
      }
      const days = watchDays(fold);
      await saveDays(db, userId, days, WATCH_NOTE);
      const now = new Date();
      await connections(db).updateOne({ userId }, { $set: { lastSyncedAt: now } });
      return { ok: true, days: days.length, lastSyncedAt: now.toISOString(), parts };
    });
  });

/** Adds seven days of made-up watch values, so the app can be tried without a watch. */
export const loadSampleWatch = (userId: string) =>
  guarded<{ days: number }>(() =>
    withDb(async (db) => {
      const days = sampleWatchWeek(new Date());
      await saveDays(db, userId, days, SAMPLE_WATCH_NOTE);
      return { ok: true as const, days: days.length };
    }),
  );
