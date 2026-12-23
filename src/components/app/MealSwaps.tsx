import { ArrowDown } from "lucide-react";
import { useMemo } from "react";
import { VelocityTilt } from "@/components/craft/VelocityTilt";
import { tailorSwaps } from "@/lib/health/diet";
import { useHealth } from "@/lib/health/store";

/** Home-kitchen swaps ordered by what the latest readings need most. */
export function MealSwaps({ limit = 6 }: { limit?: number }) {
  const { snapshot } = useHealth();
  const swaps = useMemo(() => tailorSwaps(snapshot, limit), [snapshot, limit]);

  return (
    <section aria-labelledby="diet-title">
      <div className="eyebrow">Indian home diet engine</div>
      <h2 id="diet-title" className="mt-1.5 font-serif text-3xl leading-tight">
        Swaps from your own kitchen
      </h2>
      <p className="mt-2 max-w-2xl text-[15px] leading-relaxed text-muted-foreground">
        Chosen from your latest readings. Each one changes a single item on the thali, so the rest of the family meal stays the same.
      </p>
      <ul className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {swaps.map((swap) => (
          <li key={swap.id}>
            <VelocityTilt className="h-full">
              <article className="surface flex h-full flex-col p-5">
                <div className="flex items-center justify-between gap-3">
                  <span className="eyebrow">{swap.meal}</span>
                  <span className="num truncate rounded-full bg-secondary px-2 py-0.5 text-[10.5px] text-muted-foreground">{swap.reason}</span>
                </div>
                <p className="mt-4 text-sm text-muted-foreground line-through decoration-border decoration-1">{swap.from}</p>
                <ArrowDown size={14} strokeWidth={1.5} className="my-2 text-muted-foreground" />
                <h3 className="font-serif text-[22px] leading-snug text-primary">{swap.to}</h3>
                <p className="mt-3 border-t pt-3 text-sm leading-relaxed text-muted-foreground">{swap.how}</p>
              </article>
            </VelocityTilt>
          </li>
        ))}
      </ul>
    </section>
  );
}
