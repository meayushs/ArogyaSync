import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";
import { easeDecel } from "@/lib/motion";

/**
 * Enter only: never retain an outgoing route or delay the next section.
 * Uses a fast, subtle GPU-composited fade + 6px rise with no lingering transform.
 */
export function ContentReveal({ children, className, page = false, wipe = false }: { children: ReactNode; className?: string; page?: boolean; wipe?: boolean }) {
  const reducedMotion = useReducedMotion();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  const shouldSkip = hydrated && Boolean(reducedMotion);
  return (
    <motion.div
      data-content-reveal
      data-mask-reveal={wipe || undefined}
      className={className}
      initial={
        shouldSkip
          ? false
          : {
              opacity: 0,
              ...(wipe ? { clipPath: "inset(0 0 100% 0)" } : { y: 6 }),
            }
      }
      animate={{
        opacity: 1,
        ...(wipe ? { clipPath: "inset(0 0 0 0)" } : { y: 0 }),
      }}
      transition={
        reducedMotion
          ? { duration: 0 }
          : { duration: page ? 0.2 : 0.21, ease: easeDecel }
      }
    >
      {children}
    </motion.div>
  );
}
