import { useMemo, useState } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { medicationSchema, localDate, PATTERNS, type Medication } from "@/lib/health/medications";
import { SAFETY_DISCLAIMER, findDuplicateIngredients, medicationTimingCues } from "@/lib/health/safety";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { btnPrimary, btnQuiet, inputCls } from "./styles";

export function MedicationEditor({
  initial,
  existingMedications = [],
  onSave,
  onCancel,
  busy = false,
}: {
  initial?: Partial<Medication>;
  existingMedications?: readonly Medication[];
  onSave: (m: Medication) => void;
  onCancel: () => void;
  busy?: boolean;
}) {
  const [name, setName] = useState(initial?.name ?? "");
  const [dosage, setDosage] = useState(initial?.dosage ?? "");
  const [pattern, setPattern] = useState<Medication["dosePattern"]>(initial?.dosePattern ?? "OD");
  const [meal, setMeal] = useState<Medication["mealTiming"]>(initial?.mealTiming ?? "Anytime");
  const [times, setTimes] = useState((initial?.times ?? ["08:00"]).join(", "));
  const [duration, setDuration] = useState(initial?.durationDays ? String(initial.durationDays) : "");
  const [start, setStart] = useState(initial?.startDate ?? localDate());
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [error, setError] = useState("");
  const [id] = useState(() => initial?.id ?? crypto.randomUUID());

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
      durationDays: Number(duration),
      notes,
      paused: initial?.paused ?? false,
      sample: initial?.sample ?? false,
    });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? "Check the schedule.");
      return;
    }
    setError("");
    onSave(parsed.data);
  };

  return (
    <form onSubmit={submit} className="grid min-w-0 gap-4">
      <p className="text-xs leading-relaxed text-muted-foreground">{SAFETY_DISCLAIMER}</p>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">
          Medicine name
          <input
            className={inputCls}
            value={name}
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            placeholder="e.g. Metformin or Dolo 650"
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          Dosage / strength
          <input
            className={inputCls}
            value={dosage}
            maxLength={60}
            placeholder="500 mg · 1 tablet"
            onChange={(e) => setDosage(e.target.value)}
          />
        </label>
      </div>

      {duplicateWarnings.length > 0 && (
        <div
          role="status"
          data-duplicate-warning
          className="flex items-start gap-2.5 rounded-xl border border-zone-borderline/40 bg-zone-borderline-tint px-3.5 py-2.5 text-xs leading-relaxed text-foreground"
        >
          <AlertTriangle size={15} strokeWidth={1.85} className="mt-0.5 shrink-0 text-zone-borderline" />
          <div className="space-y-1">
            <div className="font-semibold text-zone-borderline">
              Non-blocking overlap notice (active ingredient)
            </div>
            {duplicateWarnings.map((w) => (
              <p key={w.ingredientKey}>{w.message}</p>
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
        Reminder times
        <input
          aria-label="Reminder times"
          className={inputCls}
          value={times}
          onChange={(e) => setTimes(e.target.value)}
          placeholder="08:00, 20:00"
        />
        <span className="text-xs text-muted-foreground">
          24-hour times, separated by commas · up to 4 per day
        </span>
      </label>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="grid gap-1.5 text-sm">
          Start date
          <input
            type="date"
            className={inputCls}
            value={start}
            onChange={(e) => setStart(e.target.value)}
          />
        </label>
        <label className="grid gap-1.5 text-sm">
          Duration in days
          <input
            type="number"
            inputMode="numeric"
            min={1}
            max={365}
            className={inputCls}
            value={duration}
            onChange={(e) => setDuration(e.target.value)}
          />
        </label>
      </div>

      <label className="grid gap-1.5 text-sm">
        Notes
        <input
          className={inputCls}
          value={notes}
          maxLength={300}
          onChange={(e) => setNotes(e.target.value)}
        />
      </label>

      <p role="alert" className="text-sm text-zone-danger">
        {error}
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
