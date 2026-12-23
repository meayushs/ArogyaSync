import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { buildSeed } from "./seed";
import { buildSnapshot, sortDesc, type Snapshot } from "./snapshot";
import type { Entry } from "./types";

const KEY = "arogyasync.records.v1";

interface HealthStore {
  /** False during server render and the first client frame, while records load from this device. */
  ready: boolean;
  entries: Entry[];
  snapshot: Snapshot;
  addEntry: (entry: Entry) => void;
  removeEntry: (id: string) => void;
  resetDemo: () => void;
}

const Ctx = createContext<HealthStore | null>(null);

export function newId() {
  return `r-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 7)}`;
}

function load(): Entry[] | null {
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as Entry[]) : null;
  } catch {
    return null;
  }
}

export function HealthProvider({ children }: { children: ReactNode }) {
  const [entries, setEntries] = useState<Entry[]>([]);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setEntries(sortDesc(load() ?? buildSeed(new Date())));
    setReady(true);
  }, []);

  useEffect(() => {
    if (!ready) return;
    try {
      window.localStorage.setItem(KEY, JSON.stringify(entries));
    } catch {
      // Storage can be unavailable in private windows; the session still works in memory.
    }
  }, [entries, ready]);

  const addEntry = useCallback((entry: Entry) => setEntries((list) => sortDesc([entry, ...list])), []);
  const removeEntry = useCallback((id: string) => setEntries((list) => list.filter((e) => e.id !== id)), []);
  const resetDemo = useCallback(() => setEntries(sortDesc(buildSeed(new Date()))), []);

  const snapshot = useMemo(() => buildSnapshot(entries), [entries]);
  const value = useMemo(
    () => ({ ready, entries, snapshot, addEntry, removeEntry, resetDemo }),
    [ready, entries, snapshot, addEntry, removeEntry, resetDemo],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHealth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useHealth must be used inside HealthProvider");
  return ctx;
}
