import { motion, useReducedMotion } from "framer-motion";
import type { Zone } from "@/lib/health/types";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

export type BarTone = "primary" | Zone;

export const BAR_FILL: Record<BarTone, string> = {
  primary: "bg-primary",
  normal: "bg-zone-normal",
  borderline: "bg-zone-borderline",
  danger: "bg-zone-danger",
};

/** The filled end of a ticked track: rounded, GPU-translated with an undistorted white leading dot. */
export function TickedFill({ pct, tone = "primary" }: { pct: number; tone?: BarTone }) {
  const reduced = useReducedMotion();
  const safe = Math.max(0, Math.min(100, pct));
  return (
    <motion.span
      aria-hidden
      className={cn("ticks-fill absolute inset-0 rounded-full", BAR_FILL[tone])}
      initial={false}
      animate={{ x: `${safe - 100}%`, opacity: safe > 0 ? 1 : 0 }}
      transition={reduced ? { duration: 0 } : spring}
    >
      <span className="absolute right-1 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-primary-foreground" />
    </motion.span>
  );
}

/** Pill progress track with tick marks; blue while loading, zone colours for health balance. */
export function TickedBar({
  value,
  tone = "primary",
  label,
  className,
}: {
  /** 0–100 */
  value: number;
  tone?: BarTone;
  label: string;
  className?: string;
}) {
  const pct = Math.max(0, Math.min(100, Math.round(value)));
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={pct}
      className={cn(
        "ticks relative h-3.5 w-full overflow-hidden rounded-full border bg-secondary",
        className,
      )}
    >
      <TickedFill pct={pct} tone={tone} />
    </div>
  );
}
