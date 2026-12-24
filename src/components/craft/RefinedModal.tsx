import type { ReactNode } from "react";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";

/** White rounded card with an icon badge on top, hairline dividers and one pill button at the bottom. */
export function RefinedModal({
  open,
  onOpenChange,
  icon,
  title,
  description,
  children,
  action,
  onAction,
  wide,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  icon: ReactNode;
  title: string;
  description: string;
  children: ReactNode;
  action: string;
  onAction: () => void;
  wide?: boolean;
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className={cn(
          "max-h-[90vh] w-[calc(100vw-2rem)] gap-0 overflow-hidden p-0",
          // Phones: a centred card that never outgrows the screen; only the middle part scrolls.
          "max-md:flex max-md:max-h-[90dvh] max-md:w-[calc(100vw-1.5rem)] max-md:flex-col",
          wide ? "max-w-2xl" : "max-w-md",
        )}
      >
        <div className="grid justify-items-center gap-3 px-6 pb-5 pt-7 text-center max-md:shrink-0">
          <span className="grid size-11 place-items-center rounded-full border bg-secondary text-primary shadow-knob">
            {icon}
          </span>
          <DialogTitle className="heading text-xl leading-tight">{title}</DialogTitle>
          <DialogDescription className="max-w-sm text-[13px] leading-relaxed">
            {description}
          </DialogDescription>
        </div>
        <div className="max-h-[52vh] overflow-auto border-y bg-secondary/50 max-md:max-h-none max-md:min-h-0 max-md:flex-1 max-md:overscroll-contain">{children}</div>
        <div className="px-6 py-5 max-md:shrink-0">
          <button
            type="button"
            onClick={onAction}
            className="inline-flex h-11 w-full items-center justify-center rounded-full bg-primary px-5 text-sm font-medium text-primary-foreground outline-hidden transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card"
          >
            {action}
          </button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
