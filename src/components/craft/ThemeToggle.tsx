import { Moon, Sun } from "lucide-react";
import { useTheme } from "@/lib/theme";

// Both icons are always present and layered; the theme class on <html> decides which one shows,
// so the right icon is there before the first paint and the swap runs in parallel on the compositor.
const icon =
  "pointer-events-none absolute inset-0 m-auto size-[18px] will-change-transform transition-[opacity,scale,rotate,filter] duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:scale-100! motion-reduce:rotate-0! motion-reduce:transition-none";

/** Round light/dark button: an amber sun and an indigo moon turn past each other. The saved choice is untouched. */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === "dark"}
      aria-label="Dark theme"
      onClick={toggle}
      className="tap relative flex size-10 shrink-0 items-center justify-center rounded-full border bg-card/70 outline-hidden transition-[background-color,scale] duration-150 hover:bg-card active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas-top"
    >
      <Sun
        aria-hidden
        data-theme-icon="light"
        strokeWidth={1.5}
        className={`${icon} rotate-0 scale-100 fill-sun-fill text-sun opacity-100 dark:rotate-90 dark:scale-50 dark:blur-[4px] dark:opacity-0`}
      />
      <Moon
        aria-hidden
        data-theme-icon="dark"
        strokeWidth={1.5}
        className={`${icon} -rotate-90 scale-50 blur-[4px] dark:blur-none fill-moon-fill text-moon opacity-0 dark:rotate-0 dark:scale-100 dark:opacity-100`}
      />
    </button>
  );
}
