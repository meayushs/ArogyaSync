import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

/** Both states overlap inside a fixed footprint, with no waiting or layout change. */
export function IconMorph({ state, children }: { state: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  return <span aria-hidden="true" className="relative inline-grid size-[18px] shrink-0 place-items-center">
    <AnimatePresence initial={false}>
      <motion.span key={state} className="absolute inset-0 grid place-items-center"
        initial={reduced ? false : { opacity: 0, scale: 0.85 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: reduced ? 1 : 0.85 }}
        transition={{ duration: reduced ? 0 : 0.16, ease: [0.22, 1, 0.36, 1] }}>
        {children}
      </motion.span>
    </AnimatePresence>
  </span>;
}