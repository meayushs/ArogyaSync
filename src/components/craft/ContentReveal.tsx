import { motion, useReducedMotion } from "framer-motion";
import { useEffect, useState, type ReactNode } from "react";

/**
 * Enter only: never retain an outgoing route or delay the next section.
 * `page` is the switch between whole pages: a short fade that never goes blank.
 */
export function ContentReveal({ children, className, page = false, wipe = false }: { children: ReactNode; className?: string; page?: boolean; wipe?: boolean }) {
  const reducedMotion = useReducedMotion();
  const [hydrated, setHydrated] = useState(false);
  useEffect(() => setHydrated(true), []);
  return (
    <motion.div
      data-content-reveal
      data-mask-reveal={wipe || undefined}
      className={className}
      initial={hydrated && reducedMotion ? false : { opacity: page ? 0.92 : 0, ...(wipe ? { clipPath: "inset(0 0 100% 0)" } : {}) }}
      animate={{ opacity: 1, ...(wipe ? { clipPath: "inset(0 0 0 0)" } : {}) }}
      transition={reducedMotion ? { duration: 0 } : page ? { duration: 0.16, ease: "easeOut" } : { duration: 0.28, ease: [0.16, 1, 0.3, 1] }}
    >
      {children}
    </motion.div>
  );
}
