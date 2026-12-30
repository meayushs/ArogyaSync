import { motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { Fragment } from "react";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Horizontal dot-and-check steps. `current` is the active step; steps before it are complete. */
export function Stepper({
  steps,
  current,
  label,
  className,
}: {
  steps: readonly string[];
  /** Index of the active step; pass `steps.length` when every step is complete. */
  current: number;
  label: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  return (
    <ol aria-label={label} className={cn("flex items-center gap-2 sm:gap-3 max-md:items-start max-md:justify-center", className)}>
      {steps.map((step, i) => {
        const state = i < current ? "done" : i === current ? "active" : "upcoming";
        return (
          <Fragment key={step}>
            {i > 0 && (
              <li
                aria-hidden
                className="h-0.5 min-w-4 flex-1 overflow-hidden rounded-full bg-input max-md:mt-[13px] max-md:max-w-16"
              >
                <motion.span
                  className="block h-full origin-left bg-zone-normal"
                  initial={false}
                  animate={{ scaleX: i <= current ? 1 : 0 }}
                  transition={reduced ? { duration: 0 } : springSnappy}
                />
              </li>
            )}
            <li
              aria-current={state === "active" ? "step" : undefined}
              data-state={state}
              className="flex min-w-0 items-center gap-2 max-md:min-w-0 max-md:flex-1 max-md:flex-col max-md:gap-1.5 max-md:text-center"
            >
              <span className="grid size-7 shrink-0 place-items-center rounded-full border border-knob-border bg-knob shadow-knob">
                {state === "done" ? (
                  <motion.span
                    key="done"
                    initial={reduced ? false : { scale: 0.4, opacity: 0 }}
                    animate={{ scale: 1, opacity: 1 }}
                    transition={reduced ? { duration: 0 } : springSnappy}
                    className="text-zone-normal"
                  >
                    <Check aria-hidden size={15} strokeWidth={2.5} />
                  </motion.span>
                ) : (
                  <motion.span
                    key="dot"
                    initial={false}
                    animate={{ scale: state === "active" ? 1 : 0.85 }}
                    transition={reduced ? { duration: 0 } : springSnappy}
                    className={cn(
                      "block size-3.5 rounded-full",
                      state === "active" ? "bg-primary" : "border-2 border-input",
                    )}
                  />
                )}
              </span>
              <span
                className={cn(
                  "truncate text-xs font-medium sm:text-[13px] max-md:max-w-full max-md:overflow-visible max-md:whitespace-normal max-md:break-words max-md:text-[11px] max-md:leading-tight",
                  state === "upcoming" ? "text-muted-foreground" : "text-foreground",
                )}
              >
                <span className="num">{i + 1}.</span> {step}
                {state === "done" && <span className="sr-only"> (done)</span>}
              </span>
            </li>
          </Fragment>
        );
      })}
    </ol>
  );
}
