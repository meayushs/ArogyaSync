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
  wipe = false,
}: {
  loading: boolean;
  skeleton: ReactNode;
  children: ReactNode;
  className?: string;
  wipe?: boolean;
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
            wipe={wipe}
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
