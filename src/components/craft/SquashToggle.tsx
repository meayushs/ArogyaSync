import { motion, useReducedMotion } from "framer-motion";
import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

export interface SquashToggleOption<T extends string> {
  value: T;
  label: ReactNode;
  /** Optional compact label rendered below 420px to prevent narrow-screen wrapping. */
  shortLabel?: ReactNode;
  icon?: ReactNode;
  ariaLabel?: string;
  /** Optional aria-controls target when role="tablist". */
  controls?: string;
}

interface IndicatorRect {
  left: number;
  right: number;
}

/**
 * Unified sliding segmented control used across ArogyaSync:
 * - `tone="neutral"` (Tier 2 default): recessed track + elevated neutral card thumb matching Scan & Log's `Lab report | Prescription`.
 * - `tone="theme"` (Tier 1 only): solid theme-colored pill (`#394988` Light / `#AED5F5` Dark) for page sub-section navigation.
 * Animates GPU-composited `clip-path` so corners stay razor-sharp with zero layout reflow.
 */
export function SquashToggle<T extends string>({
  options,
  value,
  onChange,
  label,
  size = "md",
  tone = "neutral",
  role = "radiogroup",
  idPrefix,
  className,
  itemClassName,
}: {
  options: readonly SquashToggleOption<T>[];
  value: T | "";
  onChange: (value: T) => void;
  label: string;
  size?: "sm" | "md";
  tone?: "neutral" | "theme";
  role?: "radiogroup" | "tablist";
  idPrefix?: string;
  className?: string;
  itemClassName?: string;
}) {
  const reduced = useReducedMotion();
  const trackRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef(new Map<string, HTMLButtonElement | null>());
  const [rect, setRect] = useState<IndicatorRect | null>(null);
  const [animateSlide, setAnimateSlide] = useState(false);
  const prevValueRef = useRef<string>(value);

  const measure = useCallback(() => {
    const track = trackRef.current;
    const btn = value ? itemRefs.current.get(value) : null;
    if (!track || !btn || !btn.offsetWidth || !track.offsetWidth) {
      setRect(null);
      return;
    }
    const left = Math.max(0, btn.offsetLeft);
    const right = Math.max(0, track.offsetWidth - (btn.offsetLeft + btn.offsetWidth));
    setRect((old) =>
      old && Math.abs(old.left - left) < 0.25 && Math.abs(old.right - right) < 0.25
        ? old
        : { left, right },
    );
  }, [value]);

  useLayoutEffect(() => {
    const changed = prevValueRef.current !== value;
    const hadPrev = prevValueRef.current !== "";
    prevValueRef.current = value;
    setAnimateSlide(changed && hadPrev && !reduced);
    measure();
  }, [value, reduced, measure]);

  useLayoutEffect(() => {
    const track = trackRef.current;
    if (!track || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      setAnimateSlide(false);
      measure();
    });
    observer.observe(track);
    for (const opt of options) {
      const el = itemRefs.current.get(opt.value);
      if (el) observer.observe(el);
    }
    return () => observer.disconnect();
  }, [options, measure]);

  const isTheme = tone === "theme";
  const isTablist = role === "tablist";

  const handleKeyNav = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowLeft" && e.key !== "Home" && e.key !== "End") return;
    if (!options.length) return;
    e.preventDefault();
    const nextIdx =
      e.key === "Home"
        ? 0
        : e.key === "End"
          ? options.length - 1
          : e.key === "ArrowRight"
            ? (idx + 1) % options.length
            : (idx - 1 + options.length) % options.length;
    const next = options[nextIdx];
    if (!next) return;
    onChange(next.value);
    itemRefs.current.get(next.value)?.focus();
  };

  return (
    <div
      ref={trackRef}
      role={role}
      aria-label={label}
      className={cn(
        "relative inline-flex max-w-full items-center rounded-full border-0 p-1 md:border",
        isTheme ? "bg-card/90 shadow-card backdrop-blur-md md:border-border" : "bg-secondary",
        className,
      )}
    >
      {rect && (
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{
            clipPath: `inset(0 ${rect.right.toFixed(1)}px 0 ${rect.left.toFixed(1)}px round 9999px)`,
          }}
          transition={animateSlide && !reduced ? springSnappy : { duration: 0 }}
          className={cn(
            "pointer-events-none absolute inset-x-0 inset-y-1 rounded-full",
            isTheme
              ? "bg-nav-pill ring-1 ring-inset ring-nav-pill-border/60"
              : "border-0 bg-card shadow-card md:border",
          )}
          style={{ willChange: "clip-path" }}
        />
      )}

      {options.map((option, idx) => {
        const active = option.value === value;
        const focusable = active || (!value && idx === 0);
        return (
          <motion.button
            key={option.value}
            ref={(el) => {
              itemRefs.current.set(option.value, el);
            }}
            {...(idPrefix ? { id: `${idPrefix}-${option.value}` } : {})}
            type="button"
            role={isTablist ? "tab" : "radio"}
            tabIndex={focusable ? 0 : -1}
            {...(isTablist ? { "aria-selected": active } : { "aria-checked": active })}
            {...(option.controls ? { "aria-controls": option.controls } : {})}
            {...(option.ariaLabel ? { "aria-label": option.ariaLabel } : {})}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => handleKeyNav(e, idx)}
            {...(reduced ? {} : { whileTap: { scaleX: 1.04, scaleY: 0.94 } })}
            transition={reduced ? { duration: 0 } : springSnappy}
            className={cn(
              "tap relative inline-flex min-w-0 shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-sm:shrink",
              size === "sm"
                ? "h-8 px-3 text-xs max-md:h-9"
                : "h-10 px-4 text-sm max-md:h-11",
              active
                ? isTheme
                  ? "text-nav-pill-foreground"
                  : "text-foreground"
                : "text-muted-foreground hover:text-foreground",
              itemClassName,
            )}
          >
            <span className="relative inline-flex min-w-0 items-center gap-1.5 whitespace-nowrap">
              {option.icon}
              {option.shortLabel ? (
                <>
                  <span className="max-sm:hidden">{option.label}</span>
                  <span className="hidden truncate max-sm:inline">{option.shortLabel}</span>
                </>
              ) : (
                <span className="truncate">{option.label}</span>
              )}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
