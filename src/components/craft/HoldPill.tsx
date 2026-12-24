import {
  animate,
  motion,
  useMotionValue,
  useTransform,
  type AnimationPlaybackControls,
} from "framer-motion";
import { useEffect, useRef, type ReactNode } from "react";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** A wide pill that acts only after a full press; letting go early springs the fill back to empty. */
export function HoldPill({
  label,
  icon,
  onConfirm,
  disabled,
  seconds = 1.5,
  className,
}: {
  label: string;
  icon?: ReactNode;
  onConfirm: () => void;
  disabled?: boolean;
  seconds?: number;
  className?: string;
}) {
  const progress = useMotionValue(0);
  const width = useTransform(progress, (v) => `${v * 100}%`);
  const run = useRef<AnimationPlaybackControls | null>(null);
  const holding = useRef(false);

  useEffect(() => () => run.current?.stop(), []);

  const start = () => {
    if (disabled || holding.current) return;
    holding.current = true;
    run.current?.stop();
    run.current = animate(progress, 1, {
      duration: seconds * (1 - progress.get()),
      ease: "linear",
      onComplete: () => {
        if (holding.current && progress.get() >= 0.999) {
          holding.current = false;
          onConfirm();
          run.current = animate(progress, 0, spring);
        }
      },
    });
  };

  const cancel = () => {
    if (!holding.current) return;
    holding.current = false;
    run.current?.stop();
    run.current = animate(progress, 0, spring);
  };

  return (
    <button
      type="button"
      disabled={disabled}
      title="Press and hold"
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
      className={cn(
        "relative inline-flex h-11 touch-none select-none items-center [-webkit-touch-callout:none] max-md:h-auto max-md:min-h-11 max-md:py-2 justify-center gap-2 overflow-hidden rounded-full border border-zone-danger bg-card px-5 text-sm font-medium text-zone-danger outline-hidden transition-opacity focus-visible:ring-2 focus-visible:ring-zone-danger focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:cursor-not-allowed disabled:opacity-45",
        className,
      )}
    >
      <motion.span
        aria-hidden
        style={{ width }}
        className="absolute inset-y-0 left-0 bg-zone-danger/20"
      />
      <span className="relative inline-flex items-center gap-2">
        {icon}
        {label}
      </span>
    </button>
  );
}
