import { useQuery, useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import type { Json } from "@/integrations/supabase/types";
import { entryFromRow, rowFromEntry } from "./rows";
import { buildSeed } from "./seed";
import { buildSnapshot, sortDesc, type Snapshot } from "./snapshot";
import type { Entry, Profile } from "./types";

interface HealthStore {
  /** False until this account's records and profile have loaded. */
  ready: boolean;
  /** True when the records could not be loaded. */
  failed: boolean;
  entries: Entry[];
  snapshot: Snapshot;
  profile: Profile;
  addEntry: (entry: Entry) => void;
  removeEntry: (id: string) => void;
  /** Adds the sample 30 days of readings and three lab reports to this account. */
  loadSample: () => Promise<boolean>;
}

const Ctx = createContext<HealthStore | null>(null);
const EMPTY: Entry[] = [];

export function newId() {
  return crypto.randomUUID();
}

async function fetchEntries(): Promise<Entry[]> {
  const { data, error } = await supabase
    .from("health_entries")
    .select("id, kind, recorded_at, data")
    .order("recorded_at", { ascending: false })
    .limit(1000);
  if (error) throw error;
  return sortDesc(data.flatMap((row) => entryFromRow(row) ?? []));
}

async function fetchProfile(userId: string) {
  const { data, error } = await supabase.from("profiles").select("full_name, age, sex").eq("id", userId).maybeSingle();
  if (error) throw error;
  return data;
}

export function HealthProvider({ userId, email, fallbackName, children }: { userId: string; email: string; fallbackName: string; children: ReactNode }) {
  const queryClient = useQueryClient();
  const entriesKey = useMemo(() => ["health-entries", userId] as const, [userId]);
  const entriesQuery = useQuery({ queryKey: entriesKey, queryFn: fetchEntries, staleTime: 60_000 });
  const profileQuery = useQuery({ queryKey: ["profile", userId], queryFn: () => fetchProfile(userId), staleTime: 300_000 });

  const entries = entriesQuery.data ?? EMPTY;
  const row = profileQuery.data;
  const profile = useMemo<Profile>(
    () => ({
      name: row?.full_name?.trim() || fallbackName || email.split("@")[0] || "Your account",
      email,
      ...(row?.age ? { age: row.age } : {}),
      ...(row?.sex === "female" || row?.sex === "male" ? { sex: row.sex } : {}),
    }),
    [row, email, fallbackName],
  );

  const setEntries = useCallback(
    (update: (list: Entry[]) => Entry[]) => queryClient.setQueryData<Entry[]>(entriesKey, (list) => update(list ?? [])),
    [queryClient, entriesKey],
  );

  const addEntry = useCallback(
    (entry: Entry) => {
      setEntries((list) => sortDesc([entry, ...list]));
      const r = rowFromEntry(entry);
      void supabase
        .from("health_entries")
        .insert({ ...r, data: r.data as NonNullable<Json> })
        .then(({ error }) => {
          if (!error) return;
          console.error("Saving a record failed:", error.message);
          setEntries((list) => list.filter((e) => e.id !== entry.id));
          toast.error("That record could not be saved. Check your connection and try again.");
        });
    },
    [setEntries],
  );

  const removeEntry = useCallback(
    (id: string) => {
      const removed = queryClient.getQueryData<Entry[]>(entriesKey)?.find((e) => e.id === id);
      setEntries((list) => list.filter((e) => e.id !== id));
      void supabase
        .from("health_entries")
        .delete()
        .eq("id", id)
        .then(({ error }) => {
          if (!error) return;
          console.error("Deleting a record failed:", error.message);
          if (removed) setEntries((list) => sortDesc([removed, ...list]));
          toast.error("That record could not be deleted. Try again.");
        });
    },
    [queryClient, entriesKey, setEntries],
  );

  const loadSample = useCallback(async () => {
    const sample = buildSeed(new Date());
    const { error } = await supabase.from("health_entries").insert(
      sample.map((e) => {
        const r = rowFromEntry(e);
        return { ...r, data: r.data as NonNullable<Json> };
      }),
    );
    if (error) {
      console.error("Loading sample records failed:", error.message);
      return false;
    }
    setEntries((list) => sortDesc([...sample, ...list]));
    return true;
  }, [setEntries]);

  const snapshot = useMemo(() => buildSnapshot(entries, Date.now(), profile.sex), [entries, profile.sex]);
  const ready = !entriesQuery.isPending && !profileQuery.isPending;
  const failed = entriesQuery.isError;
  const value = useMemo(
    () => ({ ready, failed, entries, snapshot, profile, addEntry, removeEntry, loadSample }),
    [ready, failed, entries, snapshot, profile, addEntry, removeEntry, loadSample],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHealth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useHealth must be used inside HealthProvider");
  return ctx;
}
