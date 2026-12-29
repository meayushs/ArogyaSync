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
            : "border-primary/35 bg-card hover:border-primary/70 dark:border-muted-foreground/50 dark:hover:border-primary/70",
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

/** 1-click printable single-page 14-day Doctor Visit Summary PDF with verification QR code. */
export function DoctorVisit14DayButton({
  className,
  variant = "primary",
}: {
  className?: string;
  variant?: "primary" | "quiet";
}) {
  const { profile, account, isDemo } = useHealth();
  const care = useCare();
  const fetchCalories = useServerFn(getRecentCalorieLogs);
  const saveSnapshot = useServerFn(async (payload: Parameters<typeof import("@/lib/emergency.functions").createDoctorSnapshot>[0]) => {
    const mod = await import("@/lib/emergency.functions");
    return mod.createDoctorSnapshot(payload);
  });

  return (
    <ProgressButton
      {...(className ? { className } : {})}
      variant={variant}
      label="14-Day Doctor PDF"
      doneLabel="Doctor PDF ready"
      icon={<FileDown {...ic} />}
      onRun={async (setProgress) => {
        const [{ buildDoctorVisit14DayPdf, downloadBlob }, { dateShift, localDate: todayFn }, { sha256Hex, snapshotVerifyUrl }] =
          await Promise.all([
            import("@/lib/health/pdf"),
            import("@/lib/health/medications"),
            import("@/lib/health/emergency"),
          ]);
        const end = todayFn();
        const start = dateShift(end, -13);
        const meds = (care.data?.medications ?? []).filter((m) => !m.paused);
        const logs = care.data?.logs ?? [];
        const adherenceDays = Array.from({ length: 14 }, (_, i) => {
          const day = dateShift(end, i - 13);
          const planned = meds.flatMap((m) =>
            scheduledOn(m, day) ? m.times.map((time) => `${m.id}:${time}`) : [],
          );
          const taken = logs.filter((l) => l.date === day && l.status === "taken").length;
          const keys = new Set([
            ...planned,
            ...logs.filter((l) => l.date === day).map((l) => `${l.medicationId}:${l.time}`),
          ]);
          return { date: day, taken, total: keys.size };
        });

        let calLogs: import("@/lib/health/calories").CalorieLog[] = [];
        if (!isDemo) {
          try {
            const res = await fetchCalories();
            if (res.ok) calLogs = res.logs;
          } catch {
            // Gracefully export with 0 meal logs if offline.
          }
        }
        const recentMeals = calLogs.filter((l) => l.date >= start && l.date <= end);
        const byDay = new Map<string, { calories: number; protein: number; carbs: number; fat: number; mealCount: number }>();
        for (const m of recentMeals) {
          const cur = byDay.get(m.date) ?? { calories: 0, protein: 0, carbs: 0, fat: 0, mealCount: 0 };
          cur.calories += m.totals.calories;
          cur.protein += m.totals.protein;
          cur.carbs += m.totals.carbs;
          cur.fat += m.totals.fat;
          cur.mealCount += 1;
          byDay.set(m.date, cur);
        }
        const dayRows = [...byDay.entries()]
          .sort(([a], [b]) => b.localeCompare(a))
          .map(([date, v]) => ({ date, calories: v.calories, protein: v.protein, mealCount: v.mealCount }));
        const loggedDays = byDay.size;
        const sum = (fn: (v: { calories: number; protein: number; carbs: number; fat: number }) => number) =>
          [...byDay.values()].reduce((acc, v) => acc + fn(v), 0);

        const mealSummary = {
          loggedDays,
          totalMeals: recentMeals.length,
          avgCalories: loggedDays ? sum((v) => v.calories) / loggedDays : 0,
          avgProtein: loggedDays ? sum((v) => v.protein) / loggedDays : 0,
          avgCarbs: loggedDays ? sum((v) => v.carbs) / loggedDays : 0,
          avgFat: loggedDays ? sum((v) => v.fat) / loggedDays : 0,
          recentDays: dayRows,
        };

        const doseTaken = adherenceDays.reduce((a, d) => a + d.taken, 0);
        const doseTotal = adherenceDays.reduce((a, d) => a + d.total, 0);
        const digestPayload = JSON.stringify({
          start,
          end,
          medCount: meds.length,
          doseTaken,
          doseTotal,
          loggedDays,
          avgCalories: Math.round(mealSummary.avgCalories),
          allergyCount: account.allergies.length,
        });
        const digest = await sha256Hex(digestPayload);
        let verifyUrl: string | undefined;
        if (!isDemo && typeof navigator !== "undefined" && navigator.onLine) {
          try {
            const snap = await saveSnapshot({
              data: {
                periodStart: start,
                periodEnd: end,
                digest,
                summaryMeta: {
                  medCount: meds.length,
                  doseTaken,
                  doseTotal,
                  mealDays: loggedDays,
                  avgCalories: Math.round(mealSummary.avgCalories),
                  allergyCount: account.allergies.length,
                  generatedAt: new Date().toISOString(),
                },
              },
            });
            if (snap.ok) {
              verifyUrl = snapshotVerifyUrl(window.location.origin, snap.token);
            }
          } catch {
            // Keep PDF export working offline without blocking on snapshot upload.
          }
        }

        const blob = await buildDoctorVisit14DayPdf(
          {
            profile,
            allergies: account.allergies,
            conditions: account.conditions,
            medications: meds,
            adherenceDays,
            mealSummary,
            periodStart: start,
            periodEnd: end,
            ...(verifyUrl ? { verifyUrl } : {}),
            digest,
            isDemo,
          },
          setProgress,
        );
        downloadBlob(blob, `ArogyaSync-doctor-visit-14d-${end}.pdf`);
      }}
      onError={() => toast.error("Could not create the 14-day summary PDF. Try again.")}
    />
  );
}
