import type { RecordCursor } from "@/lib/production";
import type { UserProfile } from "@/lib/records.server";
import type { Entry } from "./types";

export const HEALTH_SWR_KEY = "arogyasync.swr.v1";
export const HEALTH_SWR_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_CACHE_BYTES = 500_000;

export interface HealthSwrSnapshot {
  userId: string;
  savedAt: number;
  entries?: Entry[];
  cursor?: RecordCursor | null;
  profile?: UserProfile;
}

type StorageRead = Pick<Storage, "getItem" | "removeItem">;
type StorageWrite = Pick<Storage, "getItem" | "setItem" | "removeItem">;

function defaultStorage(): Storage | undefined {
  return typeof window === "undefined" ? undefined : window.localStorage;
}

/**
 * Reads the cached UI snapshot for `userId` only.
 * Single-slot storage guarantees switching accounts never exposes another user's data.
 */
export function readHealthSwrCache(
  userId: string,
  storage: StorageRead | undefined = defaultStorage(),
  now: number = Date.now(),
): HealthSwrSnapshot | null {
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(HEALTH_SWR_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<HealthSwrSnapshot> | null;
    if (
      !parsed ||
      typeof parsed !== "object" ||
      parsed.userId !== userId ||
      typeof parsed.savedAt !== "number" ||
      now - parsed.savedAt > HEALTH_SWR_MAX_AGE_MS ||
      parsed.savedAt > now + 60_000
    ) {
      return null;
    }
    return {
      userId: parsed.userId,
      savedAt: parsed.savedAt,
      ...(Array.isArray(parsed.entries) ? { entries: parsed.entries } : {}),
      ...(parsed.cursor !== undefined ? { cursor: parsed.cursor } : {}),
      ...(parsed.profile ? { profile: parsed.profile } : {}),
    };
  } catch {
    return null;
  }
}

/** Merges new data into the single-slot SWR cache for `userId`, wiping any prior user's cache. */
export function writeHealthSwrCache(
  userId: string,
  patch: Partial<Pick<HealthSwrSnapshot, "entries" | "cursor" | "profile">>,
  storage: StorageWrite | undefined = defaultStorage(),
  now: number = Date.now(),
) {
  if (!storage || !userId) return;
  try {
    const prev = readHealthSwrCache(userId, storage, now);
    const next: HealthSwrSnapshot = {
      userId,
      savedAt: now,
      ...(prev?.entries ? { entries: prev.entries } : {}),
      ...(prev?.cursor !== undefined ? { cursor: prev.cursor } : {}),
      ...(prev?.profile ? { profile: prev.profile } : {}),
      ...patch,
    };
    const serialized = JSON.stringify(next);
    if (serialized.length > MAX_CACHE_BYTES) {
      // Drop entries array first if unusually large, keeping compact profile metadata.
      const trimmed: HealthSwrSnapshot = {
        userId,
        savedAt: now,
        ...(next.profile ? { profile: next.profile } : {}),
      };
      const trimmedStr = JSON.stringify(trimmed);
      if (trimmedStr.length <= MAX_CACHE_BYTES) storage.setItem(HEALTH_SWR_KEY, trimmedStr);
      else storage.removeItem(HEALTH_SWR_KEY);
      return;
    }
    storage.setItem(HEALTH_SWR_KEY, serialized);
  } catch {
    // Ignore storage quota or private-mode restrictions.
  }
}

/** Removes the cached snapshot strictly on sign-out so nothing lingers on shared devices. */
export function clearHealthSwrCache(storage: Pick<Storage, "removeItem"> | undefined = defaultStorage()) {
  if (!storage) return;
  try {
    storage.removeItem(HEALTH_SWR_KEY);
  } catch {
    // Ignore storage errors.
  }
}
