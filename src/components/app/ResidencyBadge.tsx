import { Info, MapPin } from "lucide-react";
import { OriginPopover } from "@/components/craft/OriginPopover";
import { DATA_RESIDENCY_BADGE_LABEL, GROQ_DISCLOSURE } from "@/lib/clinical-attribution";
import { cn } from "@/lib/utils";

/** Factual storage residency indicator clarifying Mumbai storage vs. external Groq AI inference. */
export function ResidencyBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={cn(
        "inline-flex max-w-full min-w-0 items-center gap-1 rounded-full border border-border/80 bg-secondary/60 py-0.5 pl-2.5 pr-1 text-[11.5px] font-medium text-muted-foreground",
        className,
      )}
    >
      <MapPin aria-hidden size={12} strokeWidth={1.85} className="shrink-0 text-primary" />
      <span className="min-w-0 truncate">{DATA_RESIDENCY_BADGE_LABEL}</span>
      <OriginPopover
        label="Data storage and AI processing details"
        side="top"
        align="start"
        trigger={
          <button
            type="button"
            aria-label="About Mumbai storage and Groq AI processing"
            className="tap relative grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden transition-colors hover:bg-card hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
          >
            <Info size={12} strokeWidth={1.9} aria-hidden />
          </button>
        }
      >
        {(close) => (
          <div className="space-y-2.5 text-xs leading-relaxed text-muted-foreground">
            <p className="font-brand text-[13px] font-semibold text-foreground">
              {GROQ_DISCLOSURE.title}
            </p>
            <p>
              <strong className="font-medium text-foreground">Stored in India: </strong>
              {GROQ_DISCLOSURE.storedSummary}
            </p>
            <p>
              <strong className="font-medium text-foreground">AI processing (Groq): </strong>
              {GROQ_DISCLOSURE.aiSummary}
            </p>
            <p>{GROQ_DISCLOSURE.neverSent}</p>
            <button
              type="button"
              onClick={close}
              className="mt-1 inline-flex h-9 w-full items-center justify-center rounded-full bg-primary px-4 text-xs font-medium text-primary-foreground outline-hidden transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring max-md:h-11"
            >
              Got it
            </button>
          </div>
        )}
      </OriginPopover>
    </span>
  );
}
