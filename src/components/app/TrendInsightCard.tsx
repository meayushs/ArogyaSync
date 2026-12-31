import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowRight, RotateCcw } from "lucide-react";
import { useEffect, useState } from "react";
import { Bone } from "@/components/craft/Handoff";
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

  const isSinglePoint = Boolean(payload?.singlePoint);
  // Debounce rapid filter/range toggles so only the settled selection hits Groq.
  const payloadKey = payload
    ? `${payload.metricKeys.join(",") || "overall"}|${payload.rangeLabel}|${payload.latestTimestamp}|${isSinglePoint ? "1" : "n"}`
    : "";
  const [debouncedPayload, setDebouncedPayload] = useState<TrendInsightPayload | null>(payload);

  useEffect(() => {
    if (!payload || payload.singlePoint) {
      setDebouncedPayload(payload);
      return;
    }
    const id = setTimeout(() => setDebouncedPayload(payload), 350);
    return () => clearTimeout(id);
  }, [payloadKey]); // eslint-disable-line react-hooks/exhaustive-deps

  const active = debouncedPayload && !debouncedPayload.singlePoint ? debouncedPayload : null;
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
  const waiting =
    payload !== null &&
    !isSinglePoint &&
    (debouncedPayload === null ||
      debouncedPayload.singlePoint ||
      payloadKey !==
        `${debouncedPayload.metricKeys.join(",") || "overall"}|${debouncedPayload.rangeLabel}|${debouncedPayload.latestTimestamp}|n` ||
      query.isFetching);

  return (
    <article
      aria-label="KayaSaiyam AI Insight"
      data-trend-insight-card
      className="surface min-w-0 p-5 transition-colors hover:border-primary/30 sm:p-6"
    >
      {/* Header row matching Stitch Vitals Trends AI Insight card */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          <span className="font-brand text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground">
            KayaSaiyam AI Insight
          </span>
          <span aria-hidden className="h-3.5 w-px bg-border max-sm:hidden" />
          {payload?.latestReading && (
            <span className="num max-w-full break-words rounded-full border border-border/70 bg-secondary/75 px-2.5 py-0.5 font-brand text-[11px] font-medium text-primary">
              {payload.latestReading}
            </span>
          )}
          <span className="max-w-full break-words rounded-full border border-border/70 bg-secondary/75 px-2.5 py-0.5 font-brand text-[11px] text-muted-foreground">
            {eyebrowLabel}
          </span>
          {!isSinglePoint && !waiting && result?.ok && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-zone-normal-tint px-2.5 py-0.5 font-brand text-[11px] font-medium text-zone-normal">
              <span aria-hidden className="size-1.5 rounded-full bg-zone-normal" />
              {DIRECTION_LABEL[result.insight.direction]}
            </span>
          )}
          {isSinglePoint && (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-secondary px-2.5 py-0.5 font-brand text-[11px] font-medium text-muted-foreground">
              1 reading logged
            </span>
          )}
        </div>
        <span className="num shrink-0 text-xs text-muted-foreground">{rangeLabel}</span>
      </div>

      {/* Honest single-point state: zero Groq call so AI never fabricates a multi-day trend */}
      {payload && isSinglePoint && (
        <div className="mt-4">
          <p className="heading text-lg leading-snug text-foreground">
            {payload.metricKeys.length === 0
              ? `1 checkup logged on ${payload.pointDateLabel ?? rangeLabel}`
              : `1 reading logged on ${payload.pointDateLabel ?? rangeLabel}`}
          </p>
          <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-muted-foreground">
            {payload.metricKeys.length === 0
              ? `Current Health Score is ${payload.latestReading}. Log another reading or checkup to track a weekly trend.`
              : `Latest ${eyebrowLabel.toLowerCase()} is ${payload.latestReading}. Log another reading to see direction and change over time.`}
          </p>
        </div>
      )}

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
      {payload && !isSinglePoint && waiting && (
        <div aria-busy className="mt-4 grid gap-3">
          <div className="flex flex-wrap items-center gap-3 pb-4 border-b border-border/70">
            <Bone className="h-5 w-2/5 max-w-sm" />
            <ArrowRight aria-hidden size={16} strokeWidth={1.5} className="text-muted-foreground/40" />
            <Bone className="h-5 w-2/5 max-w-md" />
          </div>
          <div className="mt-1 grid gap-5 md:grid-cols-2 md:gap-8">
            <div className="grid gap-2">
              <Bone className="h-3 w-36" />
              <Bone className="h-4 w-full" />
              <Bone className="h-4 w-11/12" />
            </div>
            <div className="grid gap-2 md:border-l md:border-border/70 md:pl-8">
              <Bone className="h-3 w-40" />
              <Bone className="h-4 w-full" />
              <Bone className="h-4 w-4/5" />
            </div>
          </div>
        </div>
      )}

      {/* Provider error fallback inside the same calm card */}
      {payload && !isSinglePoint && !waiting && result && !result.ok && (
        <div
        role="alert"
        className="mt-4 grid gap-3"
      >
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

      {/* Inline baseline → emerald takeaway headline matching Stitch */}
      {payload && !isSinglePoint && !waiting && result?.ok && (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-border/70 pb-4">
            <p className="text-[15px] text-foreground">{result.insight.baseline}</p>
            <ArrowRight size={16} strokeWidth={1.75} className="shrink-0 text-muted-foreground" aria-hidden />
            <h3 className="heading text-[17px] leading-snug text-zone-normal">
              {result.insight.takeaway}
            </h3>
          </div>
          <div className="mt-4 grid gap-5 md:grid-cols-2 md:gap-8">
            <div className="min-w-0 space-y-1">
              <p className="font-brand text-xs font-medium text-primary">What your trend shows</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {result.insight.trendSummary}
              </p>
            </div>
            <div className="min-w-0 space-y-1 md:border-l md:border-border/70 md:pl-8">
              <p className="font-brand text-xs font-medium text-primary">How to improve or balance</p>
              <p className="text-sm leading-relaxed text-muted-foreground">
                {result.insight.actionPlan}
              </p>
            </div>
          </div>
        </>
      )}
    </article>
  );
}
