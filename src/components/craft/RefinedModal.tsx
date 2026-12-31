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
          "flex max-h-[90dvh] w-[calc(100vw-2rem)] flex-col gap-0 overflow-hidden p-0",
          "max-md:bottom-0 max-md:top-auto max-md:w-full max-md:max-w-none max-md:translate-y-0 max-md:rounded-b-none max-md:rounded-t-3xl max-md:pb-[env(safe-area-inset-bottom)]",
          wide ? "max-w-2xl" : "max-w-md",
        )}
      >
        <div className="grid shrink-0 justify-items-center gap-3 px-6 pb-5 pt-7 text-center max-md:gap-2 max-md:px-5 max-md:pb-3 max-md:pt-5">
          <span className="grid size-11 place-items-center rounded-full border bg-secondary text-royal shadow-knob">
            {icon}
          </span>
          <DialogTitle className="heading text-xl leading-tight">{title}</DialogTitle>
          <DialogDescription className="max-w-sm text-[13px] leading-relaxed">
            {description}
          </DialogDescription>
        </div>
        <div className="min-h-0 flex-1 overflow-auto overscroll-contain border-y bg-secondary/50">{children}</div>
        <div className="shrink-0 px-6 py-5 max-md:px-5 max-md:py-3.5">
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
