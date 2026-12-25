import { Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useTheme } from "@/lib/theme";
import { cn } from "@/lib/utils";

const baseIcon =
  "pointer-events-none absolute inset-0 m-auto size-[19px] will-change-transform motion-reduce:transform-none! motion-reduce:transition-none";

/**
 * Borderless celestial theme toggle:
 * - Light → Dark: Sun sets down-right while Moon rises in from the left.
 * - Dark → Light: Moon sets down-right while Sun rises in from the left.
 * Both icons stay mounted and resting visibility follows the `.dark` class on <html>,
 * so there is no flash before paint and rapid clicks can never desync the active icon.
 */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const [motionState, setMotionState] = useState<{ dir: "to-dark" | "to-light"; seq: number } | null>(null);

  const handleClick = () => {
    const isDarkNow =
      typeof document !== "undefined"
        ? document.documentElement.classList.contains("dark")
        : theme === "dark";
    const nextDir = isDarkNow ? "to-light" : "to-dark";
    setMotionState((prev) => ({ dir: nextDir, seq: (prev?.seq ?? 0) + 1 }));
    toggle();
  };

  // Ignore any completed/stale direction if the theme changed externally (e.g. from Settings).
  const active =
    motionState &&
    ((motionState.dir === "to-dark" && theme === "dark") ||
      (motionState.dir === "to-light" && theme === "light"))
      ? motionState
      : null;

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === "dark"}
      aria-label="Dark theme"
      onClick={handleClick}
      className="tap group relative inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-transparent text-foreground outline-hidden transition-transform duration-150 active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas-top max-md:size-10"
    >
      <span
        key={active?.seq ?? 0}
        className="relative block size-7 overflow-hidden transition-transform duration-200 ease-out group-hover:scale-110 motion-reduce:transform-none!"
      >
        <Sun
          aria-hidden
          data-theme-icon="light"
          strokeWidth={1.65}
          className={cn(
            baseIcon,
            "fill-sun-fill text-sun opacity-100 dark:opacity-0",
            active?.dir === "to-dark"
              ? "celestial-set-right"
              : active?.dir === "to-light"
                ? "celestial-rise-left"
                : "",
          )}
        />
        <Moon
          aria-hidden
          data-theme-icon="dark"
          strokeWidth={1.65}
          className={cn(
            baseIcon,
            "fill-moon-fill text-moon opacity-0 dark:fill-primary/20 dark:text-primary dark:opacity-100",
            active?.dir === "to-dark"
              ? "celestial-rise-left"
              : active?.dir === "to-light"
                ? "celestial-set-right"
                : "",
          )}
        />
      </span>
    </button>
  );
}
