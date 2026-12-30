import { useQuery } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { ArrowDown, RotateCcw } from "lucide-react";
import { Bone } from "@/components/craft/Handoff";
import { thrownFailure } from "@/lib/health/kaya";
import { snapshotSummary } from "@/lib/health/snapshot";
import { useHealth } from "@/lib/health/store";
import { suggestMeals } from "@/lib/kaya.functions";
import { FailureLines } from "./FailureLines";
import { btnQuiet, ic } from "./styles";
import { SectionHeader } from "./SectionHeader";

/** Home-kitchen swaps written by KayaSaiyam AI from the latest values across every panel. */
export function MealSwaps() {
  const { snapshot, profile, account } = useHealth();
  const suggest = useServerFn(suggestMeals);
  // The record itself is the cache key: new values bring new suggestions, a revisit does not.
  const record = snapshotSummary(snapshot, profile.sex);
  const query = useQuery({
    queryKey: ["meal-swaps", record, account.diet ?? "unset", account.allergies.join(",")],
    queryFn: () => suggest().catch(thrownFailure),
    enabled: record.length > 0,
    staleTime: Infinity,
    retry: false,
  });
  const result = query.data;

  return (
    <section aria-labelledby="diet-title">
      <SectionHeader
        id="diet-title"
        title="Swaps from your own kitchen"
        subtitle="Indian home food, chosen by KayaSaiyam AI from your latest values, one thali item at a time"
      />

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
          <FailureLines reason={result.reason} detail={result.detail} />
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
              <article className="surface flex h-full flex-col rounded-2xl p-5 transition-colors hover:border-primary/35">
                <div className="flex items-center justify-between gap-3">
                  <span className="font-brand text-[11px] font-medium uppercase tracking-[0.06em] text-muted-foreground shrink-0">{swap.meal}</span>
                  <span className="num truncate rounded-full border border-border/70 bg-secondary/75 px-2.5 py-0.5 font-brand text-[11px] font-medium text-primary">{swap.reason}</span>
                </div>
                <p className="mt-4 text-sm text-muted-foreground line-through decoration-border decoration-1">{swap.from}</p>
                <ArrowDown aria-hidden size={14} strokeWidth={1.75} className="my-2 text-primary/70" />
                <h3 className="heading break-words text-[20px] leading-snug text-zone-normal">{swap.to}</h3>
                <p className="mt-3 border-t border-border/70 pt-3 text-sm leading-relaxed text-muted-foreground">{swap.how}</p>
              </article>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
