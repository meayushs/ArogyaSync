import { Link } from "@tanstack/react-router";
import { Activity, Footprints, HeartPulse, LoaderCircle, Moon, RefreshCw, Watch } from "lucide-react";
import type { ReactNode } from "react";
import { useWatch } from "@/hooks/use-watch";
import { fmtStamp } from "@/lib/health/format";
import { sleepText } from "@/lib/health/watch";
import { cn } from "@/lib/utils";
import { SectionHeader } from "./SectionHeader";
import { btnPrimary, btnQuiet, ic } from "./styles";

function StatusPill({ connected, loading }: { connected: boolean; loading: boolean }) {
  return (
    <span
      className={cn(
        "inline-flex h-7 items-center gap-1.5 whitespace-nowrap rounded-full px-3 text-xs font-medium",
        connected ? "bg-zone-normal-tint text-zone-normal" : "bg-secondary text-muted-foreground",
      )}
    >
      <span className="size-1.5 rounded-full bg-current" />
      {loading ? "Checking" : connected ? "Connected" : "Not Connected"}
    </span>
  );
}

function Tile({ icon, label, value, unit }: { icon: ReactNode; label: string; value: string | undefined; unit: string }) {
  return (
    <div className="min-w-0 rounded-2xl border-0 bg-card p-3.5 shadow-mobile dark:bg-surface-mobile md:border md:p-4 md:shadow-none">
      <dt className="flex items-center gap-2 text-xs text-muted-foreground">
        <span aria-hidden className="shrink-0 text-royal">{icon}</span>
        <span className="truncate">{label}</span>
      </dt>
      <dd className="mt-2 flex flex-wrap items-baseline gap-x-1.5">
        <span className={cn("num text-2xl font-semibold leading-none max-sm:text-xl max-sm:leading-tight", !value && "text-muted-foreground")}>{value ?? "–"}</span>
        {value && unit && <span className="num text-[11px] text-muted-foreground">{unit}</span>}
      </dd>
    </div>
  );
}

const spin = <LoaderCircle aria-hidden {...ic} className="animate-spin motion-reduce:animate-none" />;

/** Smartwatch card on Scan & Log: connection status, the latest watch day and the connect, sync and sample actions. */
export function WatchCard() {
  const w = useWatch();
  const day = w.latest;
  return (
    <section id="smartwatch" aria-labelledby="watch-title" className="min-w-0 scroll-mt-24 border-0 bg-transparent p-0 shadow-none md:rounded-2xl md:border md:bg-card md:p-7 md:shadow-card">
      <SectionHeader
        id="watch-title"
        title="Connect Smartwatch (Google Health)"
        subtitle="Heart rate, SpO2, steps and sleep from the last 7 days"
        actions={<StatusPill connected={w.connected} loading={w.loading} />}
      />

      <dl className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <Tile icon={<HeartPulse {...ic} />} label="Heart rate" value={day?.heartRate?.toString()} unit="bpm" />
        <Tile icon={<Activity {...ic} />} label="SpO2" value={day?.spo2?.toString()} unit="%" />
        <Tile icon={<Footprints {...ic} />} label="Daily steps" value={day?.steps?.toLocaleString("en-IN")} unit="steps" />
        <Tile icon={<Moon {...ic} />} label="Sleep" value={day?.sleepMinutes !== undefined ? sleepText(day.sleepMinutes) : undefined} unit="" />
      </dl>

      <div className="mt-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <p className="min-w-0 text-sm leading-relaxed text-muted-foreground">
          {w.connected ? (
            <>
              Last synced <span className="num text-foreground">{w.lastSyncedAt ? fmtStamp(w.lastSyncedAt) : "not yet"}</span>
            </>
          ) : w.needsReconnect ? (
            "Google Health access has run out. Connect again to keep syncing."
          ) : w.sampleShown ? (
            "Showing sample watch data, not a real watch."
          ) : w.failed ? (
            "The connection status could not be loaded."
          ) : !w.loading && !w.configured ? (
            "Google Health is not set up on the server yet. Sample watch data still works."
          ) : (
            "Connect once and your watch values join your record."
          )}
          {day && (
            <>
              {" · "}Latest watch day <span className="num text-foreground">{fmtStamp(day.at)}</span>
            </>
          )}
        </p>

        <div className="flex shrink-0 flex-wrap items-center gap-2">
          {w.connected ? (
            <>
              <button type="button" className={btnPrimary} onClick={w.sync} disabled={w.syncing} aria-busy={w.syncing}>
                {w.syncing ? spin : <RefreshCw {...ic} />}
                {w.syncing ? "Syncing" : "Sync now"}
              </button>
              <button type="button" className={btnQuiet} onClick={w.disconnect} disabled={w.disconnecting || w.syncing}>
                Disconnect
              </button>
            </>
          ) : !w.loading && !w.configured ? (
            <>
              <button type="button" className={btnPrimary} onClick={w.loadSample} disabled={w.loadingSample} aria-busy={w.loadingSample}>
                {w.loadingSample ? spin : <Watch {...ic} />}
                Load Sample Watch Data
              </button>
              <span className="inline-flex h-10 items-center rounded-full bg-secondary px-3.5 text-xs font-medium text-muted-foreground">
                Google Health pending setup
              </span>
            </>
          ) : (
            <>
              <button
                type="button"
                className={btnPrimary}
                onClick={() => void w.connect()}
                disabled={w.loading || w.connecting || !w.configured}
                aria-busy={w.connecting}
              >
                {w.connecting ? spin : <Watch {...ic} />}
                Connect Google Health
              </button>
              <button type="button" className={btnQuiet} onClick={w.loadSample} disabled={w.loadingSample} aria-busy={w.loadingSample}>
                {w.loadingSample && spin}
                Load Sample Watch Data
              </button>
            </>
          )}
        </div>
      </div>
    </section>
  );
}

/** Compact smartwatch status pill inline beside the Overview eyebrow. */
export function WatchPill() {
  const w = useWatch();
  return (
    <div className="inline-flex h-7 max-w-full items-center gap-1.5 rounded-full border border-border/80 bg-secondary/75 px-2.5 text-[11px] font-medium">
      <span aria-hidden className={cn("size-1.5 shrink-0 rounded-full", w.connected ? "bg-zone-normal" : "bg-muted-foreground/60")} />
      <span className="min-w-0 truncate text-muted-foreground">
        {w.loading ? (
          "Checking"
        ) : w.connected ? (
          w.lastSyncedAt ? (
            <>
              Synced <span className="num">{fmtStamp(w.lastSyncedAt)}</span>
            </>
          ) : (
            "Connected"
          )
        ) : w.sampleShown ? (
          "Sample data"
        ) : !w.configured ? (
          "Demo watch available"
        ) : (
          "Not Connected"
        )}
      </span>
      <span aria-hidden className="text-muted-foreground/50">·</span>
      {w.connected ? (
        <button
          type="button"
          onClick={w.sync}
          disabled={w.syncing}
          aria-busy={w.syncing}
          className="tap relative inline-flex shrink-0 items-center gap-1 rounded-full font-medium text-primary outline-hidden transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-45"
        >
          {w.syncing && <LoaderCircle aria-hidden size={11} strokeWidth={2} className="animate-spin motion-reduce:animate-none" />}
          {w.syncing ? "Syncing" : "Sync"}
        </button>
      ) : (
        <Link
          to="/log"
          hash="smartwatch"
          className="tap relative inline-flex shrink-0 items-center rounded-full font-medium text-primary outline-hidden transition-colors hover:underline focus-visible:ring-2 focus-visible:ring-ring"
        >
          {!w.loading && !w.sampleShown && !w.configured ? "Try sample" : "Connect"}
        </Link>
      )}
    </div>
  );
}
