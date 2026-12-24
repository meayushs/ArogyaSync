import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import { Moon, Sun } from "lucide-react";
import { useState } from "react";
import { useTheme } from "@/lib/theme";

const EASE = [0.22, 1, 0.36, 1] as const;

/** Round light/dark button: the sun turns out as the moon turns in. The saved choice is untouched. */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  const reduced = useReducedMotion();
  // The saved theme is read after the page loads; that first correction must not play as a swap.
  const [touched, setTouched] = useState(false);
  const Icon = dark ? Moon : Sun;
  // Reduced motion keeps the same properties with nothing to travel, so server and browser markup agree.
  const hidden = (rotate: number) => ({ opacity: 0, rotate: reduced ? 0 : rotate, scale: reduced ? 1 : 0.6 });
  const shown = { opacity: 1, rotate: 0, scale: 1 };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark theme"
      onClick={() => {
        setTouched(true);
        toggle();
      }}
      className="tap relative grid size-10 shrink-0 place-items-center rounded-full border bg-card/70 text-muted-foreground outline-hidden transition-colors hover:bg-card hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas-top"
    >
      <AnimatePresence mode="wait" initial={false}>
        <motion.span
          key={theme}
          data-theme-icon={theme}
          initial={hidden(-90)}
          animate={shown}
          exit={hidden(90)}
          transition={{ duration: touched ? 0.22 : 0, ease: EASE }}
          className="grid place-items-center"
        >
          <Icon aria-hidden size={18} strokeWidth={1.5} />
        </motion.span>
      </AnimatePresence>
    </button>
  );
}
