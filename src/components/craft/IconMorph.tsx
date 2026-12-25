import { AnimatePresence, motion, useReducedMotion } from "framer-motion";
import type { ReactNode } from "react";

/** Both states overlap inside a fixed footprint, with no waiting or layout change. */
export function IconMorph({ state, children }: { state: string; children: ReactNode }) {
  const reduced = useReducedMotion();
  return <span aria-hidden="true" className="relative inline-grid size-[18px] shrink-0 place-items-center">
    <AnimatePresence initial={false}>
      <motion.span key={state} className="absolute inset-0 grid place-items-center"
        initial={reduced ? false : { opacity: 0, scale: 0.85, filter: "blur(4px)" }}
        animate={{ opacity: 1, scale: 1, filter: "blur(0px)" }}
        exit={{ opacity: 0, scale: reduced ? 1 : 0.85, filter: reduced ? "blur(0px)" : "blur(4px)" }}
        transition={{ duration: reduced ? 0 : 0.18, ease: "easeOut" }}>
        {children}
      </motion.span>
    </AnimatePresence>
  </span>;
}