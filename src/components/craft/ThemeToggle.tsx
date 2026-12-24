import { motion } from "framer-motion";
import { useId, useState } from "react";
import { spring, springSnappy } from "@/lib/motion";
import { useTheme } from "@/lib/theme";

const RAYS = [0, 45, 90, 135, 180, 225, 270, 315];

/**
 * Light/dark switch. The knob squashes under the finger and stretches as it lands;
 * inside it the sun's rays fold in while a mask slides across the disc to leave a crescent.
 */
export function ThemeToggle() {
  const { theme, toggle } = useTheme();
  const dark = theme === "dark";
  const maskId = useId();
  const [pressed, setPressed] = useState(false);

  return (
    <button
      type="button"
      role="switch"
      aria-checked={dark}
      aria-label="Dark theme"
      onClick={toggle}
      onPointerDown={() => setPressed(true)}
      onPointerUp={() => setPressed(false)}
      onPointerLeave={() => setPressed(false)}
      onPointerCancel={() => setPressed(false)}
      className="tap relative h-9 w-[60px] shrink-0 rounded-full border bg-secondary p-[3px] outline-hidden focus-visible:ring-2 focus-visible:ring-ring"
    >
      <motion.span
        initial={false}
        animate={{ x: dark ? 24 : 0 }}
        transition={springSnappy}
        className="block size-7"
      >
        <motion.span
          key={theme}
          initial={{ scaleX: 1.25, scaleY: 0.78 }}
          animate={{ scaleX: 1, scaleY: 1 }}
          transition={springSnappy}
          className="block size-7"
        >
         <motion.span
          initial={false}
          animate={{ scaleX: pressed ? 1.16 : 1, scaleY: pressed ? 0.82 : 1 }}
          transition={springSnappy}
          className="grid size-7 place-items-center rounded-full border bg-card text-foreground shadow-card"
         >
          <motion.svg viewBox="0 0 24 24" width="16" height="16" aria-hidden initial={false} animate={{ rotate: dark ? -32 : 0 }} transition={spring}>
            <mask id={maskId}>
              <rect width="24" height="24" fill="white" />
              <motion.circle r="7" fill="black" initial={false} animate={{ cx: dark ? 16.5 : 29, cy: dark ? 8 : -2 }} transition={spring} />
            </mask>
            <motion.circle cx="12" cy="12" fill="currentColor" mask={`url(#${maskId})`} initial={false} animate={{ r: dark ? 8 : 4.25 }} transition={spring} />
            <motion.g
              stroke="currentColor"
              strokeWidth="1.6"
              strokeLinecap="round"
              initial={false}
              animate={{ scale: dark ? 0.35 : 1, opacity: dark ? 0 : 1, rotate: dark ? -60 : 0 }}
              transition={spring}
              style={{ transformOrigin: "12px 12px" }}
            >
              {RAYS.map((deg) => (
                <line key={deg} x1="12" y1="2.2" x2="12" y2="4.4" transform={`rotate(${deg} 12 12)`} />
              ))}
            </motion.g>
          </motion.svg>
         </motion.span>
        </motion.span>
      </motion.span>
    </button>
  );
}
