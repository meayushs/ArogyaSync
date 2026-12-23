import { AnimatePresence, motion } from "framer-motion";
import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/**
 * Skeleton and content share one grid cell, so the box keeps its size while one fades into the other.
 * Give the skeleton the same structure as the content.
 */
export function Handoff({
  loading,
  skeleton,
  children,
  className,
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("grid", className)} aria-busy={loading}>
      <AnimatePresence initial={false}>
        {loading ? (
          <motion.div
            key="skeleton"
            aria-hidden
            className="col-start-1 row-start-1 min-w-0"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.25 }}
          >
            {skeleton}
          </motion.div>
        ) : (
          <motion.div
            key="content"
            className="col-start-1 row-start-1 min-w-0"
            initial={{ opacity: 0, filter: "blur(6px)" }}
            animate={{ opacity: 1, filter: "blur(0px)" }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.35 }}
          >
            {children}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

export function Bone({ className }: { className?: string }) {
  return <div className={cn("shimmer h-4", className)} />;
}
