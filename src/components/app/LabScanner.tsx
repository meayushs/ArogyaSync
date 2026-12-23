import { Camera, FileText, ScanLine, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bone, Handoff } from "@/components/craft/Handoff";
import { ProgressButton } from "@/components/craft/ProgressButton";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { SAMPLE_LAB_TEXT, parseLabText, type ParsedLab } from "@/lib/health/lab-parser";
import { newId, useHealth } from "@/lib/health/store";
import type { DocEntry, LabMetric, MetricKey } from "@/lib/health/types";
import { METRICS, METRIC_ORDER, systolicZone } from "@/lib/health/zones";
import { cn } from "@/lib/utils";
import { zoneText } from "./ZoneBadge";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

type FieldKey = "systolic" | "diastolic" | MetricKey;
type Source = { type: "sample" } | { type: "file"; file: File; url: string };
type Phase = "empty" | "loading" | "ready";

const FIELDS: { key: FieldKey; label: string; unit: string }[] = [
  { key: "systolic", label: "BP systolic", unit: "mmHg" },
  { key: "diastolic", label: "BP diastolic", unit: "mmHg" },
  ...METRIC_ORDER.map((key) => ({ key, label: METRICS[key].label, unit: METRICS[key].unit })),
];

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function LabScanner() {
  const { addEntry } = useHealth();
  const [source, setSource] = useState<Source | null>(null);
  const [phase, setPhase] = useState<Phase>("empty");
  const [values, setValues] = useState<Partial<Record<FieldKey, string>>>({});
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<DocEntry["kind"]>("lab");
  const [dragging, setDragging] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (source?.type === "file") URL.revokeObjectURL(source.url);
    },
    [source],
  );

  const pick = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("Please choose a photo or image of the report (JPG or PNG).");
      return;
    }
    setSource({ type: "file", file, url: URL.createObjectURL(file) });
    setPhase("empty");
    setValues({});
    setTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 60));
  };

  const clear = () => {
    setSource(null);
    setPhase("empty");
    setValues({});
    setTitle("");
  };

  const apply = (parsed: ParsedLab) => {
    const next: Partial<Record<FieldKey, string>> = {};
    if (parsed.systolic !== undefined) next.systolic = String(parsed.systolic);
    if (parsed.diastolic !== undefined) next.diastolic = String(parsed.diastolic);
    for (const m of parsed.metrics) next[m.key] = String(m.value);
    setValues(next);
    setPhase("ready");
    if (!Object.keys(next).length) {
      toast("No values could be read from this image", { description: "You can type them into the fields by hand." });
    }
  };

  const extract = async (setProgress: (pct: number) => void) => {
    if (!source) return;
    setPhase("loading");
    try {
      if (source.type === "sample") {
        for (const pct of [12, 31, 48, 67, 84, 96]) {
          setProgress(pct);
          await pause(230);
        }
        apply(parseLabText(SAMPLE_LAB_TEXT));
        return;
      }
      setProgress(4);
      const { recognize } = await import("tesseract.js");
      const result = await recognize(source.file, "eng", {
        logger: (m: { status: string; progress: number }) => {
          setProgress(m.status === "recognizing text" ? 20 + m.progress * 78 : Math.min(18, 4 + m.progress * 14));
        },
      });
      apply(parseLabText(result.data.text));
    } catch (error) {
      setPhase("empty");
      throw error;
    }
  };

  const save = () => {
    const number = (key: FieldKey) => {
      const raw = values[key];
      const n = raw === undefined || raw.trim() === "" ? NaN : Number(raw);
      return Number.isFinite(n) ? n : undefined;
    };
    const metrics: LabMetric[] = METRIC_ORDER.flatMap((key) => {
      const value = number(key);
      return value !== undefined ? [{ key, value }] : [];
    });
    const systolic = number("systolic");
    const diastolic = number("diastolic");
    if (!metrics.length && systolic === undefined) {
      toast.error("Add at least one value before saving.");
      return;
    }
    addEntry({
      id: newId(),
      kind,
      at: new Date().toISOString(),
      title: title.trim() || (kind === "lab" ? "Lab report" : "Prescription"),
      source: source?.type === "sample" ? "Niramay Diagnostics, Pune (sample)" : "Scanned on this device",
      metrics,
      ...(systolic !== undefined ? { systolic } : {}),
      ...(diastolic !== undefined ? { diastolic } : {}),
    });
    toast("Report saved", { description: "It now appears in your history and in KayaSaiyam AI." });
    clear();
  };

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
      <div className="grid content-start gap-4">
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragging(true);
          }}
          onDragLeave={() => setDragging(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragging(false);
            pick(e.dataTransfer.files[0]);
          }}
          className={cn(
            "relative grid h-72 place-items-center overflow-hidden rounded-xl border border-dashed bg-background transition-colors",
            dragging && "border-primary bg-zone-normal-tint",
          )}
        >
          {!source && (
            <div className="grid justify-items-center gap-3 px-6 text-center">
              <ScanLine size={28} strokeWidth={1.5} className="text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Drop a photo of a lab report or prescription here.
                <br />
                It is read on this device and never uploaded.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" className={btnQuiet} onClick={() => fileInput.current?.click()}>
                  <Upload {...ic} />
                  Choose image
                </button>
                <button type="button" className={btnQuiet} onClick={() => cameraInput.current?.click()}>
                  <Camera {...ic} />
                  Use camera
                </button>
              </div>
            </div>
          )}
          {source?.type === "file" && <img src={source.url} alt="Uploaded report preview" className="h-full w-full object-contain" />}
          {source?.type === "sample" && (
            <pre className="num h-full w-full overflow-auto bg-card p-4 text-[9.5px] leading-[1.55] text-foreground/80" aria-label="Sample lab report">
              {SAMPLE_LAB_TEXT}
            </pre>
          )}
          {source && (
            <button type="button" aria-label="Remove report" onClick={clear} className="absolute right-2 top-2 grid size-8 place-items-center rounded-full border bg-card text-muted-foreground hover:text-foreground">
              <X size={14} strokeWidth={1.5} />
            </button>
          )}
          <input ref={fileInput} type="file" accept="image/*" className="sr-only" aria-label="Choose report image" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Take a photo of the report" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>

        <ProgressButton
          label="Extract Lab Report"
          doneLabel="Values extracted"
          icon={<ScanLine {...ic} />}
          disabled={!source}
          onRun={extract}
          onError={() => toast.error("The report could not be read. Try a sharper, well-lit photo.")}
        />
        <button
          type="button"
          className={btnQuiet}
          onClick={() => {
            setSource({ type: "sample" });
            setPhase("empty");
            setValues({});
            setTitle("Diabetes, lipid and kidney profile");
          }}
        >
          <FileText {...ic} />
          Load Sample Indian Lab Report
        </button>
      </div>

      <div className="grid content-start gap-5">
        <div className="flex items-center justify-between gap-3">
          <div>
            <div className="text-sm font-medium">Extracted values</div>
            <p className="text-xs text-muted-foreground">
              {phase === "ready" ? "Check each value against the report and correct it if needed." : phase === "loading" ? "Reading the report." : "Values appear here after extraction."}
            </p>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-4 sm:grid-cols-3">
          {FIELDS.map((field) => {
            const raw = values[field.key] ?? "";
            const n = raw === "" ? NaN : Number(raw);
            const zone = !Number.isFinite(n) ? null : field.key === "systolic" ? systolicZone(n) : field.key === "diastolic" ? null : METRICS[field.key].zone(n);
            return (
              <div key={field.key} className="grid gap-1.5">
                <label htmlFor={`lab-${field.key}`} className="truncate text-xs text-muted-foreground">
                  {field.label}
                </label>
                <Handoff loading={phase === "loading"} skeleton={<Bone className="h-11 rounded-[10px]" />}>
                  <div className="relative">
                    <input
                      id={`lab-${field.key}`}
                      inputMode="decimal"
                      disabled={phase !== "ready"}
                      value={raw}
                      placeholder="–"
                      onChange={(e) => setValues((v) => ({ ...v, [field.key]: e.target.value.replace(/[^\d.]/g, "").slice(0, 6) }))}
                      className={cn(inputCls, "num pr-14", zone && zone !== "normal" && zoneText(zone))}
                    />
                    <span className="num pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[10px] text-muted-foreground">{field.unit}</span>
                  </div>
                </Handoff>
              </div>
            );
          })}
        </div>

        <div className="grid gap-3 border-t pt-5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:items-end">
          <div className="grid gap-1.5">
            <label htmlFor="lab-title" className="text-xs text-muted-foreground">
              Name this record
            </label>
            <input id="lab-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} disabled={phase !== "ready"} placeholder="Quarterly sugar profile" className={inputCls} />
          </div>
          <SquashToggle
            size="sm"
            label="Record type"
            value={kind}
            onChange={setKind}
            options={[
              { value: "lab", label: "Lab report" },
              { value: "prescription", label: "Prescription" },
            ]}
            className="h-11 items-center self-end"
          />
          <button type="button" className={btnPrimary} disabled={phase !== "ready"} onClick={save}>
            Save to history
          </button>
        </div>
      </div>
    </div>
  );
}
