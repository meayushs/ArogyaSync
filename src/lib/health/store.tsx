import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { captureConfirmation } from "@/lib/confirmation";
import { getFamilyProfiles } from "@/lib/family.functions";
import { deleteCheckup, editCheckup, getCheckups, getProfile, saveCheckups, updateProfile, updateSettings } from "@/lib/records.functions";
import { removeProfilePhoto, setProfilePhoto } from "@/lib/photo.functions";
import { withEdits, type ValueEdit } from "./edit";
import {
  readStoredActiveProfileId,
  resolveActiveProfile,
  scopedProfileKey,
  writeStoredActiveProfileId,
  type HealthProfileRecord,
} from "./family";
import { DEFAULT_SETTINGS, EMPTY_PROFILE, GLUCOSE_UNIT_LABEL, glucoseRangeText, glucoseText, syncProfileFromBmi, type ProfileFields, type Settings } from "./profile";
import type { RecordCursor } from "../production";
import type { UploadPayload } from "./moderation";
import { checkupFromEntry, entryFromCheckup } from "./rows";
import { buildDemoDataset } from "./demo";
import { buildSeed } from "./seed";
import { buildSnapshot, sortDesc, type Snapshot } from "./snapshot";
import { readHealthSwrCache, writeHealthSwrCache } from "./swr-cache";
import type { Entry, Profile } from "./types";

interface HealthStore {
  /** The signed-in account, for keying what is cached about it. */
  userId: string;
  /** True when running inside the isolated session-scoped Demo Mode sandbox. */
  isDemo: boolean;
  /** Active family/care profile scoping all reads, writes, and caches. */
  familyProfiles: HealthProfileRecord[];
  familyEnabled: boolean;
  activeProfile: HealthProfileRecord | null;
  activeProfileId: string | null;
  switchProfile: (profileId: string) => void;
  refreshFamilyProfiles: () => Promise<void>;
  /** False until this account's records and profile have loaded. */
  ready: boolean;
  /** True when the records could not be loaded. */
  failed: boolean;
  entries: Entry[];
  hasMore: boolean;
  loadingMore: boolean;
  loadMore: () => Promise<void>;
  snapshot: Snapshot;
  profile: Profile;
  /** The full health profile as saved: body metrics, conditions, medicines, diet and picture. */
  account: ProfileFields;
  settings: Settings;
  /** Saves the health profile; resolves false when it could not be saved. */
  saveProfile: (fields: ProfileFields) => Promise<boolean>;
  /** Sends a prepared photo for its safety check; it is saved and shown only when it passes. */
  savePhoto: (upload: UploadPayload) => Promise<PhotoOutcome>;
  /** Removes the profile photo; resolves false when it could not be removed. */
  removePhoto: () => Promise<boolean>;
  /** Applies a preference at once and undoes it if it cannot be saved. */
  saveSettings: (next: Settings) => void;
  addEntry: (entry: Entry) => Promise<boolean>;
  removeEntry: (id: string) => void;
  /** Corrects values of a saved record; the change is undone if it cannot be saved. */
  editEntry: (entry: Entry, edits: ValueEdit[]) => void;
  /** Adds the sample 30 days of readings and three lab reports to this account. */
  loadSample: () => Promise<boolean>;
}

export type PhotoOutcome = { ok: true } | { ok: false; refused: boolean; message: string };
const PHOTO_UNCHECKED = "The photo could not be checked right now, so it was not saved. Try again in a minute.";

const Ctx = createContext<HealthStore | null>(null);
const EMPTY: Entry[] = [];
type EntryPage = { entries: Entry[]; cursor: RecordCursor | null };

function entryBmi(entry: Entry): number | undefined {
  return entry.kind === "vitals" ? entry.bmi : entry.metrics.find((m) => m.key === "bmi")?.value;
}

export function newId() {
  return crypto.randomUUID();
}

export function HealthProvider({ userId, email, fallbackName, isDemo = false, children }: { userId: string; email: string; fallbackName: string; isDemo?: boolean; children: ReactNode }) {
  const queryClient = useQueryClient();
  const [demoData] = useState(() => (isDemo ? buildDemoDataset() : null));
  const [demoEntries, setDemoEntries] = useState<Entry[]>(() => demoData?.entries ?? []);
  const [demoProfile, setDemoProfile] = useState<ProfileFields>(() => demoData?.profile ?? { ...EMPTY_PROFILE, name: fallbackName });
  const [demoSettings, setDemoSettings] = useState<Settings>(() => demoData?.settings ?? DEFAULT_SETTINGS);
  // Records and the profile live in Supabase Postgres and are reached only through signed-in server functions.
  const fetchCheckups = useServerFn(getCheckups);
  const fetchProfile = useServerFn(getProfile);
  const save = useServerFn(saveCheckups);
  const remove = useServerFn(deleteCheckup);
  const patch = useServerFn(editCheckup);
  const putProfile = useServerFn(updateProfile);
  const putSettings = useServerFn(updateSettings);
  const putPhoto = useServerFn(setProfilePhoto);
  const dropPhoto = useServerFn(removeProfilePhoto);

  const fetchFamily = useServerFn(getFamilyProfiles);
  const [requestedProfileId, setRequestedProfileId] = useState<string | null>(() =>
    isDemo ? null : readStoredActiveProfileId(userId),
  );
  const familyQuery = useQuery({
    queryKey: ["family-profiles", userId] as const,
    queryFn: async () => {
      const res = await fetchFamily();
      if (!res.ok) throw new Error(res.reason);
      return res;
    },
    enabled: !isDemo,
    staleTime: 120_000,
    retry: 1,
  });
  const familyProfiles = useMemo(
    () => (isDemo ? [] : (familyQuery.data?.profiles ?? [])),
    [isDemo, familyQuery.data],
  );
  const familyEnabled = isDemo ? false : Boolean(familyQuery.data?.familyEnabled);
  const activeProfile = useMemo(
    () => resolveActiveProfile(familyProfiles, requestedProfileId),
    [familyProfiles, requestedProfileId],
  );
  const activeProfileId = activeProfile?.id ?? null;
  const isDefaultProfile = !activeProfile || activeProfile.isDefault;

  const switchProfile = useCallback(
    (profileId: string) => {
      if (isDemo || profileId === activeProfileId) return;
      writeStoredActiveProfileId(userId, profileId);
      setRequestedProfileId(profileId);
      void queryClient.invalidateQueries({ queryKey: ["health-entries", userId] });
      void queryClient.invalidateQueries({ queryKey: ["daily-care", userId] });
      void queryClient.invalidateQueries({ queryKey: ["lab-snapshots", userId] });
      void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
      void queryClient.invalidateQueries({ queryKey: ["timeline-events", userId] });
      void queryClient.invalidateQueries({ queryKey: ["emergency-card", userId] });
    },
    [isDemo, activeProfileId, userId, queryClient],
  );

  const refreshFamilyProfiles = useCallback(async () => {
    if (isDemo) return;
    await queryClient.invalidateQueries({ queryKey: ["family-profiles", userId] });
  }, [isDemo, queryClient, userId]);

  const entriesKey = useMemo(
    () => scopedProfileKey("health-entries", userId, activeProfileId),
    [userId, activeProfileId],
  );
  const profileKey = useMemo(
    () => scopedProfileKey("profile", userId, activeProfileId),
    [userId, activeProfileId],
  );
  // Read cached snapshot once per mount ONLY for the default Self profile (never bleed across family members).
  const [swr] = useState(() => readHealthSwrCache(userId));
  const useSelfSwr = isDefaultProfile && !requestedProfileId;
  const entriesQuery = useQuery({
    queryKey: entriesKey,
    queryFn: async () => {
      const res = await fetchCheckups(
        activeProfileId && familyEnabled ? { data: { profileId: activeProfileId } } : undefined,
      );
      if (!res.ok) throw new Error(`Records could not be loaded: ${res.reason}`);
      const page: EntryPage = { entries: sortDesc(res.checkups.flatMap((c) => entryFromCheckup(c) ?? [])), cursor: res.nextCursor ?? null };
      if (isDefaultProfile) writeHealthSwrCache(userId, { entries: page.entries, cursor: page.cursor });
      return page;
    },
    ...(useSelfSwr && swr?.entries ? { initialData: { entries: swr.entries, cursor: swr.cursor ?? null }, initialDataUpdatedAt: 0 } : {}),
    enabled: !isDemo,
    staleTime: 60_000,
    retry: 1,
  });
  const profileQuery = useQuery({
    queryKey: profileKey,
    queryFn: async () => {
      const res = await fetchProfile();
      if (!res.ok) throw new Error(`The profile could not be loaded: ${res.reason}`);
      if (isDefaultProfile) writeHealthSwrCache(userId, { profile: res.profile });
      return res.profile;
    },
    ...(useSelfSwr && swr?.profile ? { initialData: swr.profile, initialDataUpdatedAt: 0 } : {}),
    enabled: !isDemo,
    staleTime: 300_000,
    retry: 1,
  });

  const entries = isDemo ? demoEntries : (entriesQuery.data?.entries ?? EMPTY);
  const [loadingMore, setLoadingMore] = useState(false);
  const hasMore = isDemo ? false : !!entriesQuery.data?.cursor;
  const loadMore = useCallback(async () => {
    const cursor = queryClient.getQueryData<EntryPage>(entriesKey)?.cursor;
    if (!cursor || loadingMore) return;
    setLoadingMore(true);
    try {
      const res = await fetchCheckups({ data: { cursor } });
      if (!res.ok) throw new Error(res.reason);
      const extra = res.checkups.flatMap(c => entryFromCheckup(c) ?? []);
      queryClient.setQueryData<EntryPage>(entriesKey, old => ({ entries: sortDesc([...new Map([...(old?.entries ?? []), ...extra].map(e => [e.id, e])).values()]), cursor: res.nextCursor ?? null }));
    } catch { toast.error("Older records could not be loaded. Try again."); }
    finally { setLoadingMore(false); }
  }, [queryClient, entriesKey, fetchCheckups, loadingMore]);
  const row = profileQuery.data;
  const profile = useMemo<Profile>(
    () =>
      isDemo
        ? {
            name: demoProfile.name,
            email,
            ...(demoProfile.age ? { age: demoProfile.age } : {}),
            ...(demoProfile.sex === "female" || demoProfile.sex === "male" ? { sex: demoProfile.sex } : {}),
          }
        : {
            name: row?.name.trim() || fallbackName || email.split("@")[0] || "Your account",
            email,
            ...(row?.age ? { age: row.age } : {}),
            ...(row?.sex === "female" || row?.sex === "male" ? { sex: row.sex } : {}),
            ...(row?.avatar ? { avatar: row.avatar } : {}),
          },
    [isDemo, demoProfile, row, email, fallbackName],
  );
  const account = useMemo<ProfileFields>(() => {
    if (isDemo) return demoProfile;
    if (!row) return { ...EMPTY_PROFILE, name: profile.name };
    const { userId: _id, email: _email, createdAt: _at, settings: _settings, ...fields } = row;
    return { ...fields, name: profile.name };
  }, [isDemo, demoProfile, row, profile.name]);
  const settings = isDemo ? demoSettings : (row?.settings ?? DEFAULT_SETTINGS);

  type Row = NonNullable<typeof row>;
  const saveProfile = useCallback(
    async (fields: ProfileFields) => {
      if (isDemo) {
        setDemoProfile(fields);
        void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
        toast("Updated in Demo Mode session only");
        return true;
      }
      const confirm = captureConfirmation();
      try {
        const res = await putProfile({ data: fields });
        if (!res.ok) throw new Error(res.reason);
        queryClient.setQueryData<Row>(profileKey, res.profile);
        writeHealthSwrCache(userId, { profile: res.profile });
        void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
        confirm();
        return true;
      } catch (error) {
        console.error("Saving the profile failed:", error instanceof Error ? error.message : error);
        return false;
      }
    },
    [isDemo, putProfile, queryClient, profileKey, userId],
  );

  const savePhoto = useCallback(
    async (upload: UploadPayload): Promise<PhotoOutcome> => {
      if (isDemo) return { ok: false, refused: true, message: "Photo upload is disabled in Demo Mode." };
      try {
        const res = await putPhoto({ data: upload });
        if (res.ok) {
          queryClient.setQueryData<Row>(profileKey, res.profile);
          return { ok: true };
        }
        if (res.refused) return { ok: false, refused: true, message: res.message };
        console.error("The profile photo check could not run:", res.reason, res.detail ?? "");
        return { ok: false, refused: false, message: res.reason === "rate_limit" ? "The photo check is busy. Wait a minute and try again." : PHOTO_UNCHECKED };
      } catch (error) {
        console.error("Saving the profile photo failed:", error instanceof Error ? error.message : error);
        return { ok: false, refused: false, message: PHOTO_UNCHECKED };
      }
    },
    [isDemo, putPhoto, queryClient, profileKey],
  );

  const removePhoto = useCallback(async () => {
    if (isDemo) return true;
    try {
      const res = await dropPhoto();
      if (!res.ok) throw new Error(res.reason);
      queryClient.setQueryData<Row>(profileKey, res.profile);
      return true;
    } catch (error) {
      console.error("Removing the profile photo failed:", error instanceof Error ? error.message : error);
      return false;
    }
  }, [isDemo, dropPhoto, queryClient, profileKey]);

  const saveSettings = useCallback(
    (next: Settings) => {
      if (isDemo) {
        setDemoSettings(next);
        return;
      }
      const confirm = captureConfirmation();
      const before = queryClient.getQueryData<Row>(profileKey)?.settings;
      const apply = (value: Settings) => queryClient.setQueryData<Row>(profileKey, (old) => (old ? { ...old, settings: value } : old));
      apply(next);
      void putSettings({ data: next })
        .then((res) => (res.ok ? null : res.reason))
        .catch((error: unknown) => (error instanceof Error ? error.message : "unknown"))
        .then((problem) => {
          if (!problem) { confirm(); return; }
          console.error("Saving a preference failed:", problem);
          if (before) apply(before);
          toast.error("That preference could not be saved. Check your connection and try again.");
        });
    },
    [isDemo, putSettings, queryClient, profileKey],
  );

  const setEntries = useCallback(
    (update: (list: Entry[]) => Entry[]) => queryClient.setQueryData<EntryPage>(entriesKey, (page) => ({ entries: update(page?.entries ?? []), cursor: page?.cursor ?? null })),
    [queryClient, entriesKey],
  );

  const syncBmiToProfile = useCallback(
    (bmi: number | undefined) => {
      if (bmi === undefined) return;
      if (isDemo) {
        setDemoProfile((prev) => syncProfileFromBmi(prev, bmi) ?? prev);
        return;
      }
      const current = queryClient.getQueryData<Row>(profileKey);
      if (!current) return;
      const { userId: _id, email: _email, createdAt: _at, settings: _settings, ...fields } = current;
      const patched = syncProfileFromBmi(fields, bmi);
      if (!patched) return;
      void saveProfile(patched);
    },
    [isDemo, queryClient, profileKey, saveProfile],
  );

  const addEntry = useCallback(
    (entry: Entry) => {
      const bmi = entryBmi(entry);
      if (isDemo) {
        setDemoEntries((list) => sortDesc([entry, ...list]));
        syncBmiToProfile(bmi);
        void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
        toast("Added to Demo Mode session only");
        return Promise.resolve(true);
      }
      const confirm = captureConfirmation();
      setEntries((list) => sortDesc([entry, ...list]));
      return save({
        data: {
          checkups: [checkupFromEntry(entry)],
          ...(activeProfileId && familyEnabled ? { profileId: activeProfileId } : {}),
        },
        headers: { "Idempotency-Key": entry.id },
      })
        .then((res) => (res.ok ? null : res.reason))
        .catch((error: unknown) => (error instanceof Error ? error.message : "unknown"))
        .then((problem) => {
          if (!problem) {
            confirm();
            syncBmiToProfile(bmi);
            void queryClient.invalidateQueries({ queryKey: ["lab-snapshots", userId] });
            void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
            return true;
          }
          console.error("Saving a record failed:", problem);
          setEntries((list) => list.filter((e) => e.id !== entry.id));
          toast.error("That record could not be saved. Check your connection and try again.");
          return false;
        });
    },
    [isDemo, setEntries, save, syncBmiToProfile, queryClient, userId, activeProfileId, familyEnabled],
  );

  const removeEntry = useCallback(
    (id: string) => {
      if (isDemo) {
        setDemoEntries((list) => list.filter((e) => e.id !== id));
        void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
        return;
      }
      const removed = queryClient.getQueryData<EntryPage>(entriesKey)?.entries.find((e) => e.id === id);
      setEntries((list) => list.filter((e) => e.id !== id));
      void remove({ data: { id } })
        // A record that is already gone counts as deleted.
        .then((res) => (res.ok || res.reason === "not_found" ? null : res.reason))
        .catch((error: unknown) => (error instanceof Error ? error.message : "unknown"))
        .then((problem) => {
          if (!problem) {
            void queryClient.invalidateQueries({ queryKey: ["lab-snapshots", userId] });
            void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
            return;
          }
          console.error("Deleting a record failed:", problem);
          if (removed) setEntries((list) => sortDesc([removed, ...list]));
          toast.error("That record could not be deleted. Try again.");
        });
    },
    [isDemo, queryClient, entriesKey, setEntries, remove, userId],
  );

  const editEntry = useCallback(
    (entry: Entry, edits: ValueEdit[]) => {
      const updated = withEdits(entry, edits);
      const bmi = edits.some((e) => e.key === "bmi") ? entryBmi(updated) : undefined;
      if (isDemo) {
        setDemoEntries((list) => list.map((e) => (e.id === entry.id ? updated : e)));
        syncBmiToProfile(bmi);
        void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
        return;
      }
      const swap = (next: Entry) => setEntries((list) => list.map((e) => (e.id === entry.id ? next : e)));
      swap(updated);
      const panels: Record<string, Record<string, number>> = {};
      for (const e of edits) (panels[e.panel] ??= {})[e.key] = e.value;
      void patch({ data: { id: entry.id, panels } })
        .then((res) => (res.ok ? null : res.reason))
        .catch((error: unknown) => (error instanceof Error ? error.message : "unknown"))
        .then((problem) => {
          if (!problem) {
            syncBmiToProfile(bmi);
            void queryClient.invalidateQueries({ queryKey: ["lab-snapshots", userId] });
            void queryClient.invalidateQueries({ queryKey: ["trend-insight", userId] });
            return;
          }
          console.error("Editing a record failed:", problem);
          swap(entry);
          toast.error("That change could not be saved. Check your connection and try again.");
        });
    },
    [isDemo, setEntries, patch, syncBmiToProfile, queryClient, userId],
  );

  const loadSample = useCallback(async () => {
    if (isDemo) return true;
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
  }, [isDemo, setEntries, save]);

  const snapshot = useMemo(() => buildSnapshot(entries, Date.now(), profile.sex), [entries, profile.sex]);
  const ready = isDemo ? true : (!entriesQuery.isPending && !profileQuery.isPending);
  const failed = isDemo ? false : (entriesQuery.isError || profileQuery.isError);
  const value = useMemo(
    () => ({ userId, isDemo, familyProfiles, familyEnabled, activeProfile, activeProfileId, switchProfile, refreshFamilyProfiles, ready, failed, entries, hasMore, loadingMore, loadMore, snapshot, profile, account, settings, saveProfile, savePhoto, removePhoto, saveSettings, addEntry, removeEntry, editEntry, loadSample }),
    [userId, isDemo, familyProfiles, familyEnabled, activeProfile, activeProfileId, switchProfile, refreshFamilyProfiles, ready, failed, entries, hasMore, loadingMore, loadMore, snapshot, profile, account, settings, saveProfile, savePhoto, removePhoto, saveSettings, addEntry, removeEntry, editEntry, loadSample],
  );

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useHealth() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useHealth must be used inside HealthProvider");
  return ctx;
}

/** Blood sugar is stored in mg/dL; this writes it in the unit chosen in Settings. */
export function useGlucose() {
  const unit = useHealth().settings.glucoseUnit;
  return useMemo(
    () => ({
      unit,
      label: GLUCOSE_UNIT_LABEL[unit],
      show: (mgdl: number) => glucoseText(mgdl, unit),
      range: (text: string) => glucoseRangeText(text, unit),
    }),
    [unit],
  );
}
