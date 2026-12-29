/**
 * Offline-First IndexedDB mutation queue & read cache for "Airplane Mode" resilience.
 * Zero external packages; strictly keyed by userId and wiped cleanly on sign-out.
 */

const DB_NAME = "arogyasync-offline-v1";
const DB_VERSION = 1;
const STORE_QUEUE = "mutations";
const STORE_CACHE = "snapshots";

export type OfflineMutationKind = "dose" | "calorie_log";

export interface OfflineMutation {
  idempotencyKey: string;
  userId: string;
  kind: OfflineMutationKind;
  payload: unknown;
  createdAt: number;
  attempts: number;
}

export interface OfflineHealthSnapshot {
  key: string;
  userId: string;
  data: unknown;
  savedAt: number;
}

function hasIndexedDb(): boolean {
  return typeof window !== "undefined" && typeof window.indexedDB !== "undefined";
}

function openOfflineDb(): Promise<IDBDatabase | null> {
  if (!hasIndexedDb()) return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_QUEUE)) {
          const q = db.createObjectStore(STORE_QUEUE, { keyPath: "idempotencyKey" });
          q.createIndex("by_user", "userId", { unique: false });
        }
        if (!db.objectStoreNames.contains(STORE_CACHE)) {
          const c = db.createObjectStore(STORE_CACHE, { keyPath: "key" });
          c.createIndex("by_user", "userId", { unique: false });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
      req.onblocked = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

function isQuotaError(err: unknown): boolean {
  return (
    err instanceof DOMException &&
    (err.name === "QuotaExceededError" || err.code === 22 || err.code === 1014)
  );
}

/** Queues an offline mutation safely under an idempotencyKey. Returns false if quota is exceeded or IDB unavailable. */
export async function enqueueOfflineMutation(
  mutation: Omit<OfflineMutation, "createdAt" | "attempts">,
): Promise<{ ok: boolean; quotaExceeded?: boolean }> {
  const db = await openOfflineDb();
  if (!db) return { ok: false };
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, "readwrite");
      const store = tx.objectStore(STORE_QUEUE);
      const record: OfflineMutation = {
        ...mutation,
        createdAt: Date.now(),
        attempts: 0,
      };
      const req = store.put(record);
      req.onerror = () => resolve({ ok: false, quotaExceeded: isQuotaError(req.error) });
      tx.oncomplete = () => resolve({ ok: true });
      tx.onerror = () => resolve({ ok: false, quotaExceeded: isQuotaError(tx.error) });
    } catch (err) {
      resolve({ ok: false, quotaExceeded: isQuotaError(err) });
    }
  });
}

/** Lists queued mutations for a single signed-in user in FIFO order. */
export async function listOfflineMutations(userId: string): Promise<OfflineMutation[]> {
  if (!userId) return [];
  const db = await openOfflineDb();
  if (!db) return [];
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, "readonly");
      const index = tx.objectStore(STORE_QUEUE).index("by_user");
      const req = index.getAll(userId);
      req.onsuccess = () => {
        const rows = (req.result ?? []) as OfflineMutation[];
        rows.sort((a, b) => a.createdAt - b.createdAt);
        resolve(rows);
      };
      req.onerror = () => resolve([]);
    } catch {
      resolve([]);
    }
  });
}

/** Removes a successfully synced mutation by its idempotencyKey. */
export async function removeOfflineMutation(idempotencyKey: string): Promise<void> {
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_QUEUE, "readwrite");
      tx.objectStore(STORE_QUEUE).delete(idempotencyKey);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Caches a read-only snapshot (active meds, health card) for offline viewing. */
export async function putOfflineSnapshot(userId: string, name: string, data: unknown): Promise<void> {
  if (!userId) return;
  const db = await openOfflineDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(STORE_CACHE, "readwrite");
      const entry: OfflineHealthSnapshot = {
        key: `${userId}:${name}`,
        userId,
        data,
        savedAt: Date.now(),
      };
      tx.objectStore(STORE_CACHE).put(entry);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

/** Reads an offline snapshot for `userId` only. */
export async function getOfflineSnapshot<T>(userId: string, name: string): Promise<T | null> {
  if (!userId) return null;
  const db = await openOfflineDb();
  if (!db) return null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_CACHE, "readonly");
      const req = tx.objectStore(STORE_CACHE).get(`${userId}:${name}`);
      req.onsuccess = () => {
        const entry = req.result as OfflineHealthSnapshot | undefined;
        if (!entry || entry.userId !== userId) resolve(null);
        else resolve(entry.data as T);
      };
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/** Strictly wipes ALL queued items and offline snapshots on sign-out to protect shared devices. */
export async function clearAllOfflineData(): Promise<void> {
  const db = await openOfflineDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction([STORE_QUEUE, STORE_CACHE], "readwrite");
        tx.objectStore(STORE_QUEUE).clear();
        tx.objectStore(STORE_CACHE).clear();
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      }
    });
  }
  if (typeof window !== "undefined" && "caches" in window) {
    try {
      const names = await window.caches.keys();
      await Promise.all(
        names
          .filter((n) => n.startsWith("arogyasync-data-"))
          .map((n) => window.caches.delete(n)),
      );
    } catch {
      // Ignore cache cleanup errors.
    }
  }
}

/** Drains the offline queue sequentially with an in-memory lock so flaky reconnects never replay twice concurrently. */
const draining = new Set<string>();

export async function drainOfflineQueue(
  userId: string,
  handler: (item: OfflineMutation) => Promise<boolean>,
): Promise<{ synced: number; remaining: number }> {
  if (!userId || draining.has(userId)) {
    const rest = await listOfflineMutations(userId);
    return { synced: 0, remaining: rest.length };
  }
  draining.add(userId);
  let synced = 0;
  try {
    const queue = await listOfflineMutations(userId);
    for (const item of queue) {
      try {
        const ok = await handler(item);
        if (ok) {
          await removeOfflineMutation(item.idempotencyKey);
          synced += 1;
        }
      } catch {
        // Stop draining on network loss; keep remaining items safely queued.
        break;
      }
    }
    const remaining = (await listOfflineMutations(userId)).length;
    return { synced, remaining };
  } finally {
    draining.delete(userId);
  }
}
