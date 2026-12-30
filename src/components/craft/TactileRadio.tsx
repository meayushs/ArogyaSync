import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { useRef, type ReactNode } from "react";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface Option<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/** Raised round radio buttons; the chosen one gets a solid inner dot that springs in. */
export function TactileRadio<T extends string>({
  options,
  value,
  onChange,
  label,
  tone = "primary",
  className,
}: {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  tone?: "primary" | "normal";
  className?: string;
}) {
  const reduced = useReducedMotion();
  const refs = useRef(new Map<string, HTMLButtonElement | null>());

  const handleKeyNav = (e: React.KeyboardEvent, idx: number) => {
    if (e.key !== "ArrowRight" && e.key !== "ArrowDown" && e.key !== "ArrowLeft" && e.key !== "ArrowUp") return;
    if (!options.length) return;
    e.preventDefault();
    const step = e.key === "ArrowRight" || e.key === "ArrowDown" ? 1 : -1;
    const next = options[(idx + step + options.length) % options.length];
    if (!next) return;
    onChange(next.value);
    refs.current.get(next.value)?.focus();
  };

  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex flex-wrap items-center gap-x-1 gap-y-1", className)}
    >
      {options.map((option, idx) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            ref={(el) => {
              refs.current.set(option.value, el);
            }}
            type="button"
            role="radio"
            aria-checked={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(option.value)}
            onKeyDown={(e) => handleKeyNav(e, idx)}
            className={cn(
              "group inline-flex h-9 items-center gap-2 rounded-full pl-2 pr-3 text-[13px] font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:h-11 max-sm:gap-1.5 max-sm:pl-1 max-sm:pr-2 max-sm:text-xs",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <motion.span
              {...(reduced ? {} : { whileTap: { scale: 0.88 } })}
              transition={reduced ? { duration: 0 } : springSnappy}
              data-radio-knob
              // Even geometry (16px face, 8px dot, ring instead of border) keeps the dot centred at every screen density.
              className={cn(
                "relative box-border inline-flex aspect-square h-4 w-4 shrink-0 items-center justify-center rounded-full bg-knob p-0 leading-none shadow-knob ring-1 ring-knob-border group-active:scale-90",
                tone === "normal" ? "text-zone-normal" : "text-primary",
              )}
            >
              <span className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <AnimatePresence initial={false}>
                {active && (
                  <motion.span
                    initial={reduced ? false : { scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: reduced ? 1 : 0 }}
                    transition={reduced ? { duration: 0 } : springSnappy}
                    data-radio-dot
                    className="block h-2 w-2 rounded-full bg-current"
                  />
                )}
              </AnimatePresence>
              </span>
            </motion.span>
            <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
              {option.icon}
              {option.label}
            </span>
          </button>
        );
      })}
    </div>
  );
}
