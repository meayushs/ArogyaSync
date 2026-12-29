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
  x: number;
  width: number;
}

/**
 * Unified sliding segmented control used across ArogyaSync:
 * - `tone="neutral"` (Tier 2 default): recessed track + elevated neutral card thumb matching Scan & Log's `Lab report | Prescription`.
 * - `tone="theme"` (Tier 1 only): solid theme-colored pill (`#394988` Light / `#AED5F5` Dark) for page sub-section navigation.
 * Measures the active item via ResizeObserver so sliding stays accurate on click, resize, and breakpoint changes.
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
    const btn = value ? itemRefs.current.get(value) : null;
    if (!btn || !btn.offsetWidth) {
      setRect(null);
      return;
    }
    setRect((old) =>
      old && Math.abs(old.x - btn.offsetLeft) < 0.25 && Math.abs(old.width - btn.offsetWidth) < 0.25
        ? old
        : { x: btn.offsetLeft, width: btn.offsetWidth },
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

  return (
    <div
      ref={trackRef}
      role={role}
      aria-label={label}
      className={cn(
        "relative inline-flex max-w-full items-center rounded-full border p-1 max-md:border-transparent",
        isTheme ? "border-border bg-card/90 shadow-card backdrop-blur-md dark:max-md:border-white/[0.05]" : "bg-secondary",
        className,
      )}
    >
      {rect && (
        <motion.span
          aria-hidden="true"
          initial={false}
          animate={{ x: rect.x, width: rect.width }}
          transition={animateSlide && !reduced ? springSnappy : { duration: 0 }}
          className="pointer-events-none absolute inset-y-1 left-0"
          style={{ willChange: "transform, width" }}
        >
          <motion.span
            key={value}
            initial={animateSlide && !reduced ? { scaleX: 1.12, scaleY: 0.86 } : false}
            animate={{ scaleX: 1, scaleY: 1 }}
            transition={reduced ? { duration: 0 } : springSnappy}
            className={cn(
              "block h-full w-full rounded-full",
              isTheme
                ? "bg-nav-pill ring-1 ring-nav-pill-border/60"
                : "border bg-card shadow-card",
            )}
          />
        </motion.span>
      )}

      {options.map((option) => {
        const active = option.value === value;
        return (
          <motion.button
            key={option.value}
            ref={(el) => {
              itemRefs.current.set(option.value, el);
            }}
            {...(idPrefix ? { id: `${idPrefix}-${option.value}` } : {})}
            type="button"
            role={isTablist ? "tab" : "radio"}
            {...(isTablist ? { "aria-selected": active } : { "aria-checked": active })}
            {...(option.controls ? { "aria-controls": option.controls } : {})}
            {...(option.ariaLabel ? { "aria-label": option.ariaLabel } : {})}
            onClick={() => onChange(option.value)}
            {...(reduced ? {} : { whileTap: { scaleX: 1.05, scaleY: 0.92 } })}
            transition={reduced ? { duration: 0 } : springSnappy}
            className={cn(
              "tap relative inline-flex shrink-0 items-center justify-center gap-1.5 whitespace-nowrap rounded-full font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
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
            <span className="relative inline-flex items-center gap-1.5 whitespace-nowrap">
              {option.icon}
              {option.shortLabel ? (
                <>
                  <span className="max-[420px]:hidden">{option.label}</span>
                  <span className="hidden max-[420px]:inline">{option.shortLabel}</span>
                </>
              ) : (
                option.label
              )}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
