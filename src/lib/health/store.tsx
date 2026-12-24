import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import { toast } from "sonner";
import { deleteCheckup, editCheckup, getCheckups, getProfile, saveCheckups } from "@/lib/records.functions";
import { withEdits, type ValueEdit } from "./edit";
import { checkupFromEntry, entryFromCheckup } from "./rows";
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
  /** Corrects values of a saved record; the change is undone if it cannot be saved. */
  editEntry: (entry: Entry, edits: ValueEdit[]) => void;
  /** Adds the sample 30 days of readings and three lab reports to this account. */
  loadSample: () => Promise<boolean>;
}

const Ctx = createContext<HealthStore | null>(null);
const EMPTY: Entry[] = [];

export function newId() {
  return crypto.randomUUID();
}

export function HealthProvider({ userId, email, fallbackName, children }: { userId: string; email: string; fallbackName: string; children: ReactNode }) {
  const queryClient = useQueryClient();
  // Records and the profile live in MongoDB Atlas and are reached only through signed-in server functions.
  const fetchCheckups = useServerFn(getCheckups);
  const fetchProfile = useServerFn(getProfile);
  const save = useServerFn(saveCheckups);
  const remove = useServerFn(deleteCheckup);
  const patch = useServerFn(editCheckup);

  const entriesKey = useMemo(() => ["health-entries", userId] as const, [userId]);
  const entriesQuery = useQuery({
    queryKey: entriesKey,
    queryFn: async () => {
      const res = await fetchCheckups();
      if (!res.ok) throw new Error(`Records could not be loaded: ${res.reason}`);
      return sortDesc(res.checkups.flatMap((c) => entryFromCheckup(c) ?? []));
    },
    staleTime: 60_000,
    retry: 1,
  });
  const profileQuery = useQuery({
    queryKey: ["profile", userId],
    queryFn: async () => {
      const res = await fetchProfile();
      if (!res.ok) throw new Error(`The profile could not be loaded: ${res.reason}`);
      return res.profile;
    },
    staleTime: 300_000,
    retry: 1,
  });

  const entries = entriesQuery.data ?? EMPTY;
  const row = profileQuery.data;
  const profile = useMemo<Profile>(
    () => ({
      name: row?.name.trim() || fallbackName || email.split("@")[0] || "Your account",
      email,
      ...(row?.age ? { age: row.age } : {}),
      ...(row?.sex ? { sex: row.sex } : {}),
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
      void save({ data: { checkups: [checkupFromEntry(entry)] } })
        .then((res) => (res.ok ? null : res.reason))
        .catch((error: unknown) => (error instanceof Error ? error.message : "unknown"))
        .then((problem) => {
          if (!problem) return;
          console.error("Saving a record failed:", problem);
          setEntries((list) => list.filter((e) => e.id !== entry.id));
          toast.error("That record could not be saved. Check your connection and try again.");
        });
    },
    [setEntries, save],
  );

  const removeEntry = useCallback(
    (id: string) => {
      const removed = queryClient.getQueryData<Entry[]>(entriesKey)?.find((e) => e.id === id);
      setEntries((list) => list.filter((e) => e.id !== id));
      void remove({ data: { id } })
        // A record that is already gone counts as deleted.
        .then((res) => (res.ok || res.reason === "not_found" ? null : res.reason))
        .catch((error: unknown) => (error instanceof Error ? error.message : "unknown"))
        .then((problem) => {
          if (!problem) return;
          console.error("Deleting a record failed:", problem);
          if (removed) setEntries((list) => sortDesc([removed, ...list]));
          toast.error("That record could not be deleted. Try again.");
        });
    },
    [queryClient, entriesKey, setEntries, remove],
  );

  const editEntry = useCallback(
    (entry: Entry, edits: ValueEdit[]) => {
      const swap = (next: Entry) => setEntries((list) => list.map((e) => (e.id === entry.id ? next : e)));
      swap(withEdits(entry, edits));
      const panels: Record<string, Record<string, number>> = {};
      for (const e of edits) (panels[e.panel] ??= {})[e.key] = e.value;
      void patch({ data: { id: entry.id, panels } })
        .then((res) => (res.ok ? null : res.reason))
        .catch((error: unknown) => (error instanceof Error ? error.message : "unknown"))
        .then((problem) => {
          if (!problem) return;
          console.error("Editing a record failed:", problem);
          swap(entry);
          toast.error("That change could not be saved. Check your connection and try again.");
        });
    },
    [setEntries, patch],
  );

  const loadSample = useCallback(async () => {
    const sample = buildSeed(new Date());
    try {
      const res = await save({ data: { checkups: sample.map(checkupFromEntry) } });
      if (!res.ok) throw new Error(res.reason);
    } catch (error) {
      console.error("Loading sample records failed:", error instanceof Error ? error.message : error);
      return false;
    }
    setEntries((list) => sortDesc([...sample, ...list]));
    return true;
  }, [setEntries, save]);

  const snapshot = useMemo(() => buildSnapshot(entries, Date.now(), profile.sex), [entries, profile.sex]);
  const ready = !entriesQuery.isPending && !profileQuery.isPending;
  const failed = entriesQuery.isError || profileQuery.isError;
  const value = useMemo(
    () => ({ ready, failed, entries, snapshot, profile, addEntry, removeEntry, editEntry, loadSample }),
    [ready, failed, entries, snapshot, profile, addEntry, removeEntry, editEntry, loadSample],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHealth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useHealth must be used inside HealthProvider");
  return ctx;
}
