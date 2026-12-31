import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { useEffect, useMemo, useRef, useState } from "react";
import { AlertTriangle, Check, ChevronDown, Info } from "lucide-react";
import { medicationFieldErrors, medicationSchema, localDate, PATTERNS, type Medication } from "@/lib/health/medications";
import { SAFETY_DISCLAIMER, findDuplicateIngredients, medicationTimingCues } from "@/lib/health/safety";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { cn } from "@/lib/utils";
import { btnPrimary, btnQuiet, inputCls } from "./styles";

const ADVANCED_FIELDS = new Set(["stockCount", "unitsPerDose", "lowStockDays", "expiryDate", "mealOffsetMinutes"]);

export function MedicationEditor({
  initial,
  existingMedications = [],
  onSave,
  onCancel,
  busy = false,
  autoFocusName = false,
}: {
  initial?: Partial<Medication>;
  existingMedications?: readonly Medication[];
  onSave: (m: Medication) => void;
  onCancel: () => void;
  busy?: boolean;
  autoFocusName?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [dosage, setDosage] = useState(initial?.dosage ?? "");
  const [pattern, setPattern] = useState<Medication["dosePattern"]>(initial?.dosePattern ?? "OD");
  const [meal, setMeal] = useState<Medication["mealTiming"]>(initial?.mealTiming ?? "Anytime");
  const [times, setTimes] = useState((initial?.times ?? ["08:00"]).join(", "));
  const [duration, setDuration] = useState(initial?.durationDays ? String(initial.durationDays) : "");
  const [start, setStart] = useState(initial?.startDate ?? localDate());
  const [notes, setNotes] = useState(initial?.notes ?? "");
  // Optional automation fields: stock/refill tracking + meal-anchored triggers.
  const [showMore, setShowMore] = useState(
    Boolean(initial?.stockCount != null || initial?.expiryDate || initial?.mealAnchor || initial?.isPrn),
  );
  const [stockCount, setStockCount] = useState(initial?.stockCount != null ? String(initial.stockCount) : "");
  const [unitsPerDose, setUnitsPerDose] = useState(String(initial?.unitsPerDose ?? 1));
  const [lowStockDays, setLowStockDays] = useState(String(initial?.lowStockDays ?? 5));
  const [expiryDate, setExpiryDate] = useState(initial?.expiryDate ?? "");
  const [isPrn, setIsPrn] = useState(initial?.isPrn === true);
  const [mealAnchor, setMealAnchor] = useState<"" | "breakfast" | "lunch" | "dinner">(initial?.mealAnchor ?? "");
  const [mealOffset, setMealOffset] = useState(String(initial?.mealOffsetMinutes ?? 20));
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());
  const fieldRefs = useRef<Partial<Record<string, HTMLInputElement | null>>>({});

  useEffect(() => {
    if (autoFocusName) fieldRefs.current["name"]?.focus({ preventScroll: true });
  }, [autoFocusName]);

  const clearFieldError = (field: string) => {
    setFieldErrors((prev) => {
      if (!prev[field]) return prev;
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  // Assistive (non-blocking) duplicate active-ingredient warning & plain timing cues.
  const duplicateWarnings = useMemo(
    () => findDuplicateIngredients({ id, name, notes }, existingMedications),
    [id, name, notes, existingMedications],
  );
  const cues = useMemo(
    () => medicationTimingCues({ name, mealTiming: meal, notes }),
    [name, meal, notes],
  );

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const durationRaw = duration.trim();
    const parsedDuration = durationRaw === "" ? Number.NaN : Number(durationRaw);
    const parsed = medicationSchema.safeParse({
      id,
      name,
      dosage,
      dosePattern: pattern,
      mealTiming: meal,
      times: times
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      startDate: start,
      durationDays: parsedDuration,
      notes,
      paused: initial?.paused ?? false,
      sample: initial?.sample ?? false,
      stockCount: stockCount.trim() === "" ? null : Number(stockCount),
      unitsPerDose: unitsPerDose.trim() === "" ? 1 : Number(unitsPerDose),
      lowStockDays: lowStockDays.trim() === "" ? 5 : Number(lowStockDays),
      expiryDate: expiryDate.trim() === "" ? null : expiryDate.trim(),
      isPrn,
      mealAnchor: mealAnchor === "" ? null : mealAnchor,
      mealOffsetMinutes: mealOffset.trim() === "" ? 20 : Number(mealOffset),
    });
    if (!parsed.success) {
      const mapped = medicationFieldErrors(parsed.error);
      if (durationRaw === "") mapped["durationDays"] = "Duration in days is required.";
      setFieldErrors(mapped);
      const firstKey = ["name", "dosage", "times", "startDate", "durationDays", "stockCount", "unitsPerDose", "lowStockDays", "expiryDate", "mealOffsetMinutes", "notes"].find((k) => Boolean(mapped[k]));
      if (firstKey) {
        if (ADVANCED_FIELDS.has(firstKey)) setShowMore(true);
        requestAnimationFrame(() => fieldRefs.current[firstKey]?.focus());
      }
      return;
    }
    setFieldErrors({});
    onSave(parsed.data);
  };

  return (
    <form onSubmit={submit} noValidate className="grid min-w-0 gap-4">
      <p className="text-xs leading-relaxed text-muted-foreground">{SAFETY_DISCLAIMER}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">
          Medicine name
          <input
            ref={(el) => {
              fieldRefs.current["name"] = el;
            }}
            id={`med-name-${id}`}
            aria-invalid={fieldErrors["name"] ? true : undefined}
            aria-describedby={fieldErrors["name"] ? `med-name-err-${id}` : undefined}
            className={cn(inputCls, fieldErrors["name"] && "border-zone-danger focus:border-zone-danger")}
            value={name}
            maxLength={80}
            onChange={(e) => {
              setName(e.target.value);
              clearFieldError("name");
            }}
            placeholder="e.g. Metformin or Dolo 650"
          />
          {fieldErrors["name"] && (
            <span id={`med-name-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
              {fieldErrors["name"]}
            </span>
          )}
        </label>
        <label className="grid gap-1.5 text-sm">
          Dosage / strength
          <input
            ref={(el) => {
              fieldRefs.current["dosage"] = el;
            }}
            id={`med-dosage-${id}`}
            aria-invalid={fieldErrors["dosage"] ? true : undefined}
            aria-describedby={fieldErrors["dosage"] ? `med-dosage-err-${id}` : undefined}
            className={cn(inputCls, fieldErrors["dosage"] && "border-zone-danger focus:border-zone-danger")}
            value={dosage}
            maxLength={60}
            placeholder="500 mg · 1 tablet"
            onChange={(e) => {
              setDosage(e.target.value);
              clearFieldError("dosage");
            }}
          />
          {fieldErrors["dosage"] && (
            <span id={`med-dosage-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
              {fieldErrors["dosage"]}
            </span>
          )}
        </label>
      </div>

      {duplicateWarnings.length > 0 && (
        <div
          role="status"
          data-duplicate-warning
          className="flex items-start gap-2.5 rounded-xl border border-zone-borderline/40 bg-zone-borderline-tint px-3.5 py-2.5 text-xs leading-relaxed text-foreground"
        >
          <AlertTriangle size={15} strokeWidth={1.85} className="mt-0.5 shrink-0 text-zone-borderline" />
          <div className="min-w-0 space-y-1">
            <div className="font-semibold text-zone-borderline">
              Non-blocking overlap notice (active ingredient)
            </div>
            {duplicateWarnings.map((w) => (
              <p key={w.ingredientKey} className="break-words [overflow-wrap:anywhere]">{w.message}</p>
            ))}
          </div>
        </div>
      )}

      <div>
        <p className="mb-2 text-sm">Prescription pattern</p>
        <div className="momentum-strip no-scrollbar max-w-full overflow-x-auto pb-0.5">
          <SquashToggle
            size="sm"
            label="Prescription pattern"
            value={pattern}
            onChange={(next) => {
              setPattern(next);
              setTimes(PATTERNS[next].join(", "));
            }}
            options={(Object.keys(PATTERNS) as Medication["dosePattern"][]).map((p) => ({
              value: p,
              label: p,
            }))}
          />
        </div>
      </div>

      <Select value={meal} onValueChange={(v) => setMeal(v as Medication["mealTiming"])}>
        <SelectTrigger aria-label="Meal timing" className="h-11 rounded-2xl">
          <SelectValue />
        </SelectTrigger>
        <SelectContent>
          {["Before meal", "After meal", "Anytime"].map((m) => (
            <SelectItem key={m} value={m}>
              {m}
            </SelectItem>
          ))}
        </SelectContent>
      </Select>

      {cues.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 text-[11.5px] text-muted-foreground">
          <Info size={13} strokeWidth={1.75} className="shrink-0 text-primary" />
          {cues.map((cue) => (
            <span
              key={cue.id}
              title={cue.detail}
              className="rounded-full border border-border/70 bg-secondary/60 px-2.5 py-0.5 font-medium text-foreground/85"
            >
              {cue.short}
            </span>
          ))}
        </div>
      )}

      <label className="grid gap-1.5 text-sm">
        Reminder times (fallback clock times)
        <input
          ref={(el) => {
            fieldRefs.current["times"] = el;
          }}
          aria-label="Reminder times"
          aria-invalid={fieldErrors["times"] ? true : undefined}
          aria-describedby={fieldErrors["times"] ? `med-times-err-${id}` : `med-times-hint-${id}`}
          className={cn(inputCls, fieldErrors["times"] && "border-zone-danger focus:border-zone-danger")}
          value={times}
          onChange={(e) => {
            setTimes(e.target.value);
            clearFieldError("times");
          }}
          placeholder="08:00, 20:00"
        />
        {fieldErrors["times"] ? (
          <span id={`med-times-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
            {fieldErrors["times"]}
          </span>
        ) : (
          <span id={`med-times-hint-${id}`} className="text-xs text-muted-foreground">
            24-hour times, separated by commas · up to 4 per day
          </span>
        )}
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">
          Start date
          <input
            ref={(el) => {
              fieldRefs.current["startDate"] = el;
            }}
            type="date"
            aria-invalid={fieldErrors["startDate"] ? true : undefined}
            aria-describedby={fieldErrors["startDate"] ? `med-start-err-${id}` : undefined}
            className={cn(inputCls, fieldErrors["startDate"] && "border-zone-danger focus:border-zone-danger")}
            value={start}
            onChange={(e) => {
              setStart(e.target.value);
              clearFieldError("startDate");
            }}
          />
          {fieldErrors["startDate"] && (
            <span id={`med-start-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
              {fieldErrors["startDate"]}
            </span>
          )}
        </label>
        <label className="grid gap-1.5 text-sm">
          Duration in days
          <input
            ref={(el) => {
              fieldRefs.current["durationDays"] = el;
            }}
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            step={1}
            aria-invalid={fieldErrors["durationDays"] ? true : undefined}
            aria-describedby={fieldErrors["durationDays"] ? `med-duration-err-${id}` : undefined}
            className={cn(inputCls, fieldErrors["durationDays"] && "border-zone-danger focus:border-zone-danger")}
            value={duration}
            onChange={(e) => {
              setDuration(e.target.value);
              clearFieldError("durationDays");
            }}
          />
          {fieldErrors["durationDays"] && (
            <span id={`med-duration-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
              {fieldErrors["durationDays"]}
            </span>
          )}
        </label>
      </div>

      {/* Collapsible automation settings: stock/refill tracking + meal-anchored trigger */}
      <div className="rounded-2xl border border-border/75 bg-secondary/35 p-3">
        <button
          type="button"
          aria-expanded={showMore}
          onClick={() => setShowMore((v) => !v)}
          className="flex min-h-9 w-full items-center justify-between gap-2 text-left text-xs font-semibold text-foreground max-md:min-h-11"
        >
          <span>Stock tracking, expiry &amp; meal-anchor trigger (optional)</span>
          <ChevronDown
            aria-hidden
            size={15}
            className={`transition-transform duration-200 motion-reduce:transition-none ${showMore ? "rotate-180" : ""}`}
          />
        </button>

        {showMore && (
          <div className="mt-3 grid gap-3 border-t border-border/60 pt-3">
            <div className="grid gap-3 sm:grid-cols-3">
              <label className="grid gap-1 text-xs text-muted-foreground">
                Tablets left
                <input
                  ref={(el) => {
                    fieldRefs.current["stockCount"] = el;
                  }}
                  type="number"
                  inputMode="decimal"
                  min={0}
                  max={5000}
                  step="0.5"
                  aria-invalid={fieldErrors["stockCount"] ? true : undefined}
                  aria-describedby={fieldErrors["stockCount"] ? `med-stock-err-${id}` : undefined}
                  className={cn(inputCls, fieldErrors["stockCount"] && "border-zone-danger focus:border-zone-danger")}
                  value={stockCount}
                  onChange={(e) => {
                    setStockCount(e.target.value);
                    clearFieldError("stockCount");
                  }}
                  placeholder="e.g. 30"
                />
                {fieldErrors["stockCount"] && (
                  <span id={`med-stock-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
                    {fieldErrors["stockCount"]}
                  </span>
                )}
              </label>
              <label className="grid gap-1 text-xs text-muted-foreground">
                Units per dose
                <input
                  ref={(el) => {
                    fieldRefs.current["unitsPerDose"] = el;
                  }}
                  type="number"
                  inputMode="decimal"
                  min={0.25}
                  max={20}
                  step="0.25"
                  aria-invalid={fieldErrors["unitsPerDose"] ? true : undefined}
                  aria-describedby={fieldErrors["unitsPerDose"] ? `med-units-err-${id}` : undefined}
                  className={cn(inputCls, fieldErrors["unitsPerDose"] && "border-zone-danger focus:border-zone-danger")}
                  value={unitsPerDose}
                  onChange={(e) => {
                    setUnitsPerDose(e.target.value);
                    clearFieldError("unitsPerDose");
                  }}
                />
                {fieldErrors["unitsPerDose"] && (
                  <span id={`med-units-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
                    {fieldErrors["unitsPerDose"]}
                  </span>
                )}
              </label>
              <label className="grid gap-1 text-xs text-muted-foreground">
                Low-stock alert (days)
                <input
                  ref={(el) => {
                    fieldRefs.current["lowStockDays"] = el;
                  }}
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={30}
                  step={1}
                  aria-invalid={fieldErrors["lowStockDays"] ? true : undefined}
                  aria-describedby={fieldErrors["lowStockDays"] ? `med-lowstock-err-${id}` : undefined}
                  className={cn(inputCls, fieldErrors["lowStockDays"] && "border-zone-danger focus:border-zone-danger")}
                  value={lowStockDays}
                  onChange={(e) => {
                    setLowStockDays(e.target.value);
                    clearFieldError("lowStockDays");
                  }}
                />
                {fieldErrors["lowStockDays"] && (
                  <span id={`med-lowstock-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
                    {fieldErrors["lowStockDays"]}
                  </span>
                )}
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <label className="grid gap-1 text-xs text-muted-foreground">
                Batch expiry date (optional)
                <input
                  ref={(el) => {
                    fieldRefs.current["expiryDate"] = el;
                  }}
                  type="date"
                  aria-invalid={fieldErrors["expiryDate"] ? true : undefined}
                  aria-describedby={fieldErrors["expiryDate"] ? `med-expiry-err-${id}` : undefined}
                  className={cn(inputCls, fieldErrors["expiryDate"] && "border-zone-danger focus:border-zone-danger")}
                  value={expiryDate}
                  onChange={(e) => {
                    setExpiryDate(e.target.value);
                    clearFieldError("expiryDate");
                  }}
                />
                {fieldErrors["expiryDate"] && (
                  <span id={`med-expiry-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
                    {fieldErrors["expiryDate"]}
                  </span>
                )}
              </label>
              <label
                htmlFor={`med-prn-${id}`}
                className="flex min-h-11 cursor-pointer items-center gap-2.5 self-end rounded-xl bg-card px-3 py-2 text-xs text-foreground"
              >
                <CheckboxPrimitive.Root
                  id={`med-prn-${id}`}
                  checked={isPrn}
                  onCheckedChange={(v) => setIsPrn(v === true)}
                  className="grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] border-primary/40 bg-card outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
                >
                  <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
                    <Check size={12} strokeWidth={2.75} />
                  </CheckboxPrimitive.Indicator>
                </CheckboxPrimitive.Root>
                <span>As needed (PRN) — skip run-out date &amp; drift</span>
              </label>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="grid gap-1 text-xs text-muted-foreground">
                <span id={`med-anchor-label-${id}`}>Anchor to meal log (Calorie Counter)</span>
                <Select
                  value={mealAnchor || "none"}
                  onValueChange={(v) =>
                    setMealAnchor(v === "none" ? "" : (v as "breakfast" | "lunch" | "dinner"))
                  }
                >
                  <SelectTrigger aria-labelledby={`med-anchor-label-${id}`} className="h-11 rounded-2xl bg-card text-foreground">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="none">None (fixed clock time)</SelectItem>
                    <SelectItem value="breakfast">After breakfast</SelectItem>
                    <SelectItem value="lunch">After lunch</SelectItem>
                    <SelectItem value="dinner">After dinner</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <label className="grid gap-1 text-xs text-muted-foreground">
                Delay after meal (minutes)
                <input
                  ref={(el) => {
                    fieldRefs.current["mealOffsetMinutes"] = el;
                  }}
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={120}
                  step={1}
                  disabled={!mealAnchor}
                  aria-invalid={fieldErrors["mealOffsetMinutes"] ? true : undefined}
                  aria-describedby={fieldErrors["mealOffsetMinutes"] ? `med-offset-err-${id}` : undefined}
                  className={cn(inputCls, fieldErrors["mealOffsetMinutes"] && "border-zone-danger focus:border-zone-danger")}
                  value={mealOffset}
                  onChange={(e) => {
                    setMealOffset(e.target.value);
                    clearFieldError("mealOffsetMinutes");
                  }}
                />
                {fieldErrors["mealOffsetMinutes"] && (
                  <span id={`med-offset-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
                    {fieldErrors["mealOffsetMinutes"]}
                  </span>
                )}
              </label>
            </div>
          </div>
        )}
      </div>

      <label className="grid gap-1.5 text-sm">
        Notes
        <input
          ref={(el) => {
            fieldRefs.current["notes"] = el;
          }}
          aria-invalid={fieldErrors["notes"] ? true : undefined}
          aria-describedby={fieldErrors["notes"] ? `med-notes-err-${id}` : undefined}
          className={cn(inputCls, fieldErrors["notes"] && "border-zone-danger focus:border-zone-danger")}
          value={notes}
          maxLength={300}
          onChange={(e) => {
            setNotes(e.target.value);
            clearFieldError("notes");
          }}
        />
        {fieldErrors["notes"] && (
          <span id={`med-notes-err-${id}`} role="alert" className="text-xs font-medium text-zone-danger">
            {fieldErrors["notes"]}
          </span>
        )}
      </label>

      <p role="alert" className={fieldErrors["form"] ? "text-sm text-zone-danger" : "sr-only"}>
        {fieldErrors["form"] ?? ""}
      </p>

      <div className="flex flex-wrap gap-2">
        <button type="submit" className={btnPrimary} disabled={busy}>
          {busy ? "Saving..." : "Confirm & Save"}
        </button>
        <button type="button" className={btnQuiet} onClick={onCancel}>
          Cancel
        </button>
      </div>
    </form>
  );
}
