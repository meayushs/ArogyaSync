import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Check } from "lucide-react";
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
    <div
      className={cn(
        "flex min-h-11 flex-col justify-center",
        running || fullWidth ? "w-full" : "items-start",
        running && "gap-1.5",
        className,
      )}
    >
      <div className={cn("flex items-center gap-3", running || fullWidth ? "w-full" : "w-auto")}>
        <motion.button
          type="button"
          onClick={run}
          disabled={disabled || phase !== "idle"}
          aria-busy={running}
          layout
          initial={false}
          animate={{ height: running ? 10 : 44, borderRadius: 999 }}
          transition={reduced ? { duration: 0 } : spring}
          className={cn(
            "press-feedback relative inline-flex items-center justify-center overflow-hidden rounded-full text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
            phase === "idle" &&
              (fullWidth ? "w-full" : "w-fit shrink-0") +
                (variant === "quiet"
                  ? " border border-input bg-card px-4 text-foreground hover:bg-secondary"
                  : " bg-primary px-5 text-primary-foreground hover:bg-primary-hover"),
            phase === "running" && "w-full shrink border border-input bg-secondary p-0",
            phase === "done" &&
              (fullWidth ? "w-full" : "w-fit shrink-0") +
                " bg-zone-normal-tint px-5 text-zone-normal",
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
              className="absolute inset-y-0 left-0 rounded-full bg-primary"
              style={{ width: "100%", transformOrigin: "left" }}
              initial={{ scaleX: 0 }}
              animate={{ scaleX: Math.max(0.04, pct / 100) }}
              transition={reduced ? { duration: 0 } : spring}
            />
          )}
          <AnimatePresence mode="wait" initial={false}>
            {phase === "idle" && (
              <motion.span
                key="idle"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.12 }}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                {icon}
                <span>{label}</span>
              </motion.span>
            )}
            {phase === "done" && (
              <motion.span
                key="done"
                initial={{ opacity: 0, scale: 0.92 }}
                animate={{ opacity: 1, scale: 1 }}
                exit={{ opacity: 0 }}
                transition={reduced ? { duration: 0 } : spring}
                className="inline-flex items-center justify-center gap-2 whitespace-nowrap"
              >
                <IconMorph state="done">
                  <Check size={16} strokeWidth={1.75} />
                </IconMorph>
                <span>{doneLabel}</span>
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
