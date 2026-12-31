import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { captureConfirmation } from "@/lib/confirmation";
import { getDailyCare, saveMedication, deleteMedication, recordDose, saveReminders } from "@/lib/care.functions";
import { enqueueOfflineMutation, getOfflineSnapshot, putOfflineSnapshot } from "@/lib/offline-queue";
import { buildDemoDataset } from "./demo";
import { adherence, localDate, scheduledOn, quietAt, DEFAULT_REMINDERS, type Medication, type DoseLog, type DoseAction, reminderSettingsSchema } from "./medications";
import { useHealth } from "./store";
import type { z } from "zod";

type CareData = {
  medications: Medication[];
  logs: DoseLog[];
  summary: ReturnType<typeof adherence>;
  reminders: z.infer<typeof reminderSettingsSchema>;
};

type CareMutationVar =
  | { kind: "save"; medication: Medication }
  | { kind: "delete"; id: string }
  | { kind: "dose"; action: DoseAction }
  | { kind: "settings"; settings: CareData["reminders"] };

function isNetworkFailure(err: unknown): boolean {
  if (typeof navigator !== "undefined" && !navigator.onLine) return true;
  if (err instanceof TypeError) return true;
  const msg = err instanceof Error ? err.message.toLowerCase() : "";
  return msg.includes("network") || msg.includes("fetch") || msg.includes("offline");
}

function useCareState() {
  const { userId, activeProfileId, isDemo } = useHealth();
  const [date, setDate] = useState("");
  useEffect(() => {
    setDate(localDate());
    const t = setInterval(() => setDate(localDate()), 30000);
    return () => clearInterval(t);
  }, []);

  const [demoState, setDemoState] = useState<CareData | null>(() => {
    if (!isDemo) return null;
    const d = buildDemoDataset();
    return {
      medications: d.medications,
      logs: d.logs,
      summary: adherence(d.medications, d.logs, localDate()),
      reminders: d.reminders,
    };
  });

  const client = useQueryClient();
  const key = ["daily-care", userId, activeProfileId ?? "self", date];
  const get = useServerFn(getDailyCare);
  const put = useServerFn(saveMedication);
  const drop = useServerFn(deleteMedication);
  const record = useServerFn(recordDose);
  const preferences = useServerFn(saveReminders);

  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      try {
        const r = await get({ data: { date } });
        if (!r.ok) throw new Error("Pill schedules could not be loaded.");
        const parsed = reminderSettingsSchema.safeParse(r.reminders);
        const shaped: CareData = {
          ...r,
          reminders: parsed.success ? parsed.data : DEFAULT_REMINDERS,
        };
        void putOfflineSnapshot(userId, "daily-care", shaped);
        return shaped;
      } catch (err) {
        // Offline-first fallback: serve the user's cached schedule when Airplane Mode is active.
        if (isNetworkFailure(err)) {
          const cached = await getOfflineSnapshot<CareData>(userId, "daily-care");
          if (cached) return { ...cached, summary: adherence(cached.medications, cached.logs, date) };
        }
        throw err;
      }
    },
    enabled: !isDemo && !!date,
    staleTime: 30000,
    refetchInterval: 60000,
    retry: 1,
  });

  const applyLocal = (old: CareData, v: CareMutationVar): CareData => {
    const next = { ...old };
    if (v.kind === "save") next.medications = [v.medication, ...old.medications.filter((m) => m.id !== v.medication.id)];
    if (v.kind === "delete") next.medications = old.medications.filter((m) => m.id !== v.id);
    if (v.kind === "settings") next.reminders = v.settings;
    if (v.kind === "dose") {
      next.logs = [
        ...old.logs.filter((l) => !(l.medicationId === v.action.medicationId && l.date === v.action.date && l.time === v.action.time)),
        {
          ...v.action,
          id: "pending",
          updatedAt: new Date().toISOString(),
          snoozedUntil: v.action.status === "snoozed" ? new Date(Date.now() + 900000).toISOString() : null,
        },
      ];
    }
    next.summary = adherence(next.medications, next.logs, date || localDate());
    return next;
  };

  const mutation = useMutation({
    mutationFn: async (v: CareMutationVar) => {
      if (isDemo) {
        setDemoState((prev) => (prev ? applyLocal(prev, v) : prev));
        return { ok: true as const, queuedOffline: false };
      }
      const idempotencyKey = crypto.randomUUID();
      const headers = { "Idempotency-Key": idempotencyKey };

      // Queue dose check-ins cleanly in IndexedDB when offline (Airplane Mode resilience).
      if (v.kind === "dose" && typeof navigator !== "undefined" && !navigator.onLine) {
        const queued = await enqueueOfflineMutation({
          idempotencyKey,
          userId,
          kind: "dose",
          payload: v.action,
        });
        if (!queued.ok) {
          throw new Error(
            queued.quotaExceeded
              ? "Device storage is full — reconnect to save this dose."
              : "Could not save offline on this browser.",
          );
        }
        window.dispatchEvent(new Event("arogyasync:offline-queue"));
        return { ok: true as const, queuedOffline: true };
      }

      try {
        const r =
          v.kind === "save"
            ? await put({ data: v.medication, headers })
            : v.kind === "delete"
              ? await drop({ data: { id: v.id }, headers })
              : v.kind === "dose"
                ? await record({ data: v.action, headers })
                : await preferences({ data: v.settings, headers });
        if (!r.ok) throw new Error("The change could not be saved. Please try again.");
        return { ...r, queuedOffline: false };
      } catch (err) {
        // Handle sudden Airplane Mode mid-save for dose check-ins.
        if (v.kind === "dose" && isNetworkFailure(err)) {
          const queued = await enqueueOfflineMutation({
            idempotencyKey,
            userId,
            kind: "dose",
            payload: v.action,
          });
          if (queued.ok) {
            window.dispatchEvent(new Event("arogyasync:offline-queue"));
            return { ok: true as const, queuedOffline: true };
          }
        }
        throw err;
      }
    },
    onMutate: async (v) => {
      const confirm = captureConfirmation();
      if (isDemo) return { before: undefined, confirm };
      await client.cancelQueries({ queryKey: key });
      const before = client.getQueryData<CareData>(key);
      client.setQueryData<CareData>(key, (old) => (old ? applyLocal(old, v) : old));
      return { before, confirm };
    },
    onSuccess: (r, v, ctx) => {
      if (r.queuedOffline) {
        toast("Saved offline — will sync automatically when back online.");
        return;
      }
      if (v.kind === "save" || v.kind === "settings" || (v.kind === "dose" && v.action.status === "taken")) {
        ctx?.confirm();
      }
    },
    onError: (err, _v, ctx) => {
      if (ctx?.before) client.setQueryData(key, ctx.before);
      toast.error(err instanceof Error && err.message.includes("storage") ? err.message : "The change could not be saved. Your previous schedule has been restored.");
    },
    onSettled: (_r, _e) => {
      if (!isDemo && (typeof navigator === "undefined" || navigator.onLine)) {
        void client.invalidateQueries({ queryKey: key });
      }
    },
  });

  const activeData = isDemo ? demoState : query.data;
  const notified = useRef(new Set<string>());
  const [due, setDue] = useState<string[]>([]);

  useEffect(() => {
    if (!activeData || !date) return;
    const data = activeData;
    const tick = () => {
      const now = new Date();
      const day = localDate(now);
      if (day !== date) {
        notified.current.clear();
        setDue([]);
        return;
      }
      let notificationShown = false;
      const time = now.toTimeString().slice(0, 5);
      const list: string[] = [];
      for (const m of data.medications.filter((m) => scheduledOn(m, day))) {
        for (const t of m.times) {
          const log = data.logs.find((l) => l.medicationId === m.id && l.date === day && l.time === t);
          if (log?.status === "taken" || log?.status === "skipped") continue;
          if (log?.snoozedUntil && new Date(log.snoozedUntil) > now) continue;
          if (t > time) continue;
          const id = `${day}:${m.id}:${t}:${log?.snoozedUntil ?? ""}`;
          list.push(`${m.name} · ${t}`);
          if (
            data.reminders.enabled &&
            !quietAt(time, data.reminders.quietStart, data.reminders.quietEnd) &&
            "Notification" in window &&
            Notification.permission === "granted" &&
            !notified.current.has(id) &&
            !notificationShown
          ) {
            notificationShown = true;
            notified.current.add(id);
            try {
              new Notification("ArogyaSync tablet reminder", {
                body: `${m.name} ${m.dosage} · ${t}`,
                tag: id,
              });
            } catch {
              // In-app due list remains available.
            }
          }
        }
      }
      setDue(list);
    };
    tick();
    const timer = setInterval(tick, 30000);
    return () => clearInterval(timer);
  }, [activeData, date]);

  return {
    date,
    data: activeData ?? undefined,
    loading: isDemo ? false : query.isLoading,
    failed: isDemo ? false : query.isError,
    retry: query.refetch,
    mutation,
    due,
  };
}

type CareState = ReturnType<typeof useCareState>;
const Context = createContext<CareState | null>(null);
export function CareProvider({ children }: { children: ReactNode }) {
  const state = useCareState();
  return <Context.Provider value={state}>{children}</Context.Provider>;
}
export function useCare() {
  const state = useContext(Context);
  if (!state) throw new Error("CareProvider is required.");
  return state;
}
