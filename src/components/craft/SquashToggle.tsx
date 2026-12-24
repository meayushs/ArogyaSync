import { motion } from "framer-motion";
import { useId, type ReactNode } from "react";
import { springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";

interface Option<T extends string> {
  value: T;
  label: string;
  icon?: ReactNode;
}

/** Two-way switch whose knob squashes on press and stretches as it lands. */
export function SquashToggle<T extends string>({
  options,
  value,
  onChange,
  label,
  size = "md",
  className,
}: {
  options: readonly Option<T>[];
  value: T;
  onChange: (value: T) => void;
  label: string;
  size?: "sm" | "md";
  className?: string;
}) {
  const id = useId();
  return (
    <div
      role="radiogroup"
      aria-label={label}
      className={cn("inline-flex rounded-full border bg-secondary p-1", className)}
    >
      {options.map((option) => {
        const active = option.value === value;
        return (
          <motion.button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange(option.value)}
            whileTap={{ scaleX: 1.07, scaleY: 0.88 }}
            transition={springSnappy}
            className={cn(
              "tap relative inline-flex items-center justify-center gap-2 rounded-full font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
              size === "sm" ? "h-8 px-3 text-xs" : "h-10 px-4 text-sm",
              active ? "text-foreground" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {active && (
              <motion.span layoutId={`squash-${id}`} transition={springSnappy} className="absolute inset-0">
                <motion.span
                  key={option.value}
                  initial={{ scaleX: 1.22, scaleY: 0.78 }}
                  animate={{ scaleX: 1, scaleY: 1 }}
                  transition={springSnappy}
                  className="block h-full w-full rounded-full border bg-card shadow-card"
                />
              </motion.span>
            )}
            <span className="relative inline-flex items-center gap-2 whitespace-nowrap">
              {option.icon}
              {option.label}
            </span>
          </motion.button>
        );
      })}
    </div>
  );
}
