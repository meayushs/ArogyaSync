import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check, LoaderCircle } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { spring } from "@/lib/motion";
import { captureConfirmation } from "@/lib/confirmation";
import { IconMorph } from "./IconMorph";
import { cn } from "@/lib/utils";

type Phase = "idle" | "running" | "done";

/** A medium rounded pill button that smoothly morphs into a sleek thin progress tube while working, then settles on a green check pill. */
export function ProgressButton({
  label,
  doneLabel,
  statusText,
  icon,
  onRun,
  onError,
  disabled,
  fullWidth,
  inlineProgress = false,
  persistDone = false,
  variant = "primary",
  className,
}: {
  label: string;
  doneLabel: string;
  /** Compact status line shown under the thin progress tube while running. */
  statusText?: string;
  icon?: ReactNode;
  /** Report progress 0–100 through the callback; reject to fail. */
  onRun: (setProgress: (pct: number) => void) => Promise<void>;
  onError?: (error: unknown) => void;
  disabled?: boolean;
  /** Stretch the pill to match the container width (e.g. aligning with the upload dropzone above). */
  fullWidth?: boolean;
  /** Keep the button's fixed pill footprint while running instead of morphing into a full-width bar (prevents sibling wrapping). */
  inlineProgress?: boolean;
  /** Keep the done state visible independently until clicked again instead of auto-resetting. */
  persistDone?: boolean;
  /** Visual style while idle. Running tube and done check remain unchanged. */
  variant?: "primary" | "quiet";
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("idle");
  const [pct, setPct] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const run = async () => {
    if (phase === "running") return;
    if (phase === "done" && !persistDone) return;
    if (timer.current) clearTimeout(timer.current);
    const confirm = captureConfirmation();
    setPct(0);
    setPhase("running");
    try {
      await onRun((value) => setPct(Math.max(0, Math.min(100, Math.round(value)))));
      setPct(100);
      setPhase("done");
      confirm();
      if (!persistDone) {
        timer.current = setTimeout(() => setPhase("idle"), 2600);
      }
    } catch (error) {
      setPhase("idle");
      onError?.(error);
    }
  };

  const running = phase === "running";
  if (inlineProgress) {
    return (
      <div className={cn("inline-flex min-h-11 w-fit shrink-0 items-center", className)}>
        <button
          type="button"
          onClick={run}
          disabled={disabled || running || (phase === "done" && !persistDone)}
          aria-busy={running || undefined}
          className={cn(
            "press-feedback relative inline-flex h-11 w-fit shrink-0 items-center justify-center overflow-hidden rounded-full text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
            phase === "done"
              ? "bg-zone-normal-tint px-5 text-zone-normal"
              : variant === "quiet"
                ? "border border-input bg-card px-4 text-foreground hover:bg-secondary"
                : "bg-primary px-5 text-primary-foreground hover:bg-primary-hover",
            disabled && phase === "idle" && "cursor-not-allowed opacity-45",
          )}
        >
          {running && (
            <span
              role="progressbar"
              aria-valuemin={0}
              aria-valuemax={100}
              aria-valuenow={pct}
              aria-label={label}
              className={cn(
                "pointer-events-none absolute inset-0 origin-left transition-transform duration-200 ease-out motion-reduce:transition-none",
                variant === "quiet" ? "bg-primary/15" : "bg-primary-foreground/20",
              )}
              style={{ transform: `scaleX(${Math.max(0.04, pct / 100)})` }}
            />
          )}
          <span className="relative inline-flex items-center justify-center gap-2 whitespace-nowrap">
            {running ? (
              <>
                <LoaderCircle aria-hidden size={15} strokeWidth={2} className="animate-spin motion-reduce:animate-none" />
                <span>{label}</span>
                <span className="num text-xs opacity-90">{pct}%</span>
              </>
            ) : phase === "done" ? (
              <>
                <IconMorph state="done">
                  <Check aria-hidden size={16} strokeWidth={1.75} />
                </IconMorph>
                <span>{doneLabel}</span>
              </>
            ) : (
              <>
                {icon}
                <span>{label}</span>
              </>
            )}
          </span>
        </button>
      </div>
    );
  }
  return (
    <div
      className={cn(
        "flex min-h-11 flex-col justify-center",
        running || fullWidth ? "w-full" : "items-start",
        running && "gap-1.5",
        className,
      )}
    >
      <div className={cn("relative flex h-11 items-center gap-3", running || fullWidth ? "w-full" : "w-auto")}>
        <AnimatePresence mode="wait" initial={false}>
          {running ? (
            <motion.div
              key="running"
              initial={{ opacity: 0, scaleY: reduced ? 1 : 2 }}
              animate={{ opacity: 1, scaleY: 1 }}
              exit={{ opacity: 0, scaleY: reduced ? 1 : 2 }}
              transition={reduced ? { duration: 0 } : spring}
              className="relative h-2.5 w-full shrink overflow-hidden rounded-full border border-input bg-secondary"
            >
              <motion.span
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={pct}
                aria-label={label}
                className="absolute inset-0 rounded-full bg-primary"
                style={{ transformOrigin: "left" }}
                initial={{ scaleX: 0 }}
                animate={{ scaleX: Math.max(0.04, pct / 100) }}
                transition={reduced ? { duration: 0 } : spring}
              />
            </motion.div>
          ) : (
            <motion.button
              key={phase}
              type="button"
              onClick={run}
              disabled={disabled || (phase === "done" && !persistDone)}
              initial={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: reduced ? 1 : 0.96 }}
              transition={reduced ? { duration: 0 } : { duration: 0.16, ease: [0.22, 1, 0.36, 1] }}
              className={cn(
                "press-feedback relative inline-flex h-11 items-center justify-center overflow-hidden rounded-full text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
                fullWidth ? "w-full" : "w-fit shrink-0",
                phase === "idle" &&
                  (variant === "quiet"
                    ? "border border-input bg-card px-4 text-foreground hover:bg-secondary"
                    : "bg-primary px-5 text-primary-foreground hover:bg-primary-hover"),
                phase === "done" && "bg-zone-normal-tint px-5 text-zone-normal",
                disabled && phase === "idle" && "cursor-not-allowed opacity-45",
              )}
            >
              {phase === "idle" ? (
                <span className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
                  {icon}
                  <span>{label}</span>
                </span>
              ) : (
                <span className="inline-flex items-center justify-center gap-2 whitespace-nowrap">
                  <IconMorph state="done">
                    <Check aria-hidden size={16} strokeWidth={1.75} />
                  </IconMorph>
                  <span>{doneLabel}</span>
                </span>
              )}
            </motion.button>
          )}
        </AnimatePresence>
        <AnimatePresence initial={false}>
          {running && (
            <motion.span
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={reduced ? { duration: 0 } : spring}
              className="num w-10 shrink-0 text-right text-xs font-medium text-foreground"
            >
              {pct}%
            </motion.span>
          )}
        </AnimatePresence>
      </div>
      <AnimatePresence initial={false}>
        {running && statusText && (
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            aria-live="polite"
            className="text-xs text-muted-foreground"
          >
            {statusText}
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
