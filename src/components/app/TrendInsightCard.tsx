import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Bone } from "@/components/craft/Handoff";
import { VelocityTilt } from "@/components/craft/VelocityTilt";
import { thrownFailure } from "@/lib/health/kaya";
import { useHealth } from "@/lib/health/store";
import type { TrendInsightPayload } from "@/lib/health/trends";
import { getTrendInsight } from "@/lib/kaya.functions";
import { FailureLines } from "./FailureLines";
import { btnQuiet, ic } from "./styles";

const DIRECTION_LABEL = {
  rising: "Rising",
  falling: "Falling",
  stable: "Stable",
  mixed: "Mixed",
} as const;

/**
 * Single full-width ("long card") KayaSaiyam AI Insight panel directly beneath the main Vitals Trends chart.
 * Automatically reflects the active metric filter(s) and Date Range with debounced, cached server requests.
 */
export function TrendInsightCard({
  payload,
  eyebrowLabel,
  rangeLabel,
}: {
  payload: TrendInsightPayload | null;
  eyebrowLabel: string;
  rangeLabel: string;
}) {
  const { userId, account } = useHealth();
  const fetchInsight = useServerFn(getTrendInsight);

  // Debounce rapid filter/range toggles so only the settled selection hits Groq.
  const payloadKey = payload
    ? `${payload.metricKeys.join(",") || "overall"}|${payload.rangeLabel}|${payload.latestTimestamp}`
    : "";
  const [debouncedPayload, setDebouncedPayload] = useState<TrendInsightPayload | null>(payload);

  useEffect(() => {
    if (!payload) {
      setDebouncedPayload(null);
      return;
    }
    const id = setTimeout(() => setDebouncedPayload(payload), 350);
    return () => clearTimeout(id);
  }, [payloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = debouncedPayload;
  const query = useQuery({
    queryKey: [
      "trend-insight",
      userId,
      active?.metricKeys.join(",") || "overall",
      active?.rangeLabel ?? "",
      active?.latestTimestamp ?? 0,
      account.diet ?? "unset",
      account.allergies.join(","),
    ],
    queryFn: () =>
      fetchInsight({
        data: {
          metricKeys: active!.metricKeys,
          rangeLabel: active!.rangeLabel,
          seriesSummary: active!.seriesSummary,
          latestReading: active!.latestReading,
          latestTimestamp: active!.latestTimestamp,
        },
      }).catch(thrownFailure),
    enabled: active !== null,
    staleTime: 5 * 60_000,
    retry: false,
  });

  const result = query.data;
  const waiting = payload !== null && (debouncedPayload === null || payloadKey !== `${debouncedPayload.metricKeys.join(",") || "overall"}|${debouncedPayload.rangeLabel}|${debouncedPayload.latestTimestamp}` || query.isFetching);

  return (
    <VelocityTilt matchEdgeDepth>
      <article
        aria-label="KayaSaiyam AI Insight"
        data-trend-insight-card
        className="surface min-w-0 p-5 sm:p-6"
      >
      {/* Header row mirroring the KayaSaiyam AI meal-swap card design */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <span className="eyebrow min-w-0 truncate">
          KayaSaiyam AI Insight · {eyebrowLabel}
        </span>
        <div className="flex shrink-0 flex-wrap items-center gap-1.5">
          {payload?.latestReading && (
            <span className="num rounded-full bg-secondary px-2.5 py-0.5 text-[11px] font-medium text-muted-foreground">
              {payload.latestReading}
            </span>
          )}
          <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] text-muted-foreground">
            {rangeLabel}
          </span>
          {!waiting && result?.ok && (
            <span className="rounded-full bg-secondary px-2.5 py-0.5 text-[11px] text-muted-foreground">
              {DIRECTION_LABEL[result.insight.direction]}
            </span>
          )}
        </div>
      </div>

      {/* Calm empty state: no API call, no error banner */}
      {!payload && (
        <div className="mt-4">
          <p className="heading text-lg leading-snug text-foreground">
            No readings in this window yet
          </p>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            Widen the date range or log a reading for {eyebrowLabel.toLowerCase()} to receive a
            personalized, diet-aware insight from KayaSaiyam AI.
          </p>
        </div>
      )}

      {/* Dimension-matched calm skeleton to keep CLS = 0 */}
      {payload && waiting && (
        <div aria-busy className="mt-4 grid gap-3">
          <Bone className="h-4 w-2/3 max-w-lg" />
          <ArrowDown size={14} strokeWidth={1.5} className="my-0.5 text-muted-foreground/40" />
          <Bone className="h-7 w-3/5 max-w-md" />
          <div className="mt-2 grid gap-5 border-t pt-4 md:grid-cols-2 md:gap-8">
            <div className="grid gap-2">
              <Bone className="h-3 w-36" />
              <Bone className="h-4 w-full" />
              <Bone className="h-4 w-11/12" />
            </div>
            <div className="grid gap-2">
              <Bone className="h-3 w-40" />
              <Bone className="h-4 w-full" />
              <Bone className="h-4 w-4/5" />
            </div>
          </div>
        </div>
      )}

      {/* Provider error fallback inside the same calm card */}
      {payload && !waiting && result && !result.ok && (
        <div className="mt-4 grid gap-3">
          <FailureLines reason={result.reason} detail={result.detail} />
          <button
            type="button"
            className={`${btnQuiet} h-9 justify-self-start`}
            onClick={() => void query.refetch()}
          >
            <RotateCcw {...ic} />
            Try again
          </button>
        </div>
      )}

      {/* Loaded long-card insight matching MealSwaps tokens & typography */}
      {payload && !waiting && result?.ok && (
        <>
          <p className="mt-4 text-sm text-muted-foreground">{result.insight.baseline}</p>
          <ArrowDown size={14} strokeWidth={1.5} className="my-2 text-muted-foreground" />
          <h3 className="heading text-[22px] leading-snug text-zone-normal">
            {result.insight.takeaway}
          </h3>
          <div className="mt-4 grid gap-5 border-t pt-4 md:grid-cols-2 md:gap-8">
            <div className="min-w-0">
              <p className="eyebrow mb-1.5 text-[10.5px]">What your trend shows</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {result.insight.trendSummary}
              </p>
            </div>
            <div className="min-w-0 md:border-l md:border-border md:pl-8">
              <p className="eyebrow mb-1.5 text-[10.5px]">How to improve or balance</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {result.insight.actionPlan}
              </p>
            </div>
          </div>
        </>
      )}
      </article>
    </VelocityTilt>
  );
}
