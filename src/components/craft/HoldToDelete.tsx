import { animate, motion, useMotionValue, useReducedMotion, useTransform, type AnimationPlaybackControls } from "framer-motion";
import { Trash2 } from "lucide-react";
import { useEffect, useId, useRef } from "react";
import { spring } from "@/lib/motion";

const HOLD_SECONDS = 1.2;
const R = 15;
const C = 2 * Math.PI * R;

/** Deletes only after a full 1.2s press; releasing early springs the ring back to empty. */
export function HoldToDelete({ onConfirm, label }: { onConfirm: () => void; label: string }) {
  const reduced = useReducedMotion();
  const hintId = useId();
  const progress = useMotionValue(0);
  const offset = useTransform(progress, (v) => C * (1 - v));
  const tint = useTransform(progress, [0, 1], [0, 1]);
  const run = useRef<AnimationPlaybackControls | null>(null);
  const holding = useRef(false);

  useEffect(() => () => run.current?.stop(), []);

  const start = () => {
    if (holding.current) return;
    holding.current = true;
    run.current?.stop();
    run.current = animate(progress, 1, {
      duration: HOLD_SECONDS * (1 - progress.get()),
      ease: "linear",
      onComplete: () => {
        if (holding.current && progress.get() >= 0.999) {
          holding.current = false;
          onConfirm();
        }
      },
    });
  };

  const cancel = () => {
    if (!holding.current) return;
    holding.current = false;
    run.current?.stop();
    if (reduced) progress.set(0);
    else run.current = animate(progress, 0, spring);
  };

  return (
    <button
      type="button"
      aria-label={`Hold to delete ${label}`}
      aria-describedby={hintId}
      title="Press and hold to delete"
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        start();
      }}
      onPointerUp={cancel}
      onPointerCancel={cancel}
      onLostPointerCapture={cancel}
      onKeyDown={(e) => {
        if ((e.key === "Enter" || e.key === " ") && !e.repeat) {
          e.preventDefault();
          start();
        }
      }}
      onKeyUp={cancel}
      onBlur={cancel}
      onContextMenu={(e) => e.preventDefault()}
      className="relative grid size-9 shrink-0 touch-none select-none place-items-center [-webkit-touch-callout:none] max-md:size-11 rounded-full text-muted-foreground outline-hidden transition-colors hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
    >
      <motion.span style={{ opacity: tint }} className="absolute inset-0.5 rounded-full bg-zone-danger-tint" />
      <svg viewBox="0 0 36 36" className="absolute inset-0 -rotate-90" aria-hidden>
        <motion.circle
          cx="18"
          cy="18"
          r={R}
          fill="none"
          stroke="var(--zone-danger)"
          strokeWidth="2"
          strokeLinecap="round"
          strokeDasharray={C}
          style={{ strokeDashoffset: offset }}
        />
      </svg>
      <span id={hintId} className="sr-only">
        Press and hold for {HOLD_SECONDS} seconds to delete.
      </span>
      <Trash2 aria-hidden size={15} strokeWidth={1.5} className="relative" />
    </button>
  );
}
