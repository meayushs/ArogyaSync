import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useServerFn } from "@tanstack/react-start";
import { AlertCircle, CheckCircle2, FileUp, LoaderCircle, TrendingDown, TrendingUp } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Bone } from "@/components/craft/Handoff";
import { getLabSnapshots, saveLabSnapshot } from "@/lib/automation.functions";
import {
  computeLabDeltas,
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
  const { userId, profile, isDemo } = useHealth();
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

  const deltas = useMemo(
    () => computeLabDeltas(query.data ?? [], localDate(), profile.sex),
    [query.data, profile.sex],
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
          refRange: "< 125",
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
            {busy ? <LoaderCircle size={15} className="animate-spin" /> : <FileUp {...ic} />}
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
        <div className="mt-4 space-y-3 rounded-2xl border border-primary/35 bg-accent/35 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold">Review extracted biomarkers (Confirm &amp; Save)</h3>
            <button type="button" className="inline-flex min-h-9 items-center rounded-full px-2 text-xs text-muted-foreground hover:text-foreground max-md:min-h-11" onClick={() => setDraftRows([])}>
              Discard draft
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="grid gap-1 text-xs text-muted-foreground">
              Report title
              <input className={inputCls} value={draftTitle} maxLength={80} onChange={(e) => setDraftTitle(e.target.value)} />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Report date
              <input type="date" max={localDate()} className={`${inputCls} num`} value={draftDate} onChange={(e) => setDraftDate(e.target.value)} />
            </label>
          </div>
          <ul className="max-h-60 divide-y overflow-auto rounded-xl border bg-card">
            {draftRows.map((row, idx) => (
              <li key={`${row.metricKey}-${idx}`} className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-xs">
                <span className="font-medium">{row.label}</span>
                <div className="flex items-center gap-2">
                  <input
                    type="number"
                    step="0.01"
                    className={`${inputCls} num h-8 w-24`}
                    value={row.normalizedValue}
                    onChange={(e) => {
                      const val = Number(e.target.value);
                      if (!Number.isFinite(val)) return;
                      setDraftRows((list) =>
                        list.map((r, i) => (i === idx ? { ...r, normalizedValue: val } : r)),
                      );
                    }}
                  />
                  <span className="num text-muted-foreground">{row.normalizedUnit}</span>
                </div>
              </li>
            ))}
          </ul>
          <button type="button" disabled={busy} className={btnPrimary} onClick={() => void confirmDraft()}>
            Confirm &amp; Save Snapshot
          </button>
        </div>
      )}

      {query.isLoading && !isDemo ? (
        <div aria-busy className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {[0, 1, 2].map((i) => (
            <Bone key={i} className="h-28 rounded-2xl" />
          ))}
        </div>
      ) : deltas.length > 0 ? (
        <div className="mt-5 grid divide-y divide-border/70 sm:grid-cols-2 sm:gap-3 sm:divide-y-0 lg:grid-cols-3">
          {deltas.map((d) => {
            const recent = d.series.slice(-8);
            const firstPt = recent[0];
            const lastPt = recent[recent.length - 1];
            const sparkLabel =
              firstPt && lastPt
                ? `${d.label} trend across ${d.series.length} readings from ${firstPt.value} to ${lastPt.value} ${d.latestUnit}`
                : `${d.label} history`;
            return (
            <div key={d.metricKey} className="border-0 bg-transparent px-0 py-3.5 first:pt-1 last:pb-1 text-xs sm:rounded-2xl sm:border sm:bg-card/90 sm:p-3.5">
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-foreground">{d.label}</span>
                {d.retestDue ? (
                  <span className="inline-flex items-center gap-1 rounded-full bg-zone-borderline-tint px-2 py-0.5 text-[11px] font-medium text-zone-borderline">
                    <AlertCircle size={11} />
                    Retest prompt
                  </span>
                ) : (
                  <CheckCircle2 size={14} className="shrink-0 text-zone-normal" />
                )}
              </div>
              <div className="mt-2 flex items-baseline gap-1.5">
                <span className="num text-xl font-semibold text-foreground">{d.latestValue}</span>
                <span className="num text-muted-foreground">{d.latestUnit}</span>
                {d.delta !== null && d.delta !== 0 && (
                  <span className="num ml-auto inline-flex items-center gap-0.5 text-[11px] font-medium text-muted-foreground">
                    {d.delta > 0 ? <TrendingUp size={12} /> : <TrendingDown size={12} />}
                    {d.delta > 0 ? `+${d.delta}` : d.delta}
                  </span>
                )}
              </div>
              <div className="mt-1.5 flex items-center justify-between text-[11px] text-muted-foreground">
                <span className="num">Last: {d.latestDate}</span>
                <span className="num">{d.series.length} {d.series.length === 1 ? "point" : "points"}</span>
              </div>
              {d.series.length >= 2 && (
                <div
                  role="img"
                  aria-label={sparkLabel}
                  className="mt-2 flex h-7 items-end gap-1"
                >
                  {recent.map((pt, i) => {
                    const max = Math.max(...d.series.map((p) => p.value), 1);
                    const pct = Math.max(15, Math.round((pt.value / max) * 100));
                    return (
                      <div
                        key={`${pt.date}-${i}`}
                        title={`${pt.date}: ${pt.value} ${d.latestUnit}`}
                        className="flex-1 rounded-t bg-primary/65"
                        style={{ height: `${pct}%` }}
                      />
                    );
                  })}
                </div>
              )}
            </div>
            );
          })}
        </div>
      ) : (
        <p className="mt-4 text-xs text-muted-foreground">
          {isDemo
            ? "Upload a real lab report after signing in to track longitudinal deltas and retest prompts."
            : "No lab snapshots saved yet. Upload a blood-test PDF or photo above to start tracking trends."}
        </p>
      )}
    </section>
  );
}
