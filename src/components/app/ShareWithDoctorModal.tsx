import { Printer, QrCode, Share2 } from "lucide-react";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { DoctorVisit14DayButton, ExportPdfButton, ExportPdfCheckboxes } from "./ExportPdfButton";
import { btnQuiet, ic } from "./styles";
import { cn } from "@/lib/utils";

/** Focused modal (desktop) / bottom sheet (mobile) consolidating doctor sharing & PDF export controls. */
export function ShareWithDoctorModal({
  open,
  onOpenChange,
  includeCare,
  onIncludeCareChange,
  includeNutrition,
  onIncludeNutritionChange,
  hasRecords,
  onOpenEmergencyQr,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  includeCare: boolean;
  onIncludeCareChange: (checked: boolean) => void;
  includeNutrition: boolean;
  onIncludeNutritionChange: (checked: boolean) => void;
  hasRecords: boolean;
  onOpenEmergencyQr: () => void;
}) {
  return (
    <RefinedModal
      open={open}
      onOpenChange={onOpenChange}
      icon={<Share2 size={18} strokeWidth={1.7} />}
      title="Share with doctor"
      description="Export clean PDF summaries, open your Emergency QR card, or print this page in ink-safe black-on-white."
      action="Done"
      onAction={() => onOpenChange(false)}
    >
      <div className="grid gap-5 bg-card p-5 sm:p-6">
        {hasRecords ? (
          <>
            <div className="grid gap-2">
              <p className="font-brand text-xs font-semibold uppercase tracking-[0.04em] text-muted-foreground">
                Include in PDF exports
              </p>
              <ExportPdfCheckboxes
                includeCare={includeCare}
                onIncludeCareChange={onIncludeCareChange}
                includeNutrition={includeNutrition}
                onIncludeNutritionChange={onIncludeNutritionChange}
              />
            </div>

            <div className="grid gap-2.5 border-t border-border/70 pt-4">
              <div className="flex flex-wrap items-center gap-2.5">
                <ExportPdfButton
                  hideCheckboxes
                  includeCare={includeCare}
                  includeNutrition={includeNutrition}
                  label="Export 30-Day PDF"
                />
                <DoctorVisit14DayButton variant="quiet" />
              </div>
              <p className="text-xs leading-relaxed text-muted-foreground">
                Both exports generate independently without shifting layout. Printing forces crisp
                black-on-white output even when Dark Mode is enabled.
              </p>
            </div>
          </>
        ) : (
          <p className="text-sm leading-relaxed text-muted-foreground">
            Add at least one reading or lab report to generate doctor PDF summaries. Your Emergency
            QR card is ready below anytime.
          </p>
        )}

        <div className="flex flex-wrap items-center gap-2.5 border-t border-border/70 pt-4">
          <button
            type="button"
            className={cn(btnQuiet, "h-11")}
            onClick={() => {
              onOpenChange(false);
              onOpenEmergencyQr();
            }}
          >
            <QrCode {...ic} aria-hidden />
            Emergency QR
          </button>
          <button
            type="button"
            className={cn(btnQuiet, "h-11 no-print")}
            onClick={() => {
              onOpenChange(false);
              window.setTimeout(() => window.print(), 180);
            }}
          >
            <Printer {...ic} aria-hidden />
            Print view
          </button>
        </div>
      </div>
    </RefinedModal>
  );
}
