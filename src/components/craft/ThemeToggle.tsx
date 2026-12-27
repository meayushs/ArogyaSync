import { Moon, Sun } from "lucide-react";
import { useRef } from "react";
import { useTheme } from "@/lib/theme";

const ARC_MS = 420;
const ARC_EASE = "cubic-bezier(0.22, 1, 0.36, 1)";

const baseIcon =
  "pointer-events-none absolute inset-0 m-auto will-change-[transform,opacity] motion-reduce:transform-none! motion-reduce:transition-none";

/**
 * Borderless celestial theme toggle with silky 60fps GPU-composited motion:
 * - Both icons stay persistently mounted (never unmounted or re-keyed mid-flight).
 * - Animates only `transform` and `opacity` along a single continuous arc.
 * - Light → Dark: Sun sets down-right while Moon glides in from the left.
 * - Dark → Light: Moon sets down-right while Sun glides in from the left.
 * - Respects `prefers-reduced-motion: reduce` with an instant clean crossfade.
 */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const sunRef = useRef<SVGSVGElement>(null);
  const moonRef = useRef<SVGSVGElement>(null);
  const animsRef = useRef<Animation[]>([]);

  const handleClick = () => {
    const isDarkNow =
      typeof document !== "undefined"
        ? document.documentElement.classList.contains("dark")
        : theme === "dark";
    const reduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    if (reduced) {
      toggle();
      return;
    }

    // Cancel any in-flight animation cleanly so rapid clicks never desync or hitch.
    for (const anim of animsRef.current) anim.cancel();
    animsRef.current = [];

    const exiting = isDarkNow ? moonRef.current : sunRef.current;
    const entering = isDarkNow ? sunRef.current : moonRef.current;

    // Defer the document `.dark` class flip by one frame so the GPU layers start moving smoothly at 60fps.
    requestAnimationFrame(() => toggle());

    if (exiting) {
      animsRef.current.push(
        exiting.animate(
          [
            { opacity: 1, transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)" },
            { opacity: 0, transform: "translate3d(16px, 8px, 0) scale(0.75) rotate(24deg)" },
          ],
          { duration: ARC_MS, easing: ARC_EASE, fill: "none" },
        ),
      );
    }
    if (entering) {
      animsRef.current.push(
        entering.animate(
          [
            { opacity: 0, transform: "translate3d(-16px, 8px, 0) scale(0.78) rotate(-20deg)" },
            { opacity: 1, transform: "translate3d(0, 0, 0) scale(1) rotate(0deg)" },
          ],
          { duration: ARC_MS, easing: ARC_EASE, fill: "none" },
        ),
      );
    }
  };

  return (
    <button
      type="button"
      role="switch"
      aria-checked={theme === "dark"}
      aria-label="Dark theme"
      onClick={handleClick}
      className="tap relative inline-flex size-9 shrink-0 items-center justify-center rounded-full bg-transparent text-foreground outline-hidden transition-colors duration-150 hover:bg-primary/10 active:scale-95 focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-canvas-top dark:hover:bg-primary/15 max-md:size-10"
    >
      <span className="relative block size-7 overflow-hidden">
        <Sun
          ref={sunRef}
          aria-hidden
          data-theme-icon="light"
          strokeWidth={2}
          className={`${baseIcon} size-[19px] fill-[#F59E0B]/30 text-[#D97706] opacity-100 dark:opacity-0`}
        />
        <Moon
          ref={moonRef}
          aria-hidden
          data-theme-icon="dark"
          strokeWidth={2}
          className={`${baseIcon} size-[18px] fill-[#AED5F5]/25 text-[#AED5F5] opacity-0 dark:opacity-100`}
        />
      </span>
    </button>
  );
}
