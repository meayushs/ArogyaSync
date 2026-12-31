import { Calculator } from "lucide-react";
import { RefinedModal } from "@/components/craft/RefinedModal";
import type { ScoreBreakdown } from "@/lib/health/snapshot";
import { ZoneBadge } from "./ZoneBadge";

/** Transparent Health Score Calculation modal showing exact formula, weights, counts, and status caps. */
export function ScoreBreakdownModal({
  open,
  onOpenChange,
  breakdown,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  breakdown: ScoreBreakdown;
}) {
  return (
    <RefinedModal
      open={open}
      onOpenChange={onOpenChange}
      icon={<Calculator size={18} strokeWidth={1.7} />}
      title="How your Health Score is calculated"
      description="The exact same canonical formula is used on Overview and Vitals Trends."
      action="Close"
      onAction={() => onOpenChange(false)}
    >
      <div className="grid gap-4 bg-card p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-secondary/70 px-4 py-3">
          <div>
            <p className="text-[11px] font-medium uppercase tracking-[0.05em] text-muted-foreground">
              Canonical score
            </p>
            <p className="num text-2xl font-bold leading-tight text-foreground">
              {breakdown.score !== null ? `${breakdown.score}%` : "Not available yet"}
            </p>
          </div>
          {breakdown.zone ? (
            <ZoneBadge zone={breakdown.zone} />
          ) : (
            <span className="rounded-full bg-card px-2.5 py-1 text-xs font-medium text-muted-foreground">
              {breakdown.label}
            </span>
          )}
        </div>

        <p className="text-xs leading-relaxed text-muted-foreground">
          <strong className="font-semibold text-foreground">Formula: </strong>
          {breakdown.formula}. A blood report is required before a composite score is shown.
        </p>

        {breakdown.total > 0 && (
          <dl className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-zone-normal-tint px-2 py-2.5">
              <dt className="text-[11px] font-medium text-zone-normal">In range</dt>
              <dd className="num mt-0.5 text-lg font-bold text-zone-normal">{breakdown.inRange}</dd>
            </div>
            <div className="rounded-xl bg-zone-borderline-tint px-2 py-2.5">
              <dt className="text-[11px] font-medium text-zone-borderline">Borderline</dt>
              <dd className="num mt-0.5 text-lg font-bold text-zone-borderline">{breakdown.borderline}</dd>
            </div>
            <div className="rounded-xl bg-zone-danger-tint px-2 py-2.5">
              <dt className="text-[11px] font-medium text-zone-danger">High</dt>
              <dd className="num mt-0.5 text-lg font-bold text-zone-danger">{breakdown.danger}</dd>
            </div>
          </dl>
        )}

        {breakdown.capReason && (
          <p className="rounded-xl border border-zone-borderline/35 bg-zone-borderline-tint px-3.5 py-2.5 text-xs leading-relaxed text-foreground">
            <strong className="font-semibold">Status rule applied: </strong>
            {breakdown.capReason}
          </p>
        )}

        <div className="grid gap-1 border-t border-border/70 pt-3">
          <p className="mb-1 font-brand text-xs font-semibold text-muted-foreground">
            Panel breakdown ({breakdown.inRange}/{breakdown.total} in range)
          </p>
          <ul className="divide-y divide-border/70 text-xs">
            {breakdown.panels
              .filter((p) => p.measured > 0)
              .map((p) => (
                <li key={p.group} className="flex items-center justify-between gap-3 py-2">
                  <span className="min-w-0 truncate text-foreground">{p.label}</span>
                  <span className="flex shrink-0 items-center gap-2.5">
                    <span className="num text-muted-foreground">
                      {p.inRange}/{p.measured}
                    </span>
                    <span className="num w-11 text-right font-semibold text-foreground">
                      {p.avgPoints !== null ? `${p.avgPoints}%` : "–"}
                    </span>
                  </span>
                </li>
              ))}
          </ul>
        </div>
      </div>
    </RefinedModal>
  );
}
