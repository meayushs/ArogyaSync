import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { spring } from "@/lib/motion";
import { captureConfirmation } from "@/lib/confirmation";
import { IconMorph } from "./IconMorph";
import { cn } from "@/lib/utils";

type Phase = "idle" | "running" | "done";

/** A button that narrows into a pill progress bar while it works, then settles on a green check. */
export function ProgressButton({
  label,
  doneLabel,
  icon,
  onRun,
  onError,
  disabled,
  className,
}: {
  label: string;
  doneLabel: string;
  icon?: ReactNode;
  /** Report progress 0–100 through the callback; reject to fail. */
  onRun: (setProgress: (pct: number) => void) => Promise<void>;
  onError?: (error: unknown) => void;
  disabled?: boolean;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const [phase, setPhase] = useState<Phase>("idle");
  const [pct, setPct] = useState(0);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const run = async () => {
    if (phase !== "idle") return;
    const confirm = captureConfirmation();
    setPct(0);
    setPhase("running");
    try {
      await onRun((value) => setPct(Math.max(0, Math.min(100, Math.round(value)))));
      setPct(100);
      setPhase("done");
      confirm();
      timer.current = setTimeout(() => setPhase("idle"), 2600);
    } catch (error) {
      setPhase("idle");
      onError?.(error);
    }
  };

  const running = phase === "running";
  return (
    <div className={cn("flex h-11 items-center gap-3", className)}>
      <motion.button
        type="button"
        onClick={run}
        disabled={disabled || phase !== "idle"}
        aria-busy={running}
        initial={false}
        animate={{ scale: 1 }}
        transition={reduced ? { duration: 0 } : spring}
        className={cn(
          "press-feedback relative h-11 min-w-0 flex-1 overflow-hidden text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
          phase === "idle" && "bg-primary text-primary-foreground hover:bg-primary-hover",
          phase === "running" && "ticks border bg-secondary",
          phase === "done" && "bg-zone-normal-tint text-zone-normal",
          disabled && phase === "idle" && "cursor-not-allowed opacity-45",
        )}
      >
        {running && (
          <motion.span
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={pct}
            aria-label={label}
            className="ticks-fill absolute inset-y-0 left-0 min-w-4 rounded-full bg-primary"
            style={{ width: "100%", transformOrigin: "left" }}
            initial={{ scaleX: 0 }}
            animate={{ scaleX: pct / 100 }}
            transition={spring}
          >
            <span className="absolute right-1 top-1/2 size-1.5 -translate-y-1/2 rounded-full bg-primary-foreground" />
          </motion.span>
        )}
        <AnimatePresence initial={false}>
          {phase === "idle" && (
            <motion.span
              key="idle"
              initial={{ opacity: 0 }}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0 }}
              transition={{ duration: 0.12 }}
              className="absolute inset-0 flex items-center justify-center gap-2 px-4"
            >
              {icon}
              <span className="truncate">{label}</span>
            </motion.span>
          )}
          {phase === "done" && (
            <motion.span
              key="done"
              initial={{ opacity: 0, scale: 0.9 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0 }}
              transition={spring}
              className="absolute inset-0 flex items-center justify-center gap-2 px-4"
            >
              <IconMorph state="done"><Check size={16} strokeWidth={1.5} /></IconMorph>
              <span className="truncate">{doneLabel}</span>
            </motion.span>
          )}
        </AnimatePresence>
      </motion.button>
      <AnimatePresence initial={false}>
        {running && (
          <motion.span
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={spring}
            className="num w-10 overflow-hidden text-right text-xs text-foreground"
          >
            {pct}%
          </motion.span>
        )}
      </AnimatePresence>
    </div>
  );
}
