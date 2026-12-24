import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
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
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex flex-wrap items-center gap-x-1 gap-y-1", className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            className={cn(
              "group inline-flex h-9 items-center gap-2 rounded-full pl-2 pr-3 text-[13px] max-md:h-11 font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            <motion.span
              whileTap={{ scale: 0.88 }}
              transition={springSnappy}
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
                    initial={{ scale: 0 }}
                    animate={{ scale: 1 }}
                    exit={{ scale: 0 }}
                    transition={springSnappy}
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
