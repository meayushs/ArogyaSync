import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { useCallback, useMemo, useState } from "react";
import { toast } from "sonner";
import { captureConfirmation } from "@/lib/confirmation";
import { isVitals } from "@/lib/health/snapshot";
import { useHealth } from "@/lib/health/store";
import { SAMPLE_WATCH_NOTE, localDay, type WatchFailure } from "@/lib/health/watch";
import { disconnectGoogleHealth, getWatchStatus, loadSampleWatchData, startWatchConnect, syncGoogleHealthVitals } from "@/lib/watch.functions";

const PROBLEM: Record<WatchFailure, string> = {
  not_configured: "Google Health is not set up on the server yet.",
  unavailable: "The records could not be reached. Check your connection and try again.",
  not_connected: "Google Health is not connected.",
  reconnect: "Google Health access needs to be renewed. Connect again.",
  google: "Google Health did not return any data.",
};

/** What went wrong, in words, with Google's own message when there is one. */
export function watchProblem(reason: WatchFailure, detail?: string) {
  return detail ? `${PROBLEM[reason]} Google said: ${detail}` : PROBLEM[reason];
}

/** The smartwatch connection of the signed-in account: its status, the latest watch day and the actions on it. */
export function useWatch() {
  const { userId, entries } = useHealth();
  const queryClient = useQueryClient();
  const fetchStatus = useServerFn(getWatchStatus);
  const start = useServerFn(startWatchConnect);
  const runSync = useServerFn(syncGoogleHealthVitals);
  const runSample = useServerFn(loadSampleWatchData);
  const runDisconnect = useServerFn(disconnectGoogleHealth);
  const [connecting, setConnecting] = useState(false);

  const statusKey = useMemo(() => ["watch-status", userId] as const, [userId]);
  const status = useQuery({
    queryKey: statusKey,
    queryFn: async () => {
      const res = await fetchStatus();
      if (!res.ok) throw new Error(res.reason);
      return res;
    },
    staleTime: 15_000,
    retry: 1,
  });

  const refresh = useCallback(
    () => Promise.all([queryClient.invalidateQueries({ queryKey: statusKey }), queryClient.invalidateQueries({ queryKey: ["health-entries", userId] })]),
    [queryClient, statusKey, userId],
  );

  const sync = useMutation({
    onMutate: () => ({ confirm: captureConfirmation() }),
    mutationFn: () => {
      // The device's own date and clock offset, so each day's total is for the wearer's day, not a UTC day.
      const now = new Date();
      return runSync({ data: { today: localDay(now), offsetMinutes: -now.getTimezoneOffset() } });
    },
    onSuccess: async (res, _v, ctx) => {
      await refresh();
      if (!res.ok) return void toast.error(watchProblem(res.reason, res.detail));
      if (res.days) ctx?.confirm();
      const missed = Object.values(res.parts).filter((p) => p === "failed").length;
      toast.success(
        res.days
          ? `${res.days} ${res.days === 1 ? "day" : "days"} of watch data synced${missed ? `, ${missed} of 4 data types could not be read` : ""}.`
          : "Google Health has no watch data for the last 7 days.",
      );
    },
    onError: () => void toast.error("The sync could not be completed. Try again."),
  });

  const sample = useMutation({
    mutationFn: () => runSample(),
    onSuccess: async (res) => {
      await refresh();
      if (res.ok) toast.success("7 days of sample watch data added.");
      else toast.error(watchProblem(res.reason));
    },
    onError: () => void toast.error("The sample watch data could not be added. Try again."),
  });

  const disconnect = useMutation({
    mutationFn: () => runDisconnect(),
    onSuccess: async (res) => {
      await refresh();
      if (res.ok) toast.success("Google Health disconnected. Records already synced are kept.");
      else toast.error(watchProblem(res.reason));
    },
    onError: () => void toast.error("Google Health could not be disconnected. Try again."),
  });

  /** Opens Google's consent screen: in this tab, or in a new one when the app is shown inside another page. */
  const connect = useCallback(async () => {
    if (connecting) return;
    setConnecting(true);
    const framed = window.self !== window.top;
    // The tab is opened during the click, before the server answers, so the browser does not block it.
    const tab = framed ? window.open("", "_blank") : null;
    try {
      const res = await start();
      if (!res.ok) {
        tab?.close();
        toast.error(watchProblem(res.reason));
        return;
      }
      const url = new URL(res.url, window.location.origin).toString();
      if (tab) tab.location.href = url;
      else if (framed) window.open(url, "_blank");
      else window.location.assign(url);
    } catch {
      tab?.close();
      toast.error("Google Health could not be opened. Try again.");
    } finally {
      setConnecting(false);
    }
  }, [connecting, start]);

  const latest = useMemo(() => entries.filter(isVitals).find((v) => v.via === "watch"), [entries]);

  return {
    loading: status.isPending,
    failed: status.isError,
    configured: status.data?.configured ?? false,
    connected: status.data?.connected ?? false,
    needsReconnect: status.data?.needsReconnect ?? false,
    lastSyncedAt: status.data?.lastSyncedAt ?? null,
    /** The newest day of watch values on record. */
    latest,
    sampleShown: latest?.note === SAMPLE_WATCH_NOTE,
    connect,
    connecting,
    sync: () => sync.mutate(),
    syncing: sync.isPending,
    loadSample: () => sample.mutate(),
    loadingSample: sample.isPending,
    disconnect: () => disconnect.mutate(),
    disconnecting: disconnect.isPending,
  };
}
