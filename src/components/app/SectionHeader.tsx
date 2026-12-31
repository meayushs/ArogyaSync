import type { ReactNode } from "react";
import { cn } from "@/lib/utils";

/** Section title on the left with a one-line subtitle, actions on the right on the same line. */
export function SectionHeader({
  id,
  title,
  subtitle,
  actions,
  className,
}: {
  id?: string;
  title: ReactNode;
  subtitle: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "grid grid-cols-[minmax(0,1fr)] items-center gap-x-4 gap-y-3 sm:grid-cols-[minmax(0,1fr)_auto]",
        className,
      )}
    >
      <div className="min-w-0">
        <h2 id={id} className="text-xl font-semibold leading-tight tracking-tight">
          {title}
        </h2>
        <p className="mt-1 text-sm leading-relaxed text-muted-foreground">{subtitle}</p>
      </div>
      {actions && <div className="flex min-w-0 flex-wrap items-center gap-2 sm:justify-end">{actions}</div>}
    </div>
  );
}
