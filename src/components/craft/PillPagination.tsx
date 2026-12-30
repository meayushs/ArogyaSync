import { motion, useReducedMotion } from "framer-motion";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useId } from "react";
import { useIsMobile } from "@/hooks/use-mobile";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";

/** Page numbers to show: first, last and the neighbours of the current page; 0 marks a gap. */
export function pageWindow(page: number, pages: number): number[] {
  if (pages <= 7) return Array.from({ length: pages }, (_, i) => i + 1);
  const keep = new Set([1, pages, page - 1, page, page + 1].filter((n) => n >= 1 && n <= pages));
  if (page <= 3) [2, 3, 4].forEach((n) => keep.add(n));
  if (page >= pages - 2) [pages - 1, pages - 2, pages - 3].forEach((n) => keep.add(n));
  const out: number[] = [];
  let last = 0;
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n - last > 1) out.push(0);
    out.push(n);
    last = n;
  }
  return out;
}

/** Phone-width window: the current page and its neighbours, three at most, so every button can be finger-sized. */
export function compactWindow(page: number, pages: number): number[] {
  const first = Math.max(1, Math.min(page - 1, pages - 2));
  return Array.from({ length: Math.min(3, pages) }, (_, i) => first + i);
}

const arrow =
  "grid size-8 place-items-center max-md:size-11 rounded-full text-muted-foreground outline-hidden transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring disabled:pointer-events-none disabled:opacity-35";

/** One floating white pill: arrows, hairline dividers and a round marker on the current page. */
export function PillPagination({
  page,
  pages,
  onPage,
  label,
  className,
}: {
  page: number;
  pages: number;
  onPage: (page: number) => void;
  label: string;
  className?: string;
}) {
  const reduced = useReducedMotion();
  const id = useId();
  const phone = useIsMobile();
  if (pages <= 1) return null;
  return (
    <nav
      aria-label={label}
      className={cn(
        "inline-flex h-11 items-center gap-1 rounded-full border bg-card px-1.5 shadow-pop max-md:h-12 max-md:gap-0 max-md:px-0.5",
        className,
      )}
    >
      <button
        type="button"
        aria-label="Previous page"
        disabled={page <= 1}
        onClick={() => onPage(page - 1)}
        className={arrow}
      >
        <ChevronLeft size={16} strokeWidth={1.5} />
      </button>
      <span aria-hidden className="h-5 w-px bg-border" />
      <ul className="flex items-center gap-0.5 px-0.5">
        {(phone ? compactWindow(page, pages) : pageWindow(page, pages)).map((n, i) =>
          n === 0 ? (
            <li
              key={`gap-${i}`}
              aria-hidden
              className="num w-5 text-center text-xs text-muted-foreground"
            >
              …
            </li>
          ) : (
            <li key={n}>
              <button
                type="button"
                aria-label={`Page ${n}`}
                aria-current={n === page ? "page" : undefined}
                onClick={() => onPage(n)}
                className={cn(
                  "num relative grid size-8 place-items-center rounded-full text-[13px] font-semibold max-md:size-11 outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                  n === page
                    ? "text-primary-foreground"
                    : "text-muted-foreground hover:text-foreground",
                )}
              >
                {n === page && (
                  <motion.span
                    layoutId={`page-${id}`}
                    transition={reduced ? { duration: 0 } : spring}
                    className="absolute inset-0 rounded-full bg-primary max-md:inset-1"
                  />
                )}
                <span className="relative">{n}</span>
              </button>
            </li>
          ),
        )}
      </ul>
      <span aria-hidden className="h-5 w-px bg-border" />
      <button
        type="button"
        aria-label="Next page"
        disabled={page >= pages}
        onClick={() => onPage(page + 1)}
        className={arrow}
      >
        <ChevronRight size={16} strokeWidth={1.5} />
      </button>
    </nav>
  );
}
