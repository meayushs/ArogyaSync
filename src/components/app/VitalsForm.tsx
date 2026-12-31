import { Moon, Sunrise } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { TactileRadio } from "@/components/craft/TactileRadio";
import { TactileSlider } from "@/components/craft/TactileSlider";
import { INTEGER_VITAL_KEYS, sanitizeSpo2Input } from "@/lib/health/edit";
import { newId, useHealth } from "@/lib/health/store";
import type { GlucoseType, VitalsEntry } from "@/lib/health/types";
import { METRICS, bpZone, glucoseZone, heartRateZone } from "@/lib/health/zones";
import { ZoneBadge } from "./ZoneBadge";
import { btnPrimary, inputCls } from "./styles";

const num = (s: string) => (s.trim() === "" ? undefined : Number(s));
const inRange = (v: number | undefined, min: number, max: number) => v === undefined || (Number.isFinite(v) && v >= min && v <= max);

/** Returns the first problem with a manual reading, or null when it can be saved. */
export function validateVitals(v: { systolic?: number | undefined; diastolic?: number | undefined; glucose?: number | undefined; heartRate?: number | undefined; spo2?: number | undefined; bmi?: number | undefined }): string | null {
  if (v.systolic === undefined && v.diastolic === undefined && v.glucose === undefined && v.heartRate === undefined && v.spo2 === undefined && v.bmi === undefined) {
    return "Enter at least one reading.";
  }
  if ((v.systolic === undefined) !== (v.diastolic === undefined)) return "Enter both systolic and diastolic pressure.";
  if (!inRange(v.systolic, 60, 260)) return "Systolic should be between 60 and 260 mmHg.";
  if (v.systolic !== undefined && !Number.isInteger(v.systolic)) return "Enter a whole number for systolic blood pressure.";
  if (!inRange(v.diastolic, 30, 160)) return "Diastolic should be between 30 and 160 mmHg.";
  if (v.diastolic !== undefined && !Number.isInteger(v.diastolic)) return "Enter a whole number for diastolic blood pressure.";
  if (v.systolic !== undefined && v.diastolic !== undefined && v.diastolic >= v.systolic) return "Diastolic should be lower than systolic.";
  if (!inRange(v.glucose, 20, 600)) return "Glucose should be between 20 and 600 mg/dL.";
  if (!inRange(v.heartRate, 30, 220)) return "Heart rate should be between 30 and 220 bpm.";
  if (v.heartRate !== undefined && !Number.isInteger(v.heartRate)) return "Enter a whole number for heart rate.";
  if (!inRange(v.spo2, 50, 100)) return "SpO2 should be between 50 and 100 percent.";
  if (v.spo2 !== undefined && !Number.isInteger(v.spo2)) return "Enter a whole number for SpO2.";
  if (!inRange(v.bmi, 10, 70)) return "BMI should be between 10 and 70.";
  return null;
}

export function VitalsForm() {
  const { addEntry } = useHealth();
  const [systolic, setSystolic] = useState("");
  const [diastolic, setDiastolic] = useState("");
  const [glucose, setGlucose] = useState("");
  const [glucoseType, setGlucoseType] = useState<GlucoseType>("fasting");
  const [heartRate, setHeartRate] = useState("");
  const [spo2, setSpo2] = useState("");
  const [bmi, setBmi] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const s = num(systolic);
  const d = num(diastolic);
  const g = num(glucose);
  const h = num(heartRate);
  const o = num(spo2);
  const b = num(bmi);

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    const values = { systolic: s, diastolic: num(diastolic), glucose: g, heartRate: h, spo2: o, bmi: b };
    const problem = validateVitals(values);
    setError(problem);
    if (problem) return;
    const entry: VitalsEntry = {
      id: newId(),
      kind: "vitals",
      at: new Date().toISOString(),
      ...(values.systolic !== undefined ? { systolic: values.systolic } : {}),
      ...(values.diastolic !== undefined ? { diastolic: values.diastolic } : {}),
      ...(values.glucose !== undefined ? { glucose: values.glucose, glucoseType } : {}),
      ...(values.heartRate !== undefined ? { heartRate: values.heartRate } : {}),
      ...(values.spo2 !== undefined ? { spo2: values.spo2 } : {}),
      ...(values.bmi !== undefined ? { bmi: values.bmi } : {}),
      ...(note.trim() ? { note: note.trim().slice(0, 160) } : {}),
    };
    addEntry(entry);
    toast("Reading saved", { description: "It now appears in your history and trends." });
    setSystolic("");
    setDiastolic("");
    setGlucose("");
    setHeartRate("");
    setSpo2("");
    setBmi("");
    setNote("");
  };

  return (
    <form onSubmit={submit} noValidate className="grid gap-7">
      <fieldset className="grid gap-3">
        <legend className="mb-3 flex w-full items-center justify-between gap-3">
          <span className="text-sm font-medium">Blood pressure</span>
          <span className="h-6">{s !== undefined && s >= 60 && s <= 260 && <ZoneBadge zone={bpZone(s, d !== undefined && d >= 30 && d <= 160 ? d : undefined)} />}</span>
        </legend>
        <div className="grid grid-cols-2 gap-3">
          <Field id="sys" label="Systolic" unit="mmHg" value={systolic} onChange={setSystolic} placeholder="120" min={60} max={260} />
          <Field id="dia" label="Diastolic" unit="mmHg" value={diastolic} onChange={setDiastolic} placeholder="80" min={30} max={160} />
        </div>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-3 w-full">
          <div className="flex w-full flex-wrap items-center justify-between gap-3">
            <span className="text-sm font-medium">Blood glucose</span>
            <span className="flex flex-wrap items-center gap-2">
              {g !== undefined && g >= 20 && g <= 600 && <ZoneBadge zone={glucoseZone(g, glucoseType)} />}
              <TactileRadio
                label="Glucose timing"
                value={glucoseType}
                onChange={setGlucoseType}
                options={[
                  { value: "fasting", label: "Fasting", icon: <Sunrise size={14} strokeWidth={1.5} /> },
                  { value: "post", label: "Post-Meal", icon: <Moon size={14} strokeWidth={1.5} /> },
                ]}
              />
            </span>
          </div>
        </legend>
        <div className="grid gap-3">
          <Field id="glu" label={glucoseType === "fasting" ? "Fasting glucose" : "2 hours after meal"} unit="mg/dL" value={glucose} onChange={setGlucose} placeholder="100" min={20} max={600} />
        </div>
      </fieldset>

      <fieldset className="grid gap-3">
        <legend className="mb-3 flex w-full flex-wrap items-center justify-between gap-3">
          <span className="text-sm font-medium">Heart, oxygen and body mass</span>
          <span className="flex h-6 items-center gap-2 max-sm:h-auto max-sm:min-h-6 max-sm:flex-wrap">
            {h !== undefined && h >= 30 && h <= 220 && heartRateZone(h) !== "normal" && <ZoneBadge zone={heartRateZone(h)} metric="heartRate" />}
            {o !== undefined && o >= 50 && o <= 100 && METRICS.spo2.zone(o) !== "normal" && <ZoneBadge zone={METRICS.spo2.zone(o)} metric="spo2" />}
            {b !== undefined && b >= 10 && b <= 70 && METRICS.bmi.zone(b) !== "normal" && <ZoneBadge zone={METRICS.bmi.zone(b)} />}
          </span>
        </legend>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
          <Field id="hr" label="Heart rate" unit="bpm" value={heartRate} onChange={setHeartRate} placeholder="72" min={30} max={220} />
          <Field
            id="spo2"
            label="SpO2"
            unit="%"
            value={spo2}
            onChange={(next) => setSpo2(sanitizeSpo2Input(next, spo2))}
            placeholder="98"
            min={50}
            max={100}
          />
          <Field id="bmi" label="BMI" unit="" value={bmi} onChange={setBmi} placeholder="23.5" min={10} max={70} step={0.1} />
        </div>
      </fieldset>

      <div className="grid gap-1.5">
        <label htmlFor="note" className="text-xs text-muted-foreground">
          Meal or activity note
        </label>
        <input id="note" value={note} onChange={(e) => setNote(e.target.value)} maxLength={160} placeholder="After evening walk, before dinner" className={inputCls} />
      </div>

      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <p role="alert" className="min-h-5 text-sm text-zone-danger">
          {error}
        </p>
        <button type="submit" className={`${btnPrimary} sm:w-44`}>
          Save reading
        </button>
      </div>
    </form>
  );
}

function Field({ id, label, unit, value, onChange, placeholder, min, max, step = 1 }: { id: string; label: string; unit: string; value: string; onChange: (v: string) => void; placeholder: string; min: number; max: number; step?: number }) {
  const typed = value.trim() === "" ? Number.NaN : Number(value);
  const unset = !Number.isFinite(typed);
  const integerOnly = id === "sys" || id === "dia" || id === "hr" || id === "spo2" || INTEGER_VITAL_KEYS.has(id);
  const nonInteger = integerOnly && !unset && !Number.isInteger(typed);
  return (
    <div className="grid gap-1.5">
      <label htmlFor={id} className="text-xs text-muted-foreground">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          inputMode={integerOnly ? "numeric" : "decimal"}
          step={integerOnly ? 1 : step}
          value={value}
          aria-invalid={nonInteger || undefined}
          aria-describedby={nonInteger ? `${id}-int-error` : undefined}
          onChange={(e) =>
            onChange(id === "spo2" ? e.target.value : e.target.value.replace(/[^\d.]/g, "").slice(0, 5))
          }
          placeholder={placeholder}
          className={`${inputCls} num h-12 pr-14 text-lg md:text-lg ${nonInteger ? "border-zone-danger focus:border-zone-danger" : ""}`}
        />
        <span className="num pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[11px] text-muted-foreground">{unit}</span>
      </div>
      {nonInteger && (
        <p id={`${id}-int-error`} role="alert" className="text-xs font-medium text-zone-danger">
          Enter a whole number
        </p>
      )}
      <TactileSlider
        label={`${label} slider`}
        value={unset ? Number(placeholder) : typed}
        unset={unset}
        min={min}
        max={max}
        step={step}
        valueText={unset ? "Not entered" : `${value} ${unit}`.trim()}
        onChange={(v) => onChange(String(step < 1 ? Math.round(v * 10) / 10 : v))}
      />
    </div>
  );
}

