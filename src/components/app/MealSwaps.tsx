import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, RotateCcw } from "lucide-react";
import { Bone } from "@/components/craft/Handoff";
import { VelocityTilt } from "@/components/craft/VelocityTilt";
import { FAILURE_TEXT, failureFrom } from "@/lib/health/kaya";
import { snapshotSummary } from "@/lib/health/snapshot";
import { useHealth } from "@/lib/health/store";
import { suggestMeals } from "@/lib/kaya.functions";
import { btnQuiet, ic } from "./styles";

/** Home-kitchen swaps written by KayaSaiyam AI from the latest values across every panel. */
export function MealSwaps() {
  const { snapshot, profile } = useHealth();
  const suggest = useServerFn(suggestMeals);
  // The record itself is the cache key: new values bring new suggestions, a revisit does not.
  const record = snapshotSummary(snapshot, profile.sex);
  const query = useQuery({
    queryKey: ["meal-swaps", record],
    queryFn: () => suggest().catch((error: unknown) => ({ ok: false, reason: failureFrom(error) }) as const),
    enabled: record.length > 0,
    staleTime: Infinity,
    retry: false,
  });
  const result = query.data;

  return (
    <section aria-labelledby="diet-title">
      <div className="eyebrow">Indian home diet engine</div>
      <h2 id="diet-title" className="mt-1.5 font-serif text-3xl leading-tight">
        Swaps from your own kitchen
      </h2>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
        Chosen by KayaSaiyam AI from your latest values. Each one changes a single item on the thali, so the rest of the family meal stays the same.
      </p>

      {record.length === 0 && <p className="surface mt-6 p-5 text-sm text-muted-foreground">Record a reading or save a lab report first. Meal swaps are chosen from your own values.</p>}

      {record.length > 0 && query.isFetching && (
        <ul aria-busy className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <li key={i} className="surface grid gap-3 p-5">
              <Bone className="h-3 w-24" />
              <Bone className="w-3/4" />
              <Bone className="h-6 w-full" />
              <Bone className="w-full" />
              <Bone className="w-2/3" />
            </li>
          ))}
        </ul>
      )}

      {!query.isFetching && result && !result.ok && (
        <div role="alert" className="mt-6 grid gap-3 rounded-xl border border-zone-danger/30 bg-zone-danger-tint p-5 text-sm">
          <p className="text-zone-danger">{FAILURE_TEXT[result.reason]}</p>
          <button type="button" className={`${btnQuiet} h-9 justify-self-start`} onClick={() => void query.refetch()}>
            <RotateCcw {...ic} />
            Try again
          </button>
        </div>
      )}

      {!query.isFetching && result?.ok && (
        <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {result.swaps.map((swap, i) => (
            <li key={`${swap.to}-${i}`}>
              <VelocityTilt className="h-full">
                <article className="surface flex h-full flex-col p-5">
                  <div className="flex items-center justify-between gap-3">
                    <span className="eyebrow shrink-0">{swap.meal}</span>
                    <span className="num truncate rounded-full bg-secondary px-2 py-0.5 text-[10.5px] text-muted-foreground">{swap.reason}</span>
                  </div>
                  <p className="mt-4 text-sm text-muted-foreground line-through decoration-border decoration-1">{swap.from}</p>
                  <ArrowDown size={14} strokeWidth={1.5} className="my-2 text-muted-foreground" />
                  <h3 className="font-serif text-[22px] leading-snug text-zone-normal">{swap.to}</h3>
                  <p className="mt-3 border-t pt-3 text-sm leading-relaxed text-muted-foreground">{swap.how}</p>
                </article>
              </VelocityTilt>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
