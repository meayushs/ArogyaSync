import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { CloudOff, RefreshCw } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { saveCalorieLog } from "@/lib/calories.functions";
import { recordDose } from "@/lib/care.functions";
import type { CalorieLogInput } from "@/lib/health/calories";
import type { DoseAction } from "@/lib/health/medications";
import { useHealth } from "@/lib/health/store";
import { drainOfflineQueue, listOfflineMutations } from "@/lib/offline-queue";

/**
 * Subtle offline / queued-sync indicator shown in the app shell when offline or syncing
 * IndexedDB mutations back to Supabase.
 */
export function OfflineStatusBadge() {
  const { userId, isDemo } = useHealth();
  const queryClient = useQueryClient();
  const sendDose = useServerFn(recordDose);
  const sendMeal = useServerFn(saveCalorieLog);
  const [online, setOnline] = useState(() =>
    typeof navigator === "undefined" ? true : navigator.onLine,
  );
  const [pending, setPending] = useState(0);
  const [syncing, setSyncing] = useState(false);

  const refreshCount = useCallback(async () => {
    if (isDemo || !userId) return;
    const list = await listOfflineMutations(userId);
    setPending(list.length);
  }, [userId, isDemo]);

  const flush = useCallback(async () => {
    if (isDemo || !userId || (typeof navigator !== "undefined" && !navigator.onLine)) return;
    const queued = await listOfflineMutations(userId);
    if (queued.length === 0) {
      setPending(0);
      return;
    }
    setSyncing(true);
    try {
      const result = await drainOfflineQueue(userId, async (item) => {
        const headers = { "Idempotency-Key": item.idempotencyKey };
        if (item.kind === "dose") {
          const r = await sendDose({ data: item.payload as DoseAction, headers });
          return r.ok || r.reason === "not_found";
        }
        const r = await sendMeal({ data: item.payload as CalorieLogInput, headers });
        return r.ok || r.reason === "already_saved";
      });
      setPending(result.remaining);
      if (result.synced > 0) {
        toast.success(`Synced ${result.synced} offline ${result.synced === 1 ? "update" : "updates"}`);
        void queryClient.invalidateQueries({ queryKey: ["daily-care", userId] });
        void queryClient.invalidateQueries({ queryKey: ["calorie-logs", userId] });
      }
    } finally {
      setSyncing(false);
    }
  }, [isDemo, userId, sendDose, sendMeal, queryClient]);

  useEffect(() => {
    void refreshCount();
    const onOnline = () => {
      setOnline(true);
      void flush();
    };
    const onOffline = () => {
      setOnline(false);
      void refreshCount();
    };
    const onQueueChange = () => void refreshCount();
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    window.addEventListener("arogyasync:offline-queue", onQueueChange);
    if (typeof navigator !== "undefined" && navigator.onLine) void flush();
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.removeEventListener("arogyasync:offline-queue", onQueueChange);
    };
  }, [flush, refreshCount]);

  if (online && pending === 0 && !syncing) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="inline-flex items-center gap-1.5 rounded-full border border-zone-borderline/35 bg-zone-borderline-tint px-2.5 py-1 text-[11.5px] font-medium text-zone-borderline"
    >
      {syncing ? (
        <RefreshCw size={12} strokeWidth={2} className="animate-spin motion-reduce:animate-none" />
      ) : (
        <CloudOff size={12} strokeWidth={2} />
      )}
      <span className="num">
        {syncing
          ? "Syncing offline changes..."
          : !online
            ? pending > 0
              ? `Offline · ${pending} queued`
              : "Offline mode"
            : `${pending} pending sync`}
      </span>
    </div>
  );
}
