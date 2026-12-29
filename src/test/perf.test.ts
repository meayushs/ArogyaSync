import { describe, expect, it } from "vitest";
import { isChunkLoadError } from "@/lib/chunk-error";
import {
  HEALTH_SWR_KEY,
  HEALTH_SWR_MAX_AGE_MS,
  clearHealthSwrCache,
  readHealthSwrCache,
  writeHealthSwrCache,
} from "@/lib/health/swr-cache";

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (k: string) => map.get(k) ?? null,
    setItem: (k: string, v: string) => void map.set(k, v),
    removeItem: (k: string) => void map.delete(k),
  };
}

describe("health SWR cache isolation and freshness", () => {
  const now = 1_700_000_000_000;

  it("hydrates cached snapshot for the same user and blocks cross-user leakage", () => {
    const store = memoryStorage();
    writeHealthSwrCache(
      "user-a",
      {
        entries: [{ id: "e1", kind: "vitals", at: "2026-12-28T10:00:00.000Z", systolic: 118, diastolic: 78 }],
        cursor: null,
      },
      store,
      now,
    );

    const hit = readHealthSwrCache("user-a", store, now + 1000);
    expect(hit?.userId).toBe("user-a");
    expect(hit?.entries).toHaveLength(1);

    // Different account MUST never see user-a's cached snapshot.
    expect(readHealthSwrCache("user-b", store, now + 1000)).toBeNull();
  });

  it("evicts expired entries, survives corrupt JSON, and clears cleanly on sign-out", () => {
    const store = memoryStorage();
    writeHealthSwrCache("user-a", { entries: [] }, store, now);
    expect(readHealthSwrCache("user-a", store, now + HEALTH_SWR_MAX_AGE_MS + 1)).toBeNull();

    store.setItem(HEALTH_SWR_KEY, "{not valid json");
    expect(readHealthSwrCache("user-a", store, now)).toBeNull();

    writeHealthSwrCache("user-a", { entries: [] }, store, now);
    clearHealthSwrCache(store);
    expect(readHealthSwrCache("user-a", store, now)).toBeNull();
  });
});

describe("stale chunk deployment error detection", () => {
  it("detects dynamic-import and ChunkLoadError failures without matching unrelated errors", () => {
    expect(isChunkLoadError(new Error("Failed to fetch dynamically imported module: /assets/foo.js"))).toBe(true);
    expect(isChunkLoadError(new Error("ChunkLoadError: Loading chunk 4 failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Importing a module script failed."))).toBe(true);
    expect(isChunkLoadError(new Error("Network timeout saving record"))).toBe(false);
  });
});
