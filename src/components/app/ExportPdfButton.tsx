import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { getRecentCalorieLogs } from "@/lib/calories.functions";
import { analyzeDietGaps, rollingAverageNutrients } from "@/lib/health/calories";
import { localDate, scheduledOn } from "@/lib/health/medications";
import { useCare } from "@/lib/health/care-store";
import { format } from "date-fns";
import { Check, FileDown } from "lucide-react";
import { toast } from "sonner";
import { ProgressButton } from "@/components/craft/ProgressButton";
import { useHealth } from "@/lib/health/store";
import { cn } from "@/lib/utils";
import { ic } from "./styles";

function ExportOption({
  id,
  checked,
  onCheckedChange,
  label,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (checked: boolean) => void;
  label: string;
}) {
  return (
    <label
      htmlFor={id}
      className={cn(
        "flex min-h-11 cursor-pointer items-center gap-2.5 rounded-xl border-0 px-3 py-2 text-[13.5px] font-medium leading-snug text-foreground transition-colors md:min-h-10 md:border",
        checked
          ? "bg-accent/75 md:border-primary/45 md:bg-accent/70 dark:bg-accent/55"
          : "bg-secondary/60 hover:bg-secondary/80 dark:bg-white/[0.05] md:border-border/80 md:bg-card/85 md:hover:border-primary/35 dark:md:bg-card/80",
      )}
    >
      <CheckboxPrimitive.Root
        id={id}
        checked={checked}
        onCheckedChange={(v) => onCheckedChange(v === true)}
        className={cn(
          "grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card",
          checked
            ? "border-primary bg-primary text-primary-foreground"
            : "border-[#394988]/35 bg-card hover:border-primary/70 dark:border-slate-500 dark:hover:border-[#AED5F5]/70",
        )}
      >
        <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
          <Check size={12} strokeWidth={2.75} />
        </CheckboxPrimitive.Indicator>
      </CheckboxPrimitive.Root>
      <span className="font-brand text-[13.5px] font-medium tracking-[-0.01em]">{label}</span>
    </label>
  );
}

export function ExportPdfCheckboxes({
  includeCare,
  onIncludeCareChange,
  includeNutrition,
  onIncludeNutritionChange,
  className,
}: {
  includeCare: boolean;
  onIncludeCareChange: (checked: boolean) => void;
  includeNutrition: boolean;
  onIncludeNutritionChange: (checked: boolean) => void;
  className?: string;
}) {
  return (
    <div className={cn("grid gap-1.5", className)}>
      <ExportOption
        id="pdf-include-care"
        checked={includeCare}
        onCheckedChange={onIncludeCareChange}
        label="Include medicines and adherence"
      />
      <ExportOption
        id="pdf-include-nutrition"
        checked={includeNutrition}
        onCheckedChange={onIncludeNutritionChange}
        label="Include nutrition summary and nutrient gaps"
      />
    </div>
  );
}

export function ExportPdfButton({
  className,
  label = "Export 30-Day Doctor PDF",
  includeCare: controlledCare,
  includeNutrition: controlledNutrition,
  hideCheckboxes = false,
}: {
  className?: string;
  label?: string;
  includeCare?: boolean;
  includeNutrition?: boolean;
  hideCheckboxes?: boolean;
}) {
  const { entries, profile, account } = useHealth();
  const care = useCare();
  const fetchCalories = useServerFn(getRecentCalorieLogs);
  const [localCare, setLocalCare] = useState(false);
  const [localNutrition, setLocalNutrition] = useState(false);
  const includeCare = controlledCare ?? localCare;
  const includeNutrition = controlledNutrition ?? localNutrition;

  const button = (
    <ProgressButton
      {...(className ? { className } : {})}
      label={label}
      doneLabel="Summary downloaded"
      icon={<FileDown {...ic} />}
      onRun={async (setProgress) => {
        const { buildDoctorPdf, downloadBlob } = await import("@/lib/health/pdf");
        if (includeCare && !care.data) throw new Error("Pill schedules are not loaded yet.");
        let nutrition:
          | {
              loggedDays: number;
              average: import("@/lib/health/calories").Nutrients;
              gaps: import("@/lib/health/calories").NutrientGap[];
            }
          | undefined;
        if (includeNutrition) {
          const cal = await fetchCalories();
          if (!cal.ok) throw new Error("Calorie logs could not be loaded.");
          const week = rollingAverageNutrients(cal.logs, localDate(), 7);
          nutrition = {
            loggedDays: week.loggedDays,
            average: week.average,
            gaps: analyzeDietGaps(week.average, account.sex ?? profile.sex, account.diet),
          };
        }
        const week = care.data?.summary.reduce(
          (a, d) => ({ taken: a.taken + d.taken, total: a.total + d.total }),
          { taken: 0, total: 0 },
        );
        const blob = await buildDoctorPdf(
          entries,
          profile,
          setProgress,
          includeCare && care.data && week
            ? {
                ...week,
                medications: care.data.medications.filter((m) => scheduledOn(m, care.date)),
              }
            : undefined,
          nutrition,
        );
        downloadBlob(blob, `ArogyaSync-30-day-summary-${format(new Date(), "yyyy-MM-dd")}.pdf`);
      }}
      onError={() => toast.error("The summary could not be created. Please try again.")}
    />
  );

  if (hideCheckboxes) return button;

  return (
    <div className="grid gap-2">
      <ExportPdfCheckboxes
        includeCare={includeCare}
        onIncludeCareChange={setLocalCare}
        includeNutrition={includeNutrition}
        onIncludeNutritionChange={setLocalNutrition}
      />
      {button}
    </div>
  );
}
