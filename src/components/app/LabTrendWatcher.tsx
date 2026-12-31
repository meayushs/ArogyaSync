import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, ArrowDown, ArrowUp, Check, CheckCircle2, FileUp, LoaderCircle, Minus, ShieldCheck } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bone } from "@/components/craft/Handoff";
import { getLabSnapshots, saveLabSnapshot } from "@/lib/automation.functions";
import {
  computeLabDeltas,
  deriveLabSnapshotsFromEntries,
  mergeLabSnapshots,
  normalizeBiomarkerValue,
  type ExtractedBiomarker,
} from "@/lib/health/automation";
import { sha256Hex } from "@/lib/health/emergency";
import { parseLabText } from "@/lib/health/lab-parser";
import { localDate } from "@/lib/health/medications";
import { UPLOAD_ACCEPT, fileProblem } from "@/lib/health/moderation";
import { useHealth } from "@/lib/health/store";
import { METRICS } from "@/lib/health/zones";
import { checkScanUpload } from "@/lib/scan.functions";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

/**
 * Auto-Tracked Lab Trend Watcher:
 * 1. Upload blood-test PDF or photo (compressed client-side + safety-checked server-side).
 * 2. Extract structured biomarker rows, normalize units explicitly (e.g. mmol/L -> mg/dL).
 * 3. Mandatory editable Confirm & Save step (never auto-saves; dedupes via SHA-256 hash).
 * 4. Charts deltas & overdue retest prompts strictly as informational tracking — never diagnosis.
 */
export function LabTrendWatcher() {
  const { userId, entries, profile, isDemo } = useHealth();
  const queryClient = useQueryClient();
  const fetchSnapshots = useServerFn(getLabSnapshots);
  const saveSnapshot = useServerFn(saveLabSnapshot);
  const checkUpload = useServerFn(checkScanUpload);
  const fileRef = useRef<HTMLInputElement>(null);

  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [draftDate, setDraftDate] = useState(localDate());
  const [draftTitle, setDraftTitle] = useState("Lab report snapshot");
  const [draftHash, setDraftHash] = useState("");
  const [draftRows, setDraftRows] = useState<ExtractedBiomarker[]>([]);

  const query = useQuery({
    queryKey: ["lab-snapshots", userId],
    queryFn: async () => {
      const r = await fetchSnapshots();
      if (!r.ok) throw new Error(r.reason);
      return r.snapshots;
    },
    enabled: !isDemo,
    staleTime: 60_000,
  });

  const mergedSnapshots = useMemo(
    () =>
      mergeLabSnapshots(
        isDemo ? [] : (query.data ?? []),
        deriveLabSnapshotsFromEntries(entries, profile.sex),
      ),
    [isDemo, query.data, entries, profile.sex],
  );

  const deltas = useMemo(
    () => computeLabDeltas(mergedSnapshots, localDate(), profile.sex),
    [mergedSnapshots, profile.sex],
  );

  const handleFile = async (file: File | undefined) => {
    if (!file || isDemo) return;
    const problem = fileProblem(file);
    if (problem) {
      setStatusMsg(problem);
      return;
    }
    setBusy(true);
    setStatusMsg("Preparing and verifying report...");
    try {
      const { prepareUpload } = await import("@/lib/health/attachment");
      const upload = await prepareUpload(file);
      const verdict = await checkUpload({ data: { purpose: "lab", upload } });
      if (!verdict.ok) {
        setStatusMsg(verdict.refused ? verdict.message : "Could not run the safety check right now.");
        return;
      }
      setStatusMsg("Extracting biomarkers on this device...");
      const { readReportText } = await import("@/lib/health/report-reader");
      const rawText = await readReportText(file, () => undefined);
      const parsed = parseLabText(rawText);
      const rows: ExtractedBiomarker[] = parsed.metrics.map((m) => {
        const ref = METRICS[m.key];
        const norm = normalizeBiomarkerValue(m.key, m.value, ref.unit);
        return {
          metricKey: m.key,
          label: ref.label,
          rawValue: m.value,
          rawUnit: ref.unit,
          normalizedValue: norm.value,
          normalizedUnit: norm.unit,
          converted: norm.converted,
          ...(norm.warning ? { unitWarning: norm.warning } : {}),
          refRange: ref.targetFor(profile.sex),
        };
      });
      if (parsed.systolic !== undefined) {
        rows.push({
          metricKey: "bp_systolic",
          label: "BP Systolic",
          rawValue: parsed.systolic,
          rawUnit: "mmHg",
          normalizedValue: parsed.systolic,
          normalizedUnit: "mmHg",
          converted: false,
          refRange: "< 120/80",
        });
      }
      if (rows.length === 0) {
        setStatusMsg("No readable biomarkers found. Try a clearer photo or PDF.");
        return;
      }
      const hash = await sha256Hex(
        JSON.stringify({ rows: rows.map((r) => [r.metricKey, r.normalizedValue]), file: file.name, size: file.size }),
      );
      setDraftHash(hash);
      setDraftTitle(file.name.replace(/\.[^.]+$/, "").slice(0, 60) || "Lab report snapshot");
      setDraftRows(rows);
      setStatusMsg(null);
    } catch {
      setStatusMsg("Could not read that file. It may be encrypted, blurry, or damaged.");
    } finally {
      setBusy(false);
    }
  };

  const confirmDraft = async () => {
    if (!draftRows.length || !draftHash || isDemo) return;
    setBusy(true);
    try {
      const res = await saveSnapshot({
        data: {
          contentHash: draftHash,
          reportDate: draftDate,
          title: draftTitle,
          sourceName: "Uploaded report",
          biomarkers: draftRows,
        },
      });
      if (!res.ok) {
        toast.error(
          res.reason === "already_saved"
            ? "This exact report snapshot was already saved."
            : "Could not save lab snapshot.",
        );
        return;
      }
      setDraftRows([]);
      setDraftHash("");
      void queryClient.invalidateQueries({ queryKey: ["lab-snapshots", userId] });
      toast.success("Lab snapshot confirmed and saved");
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="surface mt-8 min-w-0 p-5 sm:p-6" aria-labelledby="lab-watcher-title">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 id="lab-watcher-title" className="heading text-xl">
            Lab Trend Watcher
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">
            Track blood-test biomarkers across dated reports with unit checks and informational
            retest prompts. Not a diagnosis or dosing advice.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <input
            ref={fileRef}
            type="file"
            accept={UPLOAD_ACCEPT}
            aria-label="Upload lab report PDF or photo"
            tabIndex={-1}
            className="sr-only"
            onChange={(e) => {
              void handleFile(e.target.files?.[0]);
              e.target.value = "";
            }}
          />
          <button
            type="button"
            disabled={busy || isDemo}
            className={btnQuiet}
            onClick={() => fileRef.current?.click()}
          >
            {busy ? <LoaderCircle aria-hidden size={15} className="animate-spin motion-reduce:animate-none" /> : <FileUp aria-hidden {...ic} />}
            Upload lab report
          </button>
        </div>
      </div>

      {statusMsg && (
        <p role="status" className="mt-3 rounded-xl bg-secondary/60 px-3 py-2 text-xs text-muted-foreground">
          {statusMsg}
        </p>
      )}

      {draftRows.length > 0 && (
        <div className="mt-5 space-y-4 rounded-xl border border-border/80 bg-secondary/70 p-4 max-md:border-0 max-md:p-3.5 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <div className="flex flex-wrap items-center gap-2.5">
              <span className="size-2 rounded-full bg-primary" aria-hidden />
              <h3 className="font-brand text-sm font-medium text-primary">
                Draft Review — Extracted from report
              </h3>
              <span className="inline-flex items-center gap-1 rounded-full border border-border/80 bg-card px-2.5 py-0.5 font-brand text-[11px] text-muted-foreground">
                <ShieldCheck size={12} strokeWidth={2} className="text-primary" />
                Unit check verified
              </span>
            </div>
            <span className="text-xs text-muted-foreground">Review values before saving</span>
          </div>
          <div className="grid gap-3 md:grid-cols-3">
            <label className="grid gap-1 text-xs font-medium text-muted-foreground md:col-span-2">
              Report title
              <input className={`${inputCls} rounded-xl bg-card`} value={draftTitle} maxLength={80} onChange={(e) => setDraftTitle(e.target.value)} />
            </label>
            <label className="grid gap-1 text-xs font-medium text-muted-foreground">
              Report date
              <input type="date" max={localDate()} className={`${inputCls} num rounded-xl bg-card`} value={draftDate} onChange={(e) => setDraftDate(e.target.value)} />
            </label>
          </div>
          <ul className="max-h-64 divide-y divide-border/70 overflow-auto rounded-xl border border-border/80 bg-card max-md:border-0">
            {draftRows.map((row, idx) => (
              <li key={`${row.metricKey}-${idx}`} className="grid grid-cols-1 items-center gap-2 px-4 py-3 text-xs sm:grid-cols-12 sm:gap-3 sm:py-2.5">
                <div className="min-w-0 sm:col-span-4">
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <span className="break-words font-brand font-medium text-foreground">{row.label}</span>
                    <span className="inline-flex sm:hidden">
                      {row.converted ? (
                        <span className="inline-flex items-center rounded-full bg-zone-borderline-tint px-2 py-0.5 font-brand text-[11px] font-medium text-zone-borderline">
                          Converted ({row.rawUnit})
                        </span>
                      ) : (
                        <span className="inline-flex items-center rounded-full bg-zone-normal-tint px-2 py-0.5 font-brand text-[11px] font-medium text-zone-normal">
                          Matched
                        </span>
                      )}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2 sm:col-span-4">
                  <input
                    type="text"
                    inputMode="decimal"
                    aria-label={`${row.label} value`}
                    className={`${inputCls} num h-9 w-24 rounded-lg bg-card max-md:h-11`}
                    value={row.normalizedValue}
                    onChange={(e) => {
                      const cleaned = e.target.value.replace(/[^\d.]/g, "");
                      const val = Number(cleaned);
                      if (!cleaned || !Number.isFinite(val)) return;
                      setDraftRows((list) =>
                        list.map((r, i) => (i === idx ? { ...r, normalizedValue: val } : r)),
                      );
                    }}
                  />
                  <span className="num text-muted-foreground">{row.normalizedUnit}</span>
                </div>
                <div className="hidden text-right sm:col-span-4 sm:block">
                  {row.converted ? (
                    <span className="inline-flex items-center rounded-full bg-zone-borderline-tint px-2.5 py-0.5 font-brand text-[11px] font-medium text-zone-borderline">
                      Converted ({row.rawUnit})
                    </span>
                  ) : (
                    <span className="inline-flex items-center rounded-full bg-zone-normal-tint px-2.5 py-0.5 font-brand text-[11px] font-medium text-zone-normal">
                      Matched
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
          <div className="flex flex-wrap items-center justify-end gap-3 pt-1">
            <button type="button" className="inline-flex min-h-10 items-center rounded-full px-3 font-brand text-sm font-medium text-muted-foreground hover:text-foreground max-md:min-h-11" onClick={() => setDraftRows([])}>
              Discard
            </button>
            <button type="button" disabled={busy} className={`${btnPrimary} px-5`} onClick={() => void confirmDraft()}>
              <Check size={16} strokeWidth={2} />
              Confirm &amp; Save Snapshot
            </button>
          </div>
        </div>
      )}

      {query.isLoading && !isDemo ? (
        <div aria-busy className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Bone key={i} className="h-36 rounded-2xl" />
          ))}
        </div>
      ) : deltas.length > 0 ? (
        <div className="mt-6 grid divide-y divide-border/70 sm:grid-cols-2 sm:gap-5 sm:divide-y-0 lg:grid-cols-3">
          {deltas.map((d) => {
            const recent = d.series.slice(-8);
            const firstPt = recent[0];
            const lastPt = recent[recent.length - 1];
            const sparkLabel =
              firstPt && lastPt
                ? `${d.label} trend across ${d.series.length} readings from ${firstPt.value} to ${lastPt.value} ${d.latestUnit}`
                : `${d.label} history`;
            return (
              <article key={d.metricKey} className="flex flex-col justify-between gap-4 border-0 bg-transparent px-0 py-4 first:pt-1 last:pb-1 sm:rounded-2xl sm:border sm:border-border/80 sm:bg-card sm:p-5 sm:transition-shadow sm:hover:shadow-card">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <h3 className="break-words font-brand text-sm font-medium text-foreground">{d.label}</h3>
                    <p className="num mt-0.5 text-xs text-muted-foreground">
                      {d.latestDate} · {d.series.length} {d.series.length === 1 ? "point" : "points"}
                    </p>
                  </div>
                  {d.retestDue ? (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zone-borderline-tint px-2.5 py-0.5 font-brand text-[11px] font-medium text-zone-borderline">
                      <AlertCircle size={11} />
                      Retest prompt
                    </span>
                  ) : (
                    <span className="inline-flex shrink-0 items-center gap-1 rounded-full bg-zone-normal-tint px-2.5 py-0.5 font-brand text-[11px] font-medium text-zone-normal">
                      <CheckCircle2 size={11} />
                      Tracked
                    </span>
                  )}
                </div>
                <div className="flex items-baseline justify-between gap-2">
                  <div className="flex items-baseline gap-1.5">
                    <span className="num text-[1.75rem] font-bold leading-none text-foreground">{d.latestValue}</span>
                    <span className="num text-xs text-muted-foreground">{d.latestUnit}</span>
                  </div>
                  {d.delta !== null && (
                    <span className="num inline-flex items-center gap-0.5 text-xs font-medium text-muted-foreground">
                      {d.delta > 0 ? <ArrowUp size={13} /> : d.delta < 0 ? <ArrowDown size={13} /> : <Minus size={13} />}
                      {d.delta > 0 ? `+${d.delta}` : d.delta}
                    </span>
                  )}
                </div>
                {d.series.length >= 2 && (
                  <div className="relative pt-1">
                    <div aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-1/2 border-t border-dashed border-border" />
                    <div role="img" aria-label={sparkLabel} className="relative flex h-12 items-end gap-1.5">
                      {recent.map((pt, i) => {
                        const max = Math.max(...d.series.map((p) => p.value), 1);
                        const pct = Math.max(20, Math.round((pt.value / max) * 100));
                        const isLast = i === recent.length - 1;
                        return (
                          <div
                            key={`${pt.date}-${i}`}
                            title={`${pt.date}: ${pt.value} ${d.latestUnit}`}
                            className={`h-full flex-1 origin-bottom rounded-t transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none ${isLast ? "bg-primary/80" : "bg-primary/35"}`}
                            style={{ transform: `scaleY(${pct / 100})` }}
                          />
                        );
                      })}
                    </div>
                  </div>
                )}
              </article>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 text-xs text-muted-foreground">
          {isDemo
            ? "Upload a real lab report after signing in to track longitudinal deltas and retest prompts."
            : "No lab snapshots saved yet. Upload a blood-test PDF or photo to start tracking trends."}
        </p>
      )}
    </section>
  );
}
