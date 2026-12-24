import type { ReactNode } from "react";
import { cn } from "@/lib/utils";
import { ContentReveal } from "./ContentReveal";

/**
 * Skeleton and content share one grid cell; the replacement enters without an exit delay.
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
        {loading ? (
          <ContentReveal
            key="skeleton"
            className="col-start-1 row-start-1 min-w-0"
          >
            <div aria-hidden>{skeleton}</div>
          </ContentReveal>
        ) : (
          <ContentReveal
            key="content"
            className="col-start-1 row-start-1 min-w-0"
          >
            {children}
          </ContentReveal>
        )}
    </div>
  );
}

export function Bone({ className }: { className?: string }) {
  return <div className={cn("shimmer h-4", className)} />;
}
