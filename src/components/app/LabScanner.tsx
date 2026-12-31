import { useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { Camera, Eye, FileText, PenLine, Plus, ScanLine, ShieldAlert, Upload, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Bone, Handoff } from "@/components/craft/Handoff";
import { ProgressButton } from "@/components/craft/ProgressButton";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { Stepper } from "@/components/craft/Stepper";
import { SquashToggle } from "@/components/craft/SquashToggle";
import { Select, SelectContent, SelectGroup, SelectItem, SelectLabel, SelectTrigger, SelectValue } from "@/components/ui/select";
import { saveLabSnapshot } from "@/lib/automation.functions";
import { GROQ_DISCLOSURE } from "@/lib/clinical-attribution";
import { INTEGER_VITAL_KEYS, sanitizeSpo2Input } from "@/lib/health/edit";
import { sha256Hex } from "@/lib/health/emergency";
import { SAMPLE_LAB_TEXT, parseLabText, type ParsedLab } from "@/lib/health/lab-parser";
import { FAILURE_TEXT } from "@/lib/health/kaya";
import { localDate } from "@/lib/health/medications";
import { UPLOAD_ACCEPT, fileProblem } from "@/lib/health/moderation";
import { matchMetricBoxes, type OcrBoundingBox, type OcrLine } from "@/lib/health/ocr-boxes";
import { storeReportAsset } from "@/lib/reports.functions";
import { newId, useHealth } from "@/lib/health/store";
import type { DocEntry, LabMetric, MetricKey, ReferenceBound, Sex, Zone } from "@/lib/health/types";
import { GROUPS, GROUP_METRICS, METRICS, diastolicZone, heartRateZone, systolicZone } from "@/lib/health/zones";
import { checkScanUpload } from "@/lib/scan.functions";
import { cn } from "@/lib/utils";
import { useCare } from "@/lib/health/care-store";
import type { Medication } from "@/lib/health/medications";
import { MedicationEditor } from "./MedicationEditor";
import { ZoneBadge, zoneText } from "./ZoneBadge";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

const VITAL_FIELDS = ["systolic", "diastolic", "heartRate"] as const;
type VitalField = (typeof VITAL_FIELDS)[number];
export type FieldKey = VitalField | MetricKey;
const isVitalField = (key: FieldKey): key is VitalField => (VITAL_FIELDS as readonly string[]).includes(key);
type Source = { type: "sample" } | { type: "manual" } | { type: "file"; file: File; url: string | null };
type Phase = "empty" | "loading" | "review";
interface Row {
  id: number;
  key: FieldKey;
  value: string;
}

const BP_FIELDS = {
  systolic: { label: "BP systolic", unit: "mmHg", range: "< 120/80", min: 60, max: 260, panel: "Core vitals" },
  diastolic: { label: "BP diastolic", unit: "mmHg", range: "< 80", min: 30, max: 160, panel: "Core vitals" },
  heartRate: { label: "Heart rate", unit: "bpm", range: "60–100", min: 30, max: 220, panel: "Core vitals" },
} as const;

function fieldInfo(key: FieldKey, sex: Sex | undefined, ocrRange?: ReferenceBound | null) {
  if (isVitalField(key)) return BP_FIELDS[key];
  const ref = METRICS[key];
  return { label: ref.label, unit: ref.unit, range: ref.targetFor(sex, ocrRange), min: ref.min, max: ref.max, panel: GROUPS.find((g) => g.key === ref.group)?.label ?? "" };
}

/** Status of one reviewed value: a band, or null when the number is missing or implausible. */
export function reviewStatus(key: FieldKey, raw: string, sex?: Sex, ocrRange?: ReferenceBound | null): Zone | "check" | "integer" | "plain" | null {
  if (raw.trim() === "") return null;
  const n = Number(raw);
  const { min, max } = fieldInfo(key, sex, ocrRange);
  if (!Number.isFinite(n) || n < min || n > max) return "check";
  if (INTEGER_VITAL_KEYS.has(key) && !Number.isInteger(n)) return "integer";
  if (key === "systolic") return systolicZone(n);
  if (key === "diastolic") return diastolicZone(n);
  if (key === "heartRate") return heartRateZone(n);
  return METRICS[key].zone(n, sex, ocrRange);
}

const STEPS = ["Upload report", "Review & edit", "Saved"] as const;

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** The file did not pass the safety check; the person has already been told why. */
class ScanRefused extends Error {}

export function LabScanner() {
  const { userId, activeProfileId, familyEnabled, isDemo, addEntry, profile } = useHealth();
  const queryClient = useQueryClient();
  const saveSnapshot = useServerFn(saveLabSnapshot);
  const uploadAsset = useServerFn(storeReportAsset);
  const { data: careData, mutation: careMutation } = useCare();
  const [medications, setMedications] = useState<(Partial<Medication> & { confidence?: "high" | "medium" | "low" })[]>([]);
  const [scheduleMessage, setScheduleMessage] = useState("");
  const [medEdit, setMedEdit] = useState<number | null>(null);
  const check = useServerFn(checkScanUpload);
  // Why the last file was refused, shown under the drop area until another file is chosen.
  const [refusal, setRefusal] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const sex = profile.sex;
  const [source, setSource] = useState<Source | null>(null);
  const [phase, setPhase] = useState<Phase>("empty");
  const [rows, setRows] = useState<Row[]>([]);
  const [ocrRanges, setOcrRanges] = useState<Partial<Record<MetricKey, ReferenceBound>>>({});
  const [ocrBoxes, setOcrBoxes] = useState<Record<string, OcrBoundingBox>>({});
  const [reportPageCount, setReportPageCount] = useState<number>(1);
  const [pdfPreviewUrl, setPdfPreviewUrl] = useState<string | null>(null);
  const [activeFieldKey, setActiveFieldKey] = useState<string | null>(null);
  const [mobilePane, setMobilePane] = useState<"values" | "report">("values");
  const [zoom, setZoom] = useState<"fit" | "100" | "150">("fit");
  const [title, setTitle] = useState("");
  const [kind, setKind] = useState<DocEntry["kind"]>("lab");
  const [dragging, setDragging] = useState(false);
  const [showProblems, setShowProblems] = useState(false);
  const [saved, setSaved] = useState(false);
  const [preview, setPreview] = useState(false);
  const nextId = useRef(1);
  const fileInput = useRef<HTMLInputElement>(null);
  const cameraInput = useRef<HTMLInputElement>(null);

  useEffect(
    () => () => {
      if (source?.type === "file" && source.url) URL.revokeObjectURL(source.url);
    },
    [source],
  );

  const row = (key: FieldKey, value: string): Row => ({ id: nextId.current++, key, value });

  const start = (next: Source, name: string, review = false) => {
    setSource(next);
    setMedications([]); setScheduleMessage(""); setMedEdit(null);
    setRefusal(null);
    setSaved(false);
    setPhase(review ? "review" : "empty");
    setRows([]);
    setOcrRanges({});
    setOcrBoxes({});
    setPdfPreviewUrl(null);
    setActiveFieldKey(null);
    setMobilePane("values");
    setShowProblems(false);
    setTitle(name);
  };

  const pick = (file: File | undefined) => {
    if (!file) return;
    const problem = fileProblem(file);
    if (problem) {
      setRefusal(problem);
      return;
    }
    setRefusal(null);
    start({ type: "file", file, url: file.type.startsWith("image/") ? URL.createObjectURL(file) : null }, file.name.replace(/\.[^.]+$/, "").slice(0, 60));
  };

  const clear = () => {
    setSource(null);
    setMedications([]); setScheduleMessage(""); setMedEdit(null);
    setPhase("empty");
    setRows([]);
    setOcrRanges({});
    setOcrBoxes({});
    setPdfPreviewUrl(null);
    setActiveFieldKey(null);
    setTitle("");
    setShowProblems(false);
    setPreview(false);
  };

  const apply = (parsed: ParsedLab, lines: OcrLine[] = [], pageCount = 1, previewImg?: string) => {
    const next: Row[] = [];
    if (parsed.systolic !== undefined) next.push(row("systolic", String(parsed.systolic)));
    if (parsed.diastolic !== undefined) next.push(row("diastolic", String(parsed.diastolic)));
    if (parsed.heartRate !== undefined) next.push(row("heartRate", String(parsed.heartRate)));
    for (const m of parsed.metrics) next.push(row(m.key, String(m.value)));
    setOcrRanges(parsed.ocrRanges ?? {});
    setReportPageCount(pageCount);
    if (previewImg) setPdfPreviewUrl(previewImg);
    if (lines.length) {
      setOcrBoxes(
        matchMetricBoxes(
          lines,
          next.map((r) => ({ fieldKey: r.key, label: fieldInfo(r.key, sex).label, value: r.value })),
        ),
      );
    }
    setRows(next);
    setPhase("review");
    if (!next.length && kind === "lab") {
      toast("No values could be read from this report", { description: "Add them by hand with the menu below the table." });
    }
  };

  const extract = async (setProgress: (pct: number) => void) => {
    if (!source || source.type === "manual") return;
    setPhase("loading");
    try {
      if (source.type === "sample") {
        for (const pct of [12, 31, 48, 67, 84, 96]) {
          setProgress(pct);
          await pause(200);
        }
        apply(parseLabText(SAMPLE_LAB_TEXT));
        return;
      }
      // The safety and document check comes first; nothing is read from a file that does not pass it.
      setChecking(true);
      setProgress(4);
      const refuse = (message: string, drop = true) => {
        // A refused file is cleared at once; when only the check failed, the file stays so it can be tried again.
        if (drop) clear();
        else setPhase("empty");
        setRefusal(message);
        return new ScanRefused(message);
      };
      const { prepareUpload, UploadError } = await import("@/lib/health/attachment");
      let upload;
      try {
        upload = await prepareUpload(source.file);
      } catch (error) {
        if (error instanceof UploadError) throw refuse(error.message);
        throw error;
      }
      setProgress(10);
      const verdict = await check({ data: { purpose: kind === "lab" ? "lab" : "prescription", upload } });
      if (!verdict.ok) {
        if (verdict.refused) throw refuse(verdict.message);
        throw refuse(`The safety check could not run, so the file was not read. ${FAILURE_TEXT[verdict.reason]}${verdict.detail ? ` ${verdict.detail}` : ""}`, false);
      }
      setChecking(false);
      setMedications(verdict.medications.map(m=>Object.fromEntries(Object.entries(m).filter(([,v])=>v!==undefined)))); setScheduleMessage(verdict.scheduleMessage);
      const { readReportWithProvenance } = await import("@/lib/health/report-reader");
      const extracted = await readReportWithProvenance(source.file, (pct) => setProgress(20 + pct * 0.8));
      apply(parseLabText(extracted.text), extracted.lines, extracted.pageCount, extracted.previewImageUrl);
    } catch (error) {
      if (!(error instanceof ScanRefused)) {
        console.error("Reading the report failed:", error);
        setPhase("empty");
      }
      throw error;
    } finally {
      setChecking(false);
    }
  };

  const save = () => {
    if (!rows.length) {
      toast.error("Add at least one value before saving.");
      return;
    }
    const bad = rows.filter((r) => {
      const status = reviewStatus(r.key, r.value, sex, isVitalField(r.key) ? undefined : ocrRanges[r.key]);
      return status === null || status === "check" || status === "integer";
    });
    if (bad.length) {
      setShowProblems(true);
      toast.error(`${bad.length === 1 ? "One value needs" : `${bad.length} values need`} a correction before saving.`);
      return;
    }
    const value = (key: FieldKey) => {
      const found = rows.find((r) => r.key === key);
      return found ? Number(found.value) : undefined;
    };
    const metrics: LabMetric[] = rows.flatMap((r) => (isVitalField(r.key) ? [] : [{ key: r.key, value: Number(r.value) }]));
    const systolic = value("systolic");
    const diastolic = value("diastolic");
    const heartRate = value("heartRate");
    if ((systolic === undefined) !== (diastolic === undefined)) {
      toast.error("Blood pressure needs both systolic and diastolic. Add the missing one, or remove the other.");
      return;
    }
    const entryTitle = title.trim() || (kind === "lab" ? "Lab report" : "Prescription");
    const entrySource = source?.type === "sample" ? "Niramay Diagnostics, Pune (sample)" : source?.type === "file" ? "Read from an uploaded report" : "Entered by hand";
    const savedAt = new Date().toISOString();
    const recordId = newId();
    const localFile = source?.type === "file" ? source.file : null;
    const boxesSnapshot = { ...ocrBoxes };
    const pageCountSnapshot = reportPageCount;
    const commitRecord = (reportStoragePath?: string) =>
      addEntry({
        id: recordId,
        kind,
        at: savedAt,
        title: entryTitle,
        source: entrySource,
        metrics,
        ...(systolic !== undefined ? { systolic } : {}),
        ...(diastolic !== undefined ? { diastolic } : {}),
        ...(heartRate !== undefined ? { heartRate } : {}),
        via: source?.type === "manual" ? "manual" : "pdf_ocr",
        ...(localFile ? { fileName: localFile.name.slice(0, 160) } : {}),
        ...(reportStoragePath ? { reportStoragePath } : {}),
        ...(localFile ? { reportPageCount: pageCountSnapshot } : {}),
        ...(Object.keys(boxesSnapshot).length ? { ocrBoxes: boxesSnapshot } : {}),
      });
    // Persist the source file privately in Supabase Storage (best-effort) before saving record metadata.
    if (localFile && kind === "lab" && !isDemo) {
      void (async () => {
        try {
          const buf = new Uint8Array(await localFile.arrayBuffer());
          let bin = "";
          for (let i = 0; i < buf.byteLength; i++) bin += String.fromCharCode(buf[i]!);
          const up = await uploadAsset({
            data: {
              reportId: recordId,
              mimeType: (localFile.type === "application/pdf" || localFile.type === "image/png" || localFile.type === "image/webp" ? localFile.type : "image/jpeg"),
              dataBase64: btoa(bin),
              ...(activeProfileId && familyEnabled ? { profileId: activeProfileId } : {}),
            },
          });
          await commitRecord(up.ok ? up.storagePath : undefined);
        } catch {
          await commitRecord(undefined);
        }
      })();
    } else {
      void commitRecord(undefined);
    }
    if (kind === "lab" && !isDemo && (metrics.length > 0 || systolic !== undefined)) {
      const biomarkers = [
        ...metrics.map((m) => {
          const ref = METRICS[m.key];
          return {
            metricKey: m.key,
            label: ref.label,
            rawValue: m.value,
            rawUnit: ref.unit,
            normalizedValue: m.value,
            normalizedUnit: ref.unit,
            converted: false,
            refRange: ref.targetFor(sex),
          };
        }),
        ...(systolic !== undefined
          ? [
              {
                metricKey: "bp_systolic",
                label: "BP Systolic",
                rawValue: systolic,
                rawUnit: "mmHg",
                normalizedValue: systolic,
                normalizedUnit: "mmHg",
                converted: false,
                refRange: "< 120/80",
              },
            ]
          : []),
      ];
      void sha256Hex(JSON.stringify({ title: entryTitle, date: localDate(), biomarkers }))
        .then((contentHash) =>
          saveSnapshot({
            data: { contentHash, reportDate: localDate(), title: entryTitle.slice(0, 80), sourceName: entrySource.slice(0, 80), biomarkers },
          }),
        )
        .then(() => queryClient.invalidateQueries({ queryKey: ["lab-snapshots", userId] }))
        .catch(() => undefined);
    }
    toast("Saved to your profile", { description: `${rows.length} ${rows.length === 1 ? "value is" : "values are"} now in your history and overview.` });
    clear();
    setSaved(true);
  };

  const used = new Set(rows.map((r) => r.key));
  const flagged = rows.filter((r) => {
    const status = reviewStatus(r.key, r.value, sex, isVitalField(r.key) ? undefined : ocrRanges[r.key]);
    return status === "borderline" || status === "danger";
  }).length;

  const hasReport = !!source && source.type !== "manual";
  const splitImageSrc = source?.type === "file" ? (source.url ?? pdfPreviewUrl) : null;
  const activeBox = activeFieldKey ? ocrBoxes[activeFieldKey] : undefined;

  return (
    <div className="grid gap-6 max-md:grid-cols-[minmax(0,1fr)] lg:grid-cols-[minmax(0,1.05fr)_minmax(0,1fr)]">
      <Stepper
        label="Report scan progress"
        steps={STEPS}
        current={saved ? STEPS.length : phase === "review" ? 1 : 0}
        className="border-b pb-5 lg:col-span-2"
      />
      {phase === "review" && splitImageSrc && (
        <div className="lg:hidden">
          <SquashToggle
            size="sm"
            label="Review view"
            value={mobilePane}
            onChange={setMobilePane}
            className="grid w-full grid-cols-2"
            options={[
              { value: "values", label: "Edit Values" },
              { value: "report", label: "Original Report" },
            ]}
          />
        </div>
      )}
      <div
        className={cn(
          "grid min-w-0 content-start gap-4 max-md:grid-cols-[minmax(0,1fr)]",
          phase === "review" && splitImageSrc && mobilePane === "values" && "max-lg:hidden",
          phase === "review" && splitImageSrc && "lg:sticky lg:top-24",
        )}
      >
        {phase === "review" && splitImageSrc ? (
          <div className="grid gap-3 rounded-2xl border border-border/80 bg-card p-3 max-md:border-0 max-md:shadow-mobile dark:max-md:bg-surface-mobile">
            <div className="flex flex-wrap items-center justify-between gap-2 px-1">
              <div className="min-w-0">
                <p className="font-brand text-xs font-semibold text-foreground">Original report</p>
                <p className="truncate text-[11px] text-muted-foreground">
                  {activeBox
                    ? `Matched line (p.${activeBox.page}): ${activeBox.matchedText.slice(0, 48)}`
                    : Object.keys(ocrBoxes).length > 0
                      ? "Tap or focus a value row to highlight its line"
                      : "Line highlight unavailable for this file"}
                </p>
              </div>
              <div className="inline-flex items-center gap-0.5 rounded-full bg-secondary p-0.5">
                {(["fit", "100", "150"] as const).map((z) => (
                  <button
                    key={z}
                    type="button"
                    onClick={() => setZoom(z)}
                    className={cn(
                      "inline-flex h-7 items-center rounded-full px-2.5 font-brand text-[11px] font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:h-9",
                      zoom === z ? "bg-card text-foreground shadow-knob" : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    {z === "fit" ? "Fit" : `${z}%`}
                  </button>
                ))}
              </div>
            </div>
            <div className="relative max-h-[68dvh] overflow-auto rounded-xl border border-border/70 bg-secondary/40 p-2">
              <div
                className={cn(
                  "relative mx-auto",
                  zoom === "fit" ? "w-full" : zoom === "100" ? "w-[680px] max-w-none" : "w-[980px] max-w-none",
                )}
              >
                <img
                  src={splitImageSrc}
                  alt="Uploaded lab report with interactive highlights"
                  className="block h-auto w-full rounded-lg bg-white"
                />
                {Object.entries(ocrBoxes)
                  .filter(([, box]) => box.page === 1)
                  .map(([key, box]) => {
                    const isFocused = activeFieldKey === key;
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-label={`Focus ${key} on report`}
                        onClick={() => {
                          setActiveFieldKey(key);
                          setMobilePane("values");
                          const targetRow = rows.find((r) => r.key === key);
                          if (targetRow) {
                            window.setTimeout(() => {
                              const input = document.getElementById(`lab-${targetRow.id}`);
                              input?.focus();
                              input?.scrollIntoView({ block: "center", behavior: "smooth" });
                            }, 80);
                          }
                        }}
                        style={{
                          left: `${box.x * 100}%`,
                          top: `${box.y * 100}%`,
                          width: `${Math.max(4, box.w * 100)}%`,
                          height: `${Math.max(2.2, box.h * 100)}%`,
                        }}
                        className={cn(
                          "absolute cursor-pointer rounded-xs border transition-colors outline-hidden focus-visible:ring-2 focus-visible:ring-ring",
                          isFocused
                            ? "border-2 border-zone-borderline bg-zone-borderline/25"
                            : "border-primary/45 bg-primary/10 hover:bg-primary/20",
                        )}
                      />
                    );
                  })}
              </div>
            </div>
            <button type="button" onClick={clear} className={cn(btnQuiet, "h-9 justify-self-start text-xs max-md:h-11")}>
              Change file
            </button>
          </div>
        ) : (
        <>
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
            "relative grid h-72 place-items-center overflow-hidden rounded-xl border border-dashed border-input bg-secondary transition-colors max-md:grid-cols-[minmax(0,1fr)]",
            !hasReport && "max-md:h-auto max-md:min-h-72 max-md:py-6",
            dragging && "border-primary bg-accent",
          )}
        >
          {(!source || source.type === "manual") && (
            <div className="grid justify-items-center gap-3 px-6 text-center">
              <ScanLine size={28} strokeWidth={1.5} className="text-muted-foreground" />
              <p className="text-sm text-muted-foreground">
                Drop a {kind === "lab" ? "lab report" : "prescription or medicine strip"} PDF or photo here.
                <br />
                {GROQ_DISCLOSURE.shortNotice} Draft schedules require Confirm &amp; Save.
              </p>
              <div className="flex flex-wrap justify-center gap-2">
                <button type="button" className={btnQuiet} onClick={() => fileInput.current?.click()}>
                  <Upload {...ic} />
                  Choose PDF or image
                </button>
                <button type="button" className={btnQuiet} onClick={() => cameraInput.current?.click()}>
                  <Camera {...ic} />
                  Use camera
                </button>
              </div>
            </div>
          )}
          {source?.type === "file" && source.url && <img loading="lazy" decoding="async" src={source.url} alt="Uploaded report preview" className="h-full w-full object-contain" />}
          {source?.type === "file" && !source.url && (
            <div className="grid justify-items-center gap-2 px-6 text-center">
              <FileText size={28} strokeWidth={1.5} className="text-muted-foreground" />
              <p className="max-w-full truncate text-sm font-medium">{source.file.name}</p>
              <p className="num text-xs text-muted-foreground">PDF · {(source.file.size / 1024 / 1024).toFixed(2)} MB</p>
            </div>
          )}
          {source?.type === "sample" && (
            <pre className="h-full font-mono w-full overflow-auto bg-card p-4 text-[11px] leading-[1.55] text-foreground/80" aria-label="Sample lab report">
              {SAMPLE_LAB_TEXT}
            </pre>
          )}
          {hasReport && (
            <button type="button" onClick={() => setPreview(true)} className="absolute left-2 top-2 inline-flex h-8 items-center gap-1.5 max-md:h-11 max-md:px-4 rounded-full border bg-card px-3 text-xs font-medium text-foreground shadow-knob outline-hidden transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring">
              <Eye size={14} strokeWidth={1.5} />
              Preview report
            </button>
          )}
          {hasReport && (
            <button type="button" aria-label="Remove report" onClick={clear} className="absolute right-2 top-2 grid size-8 place-items-center max-md:size-11 rounded-full border bg-card text-muted-foreground hover:text-foreground">
              <X size={14} strokeWidth={1.5} />
            </button>
          )}
          <input ref={fileInput} type="file" accept={UPLOAD_ACCEPT} className="sr-only" aria-label="Choose report file" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
          <input ref={cameraInput} type="file" accept="image/*" capture="environment" className="sr-only" aria-label="Take a photo of the report" onChange={(e) => { pick(e.target.files?.[0]); e.target.value = ""; }} />
        </div>

        {refusal && (
          <div role="alert" data-scan-refusal className="flex items-start gap-2.5 rounded-xl border border-zone-danger/30 bg-zone-danger-tint px-4 py-3 text-sm leading-relaxed text-foreground">
            <ShieldAlert size={16} strokeWidth={1.5} className="mt-0.5 shrink-0 text-zone-danger" />
            <p className="min-w-0 flex-1">{refusal}</p>
            <button type="button" aria-label="Dismiss" onClick={() => setRefusal(null)} className="tap relative -mr-1 grid size-6 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
              <X size={14} strokeWidth={1.5} />
            </button>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
          <span className="text-xs text-muted-foreground">What are you scanning</span>
          <SquashToggle
            size="sm"
            label="Record type"
            value={kind}
            onChange={(next) => {
              setKind(next);
              setRefusal(null);
            }}
            options={[
              { value: "lab", label: "Lab report" },
              { value: "prescription", label: "Rx / Strip" },
            ]}
          />
        </div>

        <ProgressButton
          fullWidth
          label={kind === "lab" ? "Extract Lab Report" : "Extract Prescription"}
          doneLabel="Values extracted"
          statusText={checking ? "Checking document safety..." : kind === "lab" ? "Reading lab values..." : "Reading prescription..."}
          icon={<ScanLine {...ic} />}
          disabled={!hasReport}
          onRun={extract}
          onError={(error) => {
            if (!(error instanceof ScanRefused)) toast.error("The report could not be read. Try a sharper photo, or a PDF downloaded from the lab.");
          }}
        />
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-1 xl:grid-cols-2">
          <button type="button" className={btnQuiet} onClick={() => start({ type: "sample" }, "Full body checkup")}>
            <FileText {...ic} />
            Load sample report
          </button>
          <button type="button" className={btnQuiet} onClick={() => start({ type: "manual" }, "", true)}>
            <PenLine {...ic} />
            Enter values by hand
          </button>
        </div>
        </>
        )}
      </div>

      <div
        className={cn(
          "grid min-w-0 content-start gap-5",
          phase === "review" && splitImageSrc && mobilePane === "report" && "max-lg:hidden",
          phase === "review" && "lg:max-h-[78dvh] lg:overflow-y-auto lg:pr-1",
        )}
      >
        {kind === "prescription" && (medications.length > 0 || scheduleMessage) && <section className="rounded-xl border p-4 max-md:border-0 max-md:bg-card max-md:shadow-mobile dark:max-md:bg-surface-mobile">
          <h2 className="font-semibold">Draft Pill Schedule (Review Required)</h2>
          <p className="mt-2 text-sm text-muted-foreground">Check every field against the prescription or tablet strip. Nothing is saved until you click Confirm &amp; Save.</p>
          {scheduleMessage && <p role="status" className="mt-3 text-sm text-zone-borderline">{scheduleMessage}</p>}
          <ul className="mt-3 grid gap-2 max-md:gap-0 max-md:divide-y max-md:divide-border/70">{medications.map((m,i)=><li key={i} className="rounded-xl border p-3 max-md:rounded-none max-md:border-0 max-md:px-0"><div className="flex flex-wrap items-center justify-between gap-2"><p className="min-w-0 break-words text-sm font-medium">{m.name ?? "Unreadable medicine"} · <span className="num">{m.dosage ?? "Check dosage"}</span></p>{m.confidence&&<span className="shrink-0 rounded-full bg-secondary px-2 py-0.5 text-[11px] font-medium capitalize text-muted-foreground">{m.confidence} read</span>}</div><button type="button" className={`${btnQuiet} mt-2`} onClick={()=>setMedEdit(i)}>Review draft {i+1}</button></li>)}</ul>
          {medEdit !== null && medications[medEdit] && <div className="mt-4"><MedicationEditor key={medEdit} initial={medications[medEdit]} existingMedications={careData?.medications ?? []} busy={careMutation.isPending} onCancel={()=>setMedEdit(null)} onSave={m=>careMutation.mutate({kind:"save",medication:m},{onSuccess:()=>{setMedications(list=>list.filter((_,i)=>i!==medEdit));setMedEdit(null);toast("Pill schedule confirmed and saved");}})}/></div>}
        </section>}

        <div>
          <div className="text-sm font-medium">Review detected values</div>
          <p className="mt-0.5 text-xs text-muted-foreground" aria-live="polite">
            {phase === "review"
              ? rows.length
                ? `${rows.length} ${rows.length === 1 ? "value" : "values"} found, ${flagged} outside range. Check each one against the report, then correct, add or remove before saving.`
                : "Nothing detected yet. Add each value from the report with the menu below."
              : phase === "loading"
                ? checking
                  ? "Checking the file before it is read."
                  : "Reading the report."
                : "Detected values appear here for you to check. Nothing is saved until you confirm."}
          </p>
        </div>

        <Handoff
          wipe={phase === "review"}
          loading={phase === "loading"}
          skeleton={
            <div className="grid gap-2">
              {[0, 1, 2, 3, 4, 5].map((i) => (
                <Bone key={i} className="h-12 rounded-xl" />
              ))}
            </div>
          }
        >
          {phase !== "review" ? (
            <div className="rounded-xl border border-dashed px-5 py-12 text-center text-sm text-muted-foreground">Choose a report and extract it, or enter values by hand.</div>
          ) : (
            <div className="overflow-hidden rounded-xl border">
              <div className="eyebrow hidden grid-cols-[minmax(0,1fr)_7.5rem_5rem_7.5rem_2.25rem] gap-3 border-b bg-secondary/50 px-4 py-2.5 text-[11px] sm:grid">
                <span>Metric name</span>
                <span>Detected value</span>
                <span>Unit</span>
                <span>Auto-status</span>
                <span className="sr-only">Remove</span>
              </div>
              <ul>
                {rows.map((r) => {
                  const ocrRef = isVitalField(r.key) ? undefined : ocrRanges[r.key];
                  const info = fieldInfo(r.key, sex, ocrRef);
                  const status = reviewStatus(r.key, r.value, sex, ocrRef);
                  const problem = status === "check" || status === "integer" || (status === null && showProblems);
                  const integerOnly = INTEGER_VITAL_KEYS.has(r.key);
                  return (
                    <li
                      key={r.id}
                      onMouseEnter={() => {
                        if (ocrBoxes[r.key]) setActiveFieldKey(r.key);
                      }}
                      className={cn(
                        "grid grid-cols-[7rem_minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 border-b px-4 py-3 transition-colors last:border-b-0 sm:grid-cols-[minmax(0,1fr)_7.5rem_5rem_7.5rem_2.25rem] sm:gap-y-2 sm:py-2.5",
                        activeFieldKey === r.key && "bg-secondary/65",
                      )}
                    >
                      <label htmlFor={`lab-${r.id}`} className="min-w-0 max-sm:col-span-2">
                        <span className="flex items-center gap-2 truncate text-sm">
                          <span className="truncate">{info.label}</span>
                          {info.unit && <span className="num text-xs text-muted-foreground sm:hidden"> · {info.unit}</span>}
                        </span>
                        <span className="num flex flex-wrap items-center gap-x-2 text-[11px] leading-snug text-muted-foreground">
                          <span>{info.panel} · ref. {info.range}</span>
                          {splitImageSrc && ocrBoxes[r.key] && (
                            <button
                              type="button"
                              onClick={(e) => {
                                e.preventDefault();
                                setActiveFieldKey(r.key);
                                setMobilePane("report");
                              }}
                              className="inline-flex min-h-6 items-center gap-1 font-brand font-medium text-primary hover:underline max-md:min-h-8"
                            >
                              <Eye size={11} strokeWidth={1.9} aria-hidden />
                              View on report
                            </button>
                          )}
                        </span>
                      </label>
                      <input
                        id={`lab-${r.id}`}
                        inputMode={integerOnly ? "numeric" : "decimal"}
                        step={integerOnly ? 1 : undefined}
                        value={r.value}
                        placeholder="–"
                        aria-invalid={problem || undefined}
                        aria-describedby={problem ? `lab-err-${r.id}` : undefined}
                        onFocus={() => {
                          if (ocrBoxes[r.key]) setActiveFieldKey(r.key);
                        }}
                        onChange={(e) => {
                          const value =
                            r.key === "spo2"
                              ? sanitizeSpo2Input(e.target.value, r.value)
                              : e.target.value.replace(/[^\d.]/g, "").slice(0, 8);
                          setRows((list) => list.map((x) => (x.id === r.id ? { ...x, value } : x)));
                        }}
                        className={cn(
                          inputCls,
                          "num h-10 w-full sm:w-full max-md:h-11",
                          problem && "border-zone-danger",
                          (status === "borderline" || status === "danger") && zoneText(status),
                        )}
                      />
                      <span className="num hidden truncate text-xs text-muted-foreground sm:block">{info.unit}</span>
                      <span id={`lab-err-${r.id}`} className="max-sm:col-span-2">
                        {status === "integer" ? (
                          <span role="alert" className="text-xs font-medium text-zone-danger">
                            Enter a whole number
                          </span>
                        ) : status === "check" ? (
                          <span role="alert" className="text-xs text-zone-danger">
                            Expected {info.min}–{info.max}
                          </span>
                        ) : status === "plain" ? (
                          <span className="text-xs text-muted-foreground">No band</span>
                        ) : status ? (
                          <ZoneBadge zone={status} metric={r.key} className="h-5 px-2 text-[11px]" />
                        ) : (
                          <span className={cn("text-xs", showProblems ? "text-zone-danger" : "text-muted-foreground")}>Enter a value</span>
                        )}
                      </span>
                      <button
                        type="button"
                        aria-label={`Remove ${info.label}`}
                        onClick={() => setRows((list) => list.filter((x) => x.id !== r.id))}
                        className="tap relative grid size-9 place-items-center justify-self-end rounded-full text-muted-foreground max-sm:col-start-3 max-sm:row-start-1 outline-hidden transition-colors hover:bg-secondary hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
                      >
                        <X size={14} strokeWidth={1.5} />
                      </button>
                    </li>
                  );
                })}
              </ul>
              <div className={cn("bg-secondary/40 px-4 py-3", rows.length > 0 && "border-t")}>
                <Select
                  value=""
                  onValueChange={(key) => {
                    setRows((list) => [...list, row(key as FieldKey, "")]);
                    setShowProblems(false);
                  }}
                >
                  <SelectTrigger aria-label="Add a missed value" className="h-10 w-full rounded-xl bg-card sm:w-72 max-md:h-11">
                    <div className="flex items-center gap-2 text-sm">
                      <Plus {...ic} />
                      <SelectValue placeholder="Add a missed value" />
                    </div>
                  </SelectTrigger>
                  <SelectContent className="max-h-[min(20rem,var(--radix-select-content-available-height))]">
                    {GROUPS.map((g) => {
                      const keys: FieldKey[] = [...(g.key === "vitals" ? VITAL_FIELDS : []), ...GROUP_METRICS[g.key]].filter((k) => !used.has(k));
                      if (!keys.length) return null;
                      return (
                        <SelectGroup key={g.key}>
                          <SelectLabel className="eyebrow">{g.label}</SelectLabel>
                          {keys.map((k) => {
                            const info = fieldInfo(k, sex);
                            return (
                              <SelectItem key={k} value={k}>
                                {info.label} ({info.unit})
                              </SelectItem>
                            );
                          })}
                        </SelectGroup>
                      );
                    })}
                  </SelectContent>
                </Select>
              </div>
            </div>
          )}
        </Handoff>

        <div className="grid gap-3 border-t pt-5 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
          <div className="grid gap-1.5">
            <label htmlFor="lab-title" className="text-xs text-muted-foreground">
              Name this record
            </label>
            <input id="lab-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={60} disabled={phase !== "review"} placeholder="Annual full body checkup" className={inputCls} />
          </div>
          <button type="button" className={btnPrimary} disabled={phase !== "review"} onClick={save}>
            Save to Profile
          </button>
        </div>
      </div>

      <RefinedModal
        open={preview && hasReport}
        onOpenChange={setPreview}
        icon={<FileText size={18} strokeWidth={1.5} />}
        title="Report preview"
        description="This is the report being read on this device. Check it is the right one before extracting its values."
        action="Close preview"
        onAction={() => setPreview(false)}
        wide
      >
        {source?.type === "file" && source.url && <img loading="lazy" decoding="async" src={source.url} alt="Uploaded report" className="mx-auto max-h-[52vh] w-auto object-contain" />}
        {source?.type === "file" && !source.url && (
          <dl className="grid gap-px bg-border text-sm">
            <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 bg-card px-6 py-3">
              <dt className="text-muted-foreground">File</dt>
              <dd className="truncate font-medium">{source.file.name}</dd>
            </div>
            <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 bg-card px-6 py-3">
              <dt className="text-muted-foreground">Type</dt>
              <dd>PDF document</dd>
            </div>
            <div className="grid grid-cols-[6rem_minmax(0,1fr)] gap-3 bg-card px-6 py-3">
              <dt className="text-muted-foreground">Size</dt>
              <dd className="num">{(source.file.size / 1024 / 1024).toFixed(2)} MB</dd>
            </div>
          </dl>
        )}
        {source?.type === "sample" && (
          <pre className="overflow-auto bg-card px-6 py-4 font-mono text-[11px] leading-[1.6] text-foreground/85" aria-label="Sample lab report text">
            {SAMPLE_LAB_TEXT}
          </pre>
        )}
      </RefinedModal>
    </div>
  );
}
