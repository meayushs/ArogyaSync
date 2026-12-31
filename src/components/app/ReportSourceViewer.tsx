import { useServerFn } from "@tanstack/react-start";
import { FileText, LoaderCircle, ZoomIn, ZoomOut } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { getProvenanceBox, type OcrBoundingBox } from "@/lib/health/ocr-boxes";
import { getReportSignedUrl } from "@/lib/reports.functions";
import { cn } from "@/lib/utils";
import { btnQuiet } from "./styles";

type ZoomLevel = "fit" | "100" | "150";

export function ReportSourceViewer({
  open,
  onOpenChange,
  title,
  storagePath,
  previewUrl,
  isPdf,
  ocrBoxes,
  focusFieldKey,
  focusLabel,
  focusValue,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  storagePath?: string | undefined;
  previewUrl?: string | null | undefined;
  isPdf?: boolean | undefined;
  ocrBoxes?: Record<string, OcrBoundingBox> | undefined;
  focusFieldKey?: string | undefined;
  focusLabel?: string | undefined;
  focusValue?: string | undefined;
}) {
  const fetchSignedUrl = useServerFn(getReportSignedUrl);
  const [signedUrl, setSignedUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [zoom, setZoom] = useState<ZoomLevel>("fit");
  const scrollRef = useRef<HTMLDivElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const activeBox = getProvenanceBox(ocrBoxes, focusFieldKey);
  const resolvedUrl = previewUrl ?? signedUrl;
  const pdfMode = isPdf ?? (storagePath ? storagePath.toLowerCase().endsWith(".pdf") : false);

  useEffect(() => {
    if (!open || previewUrl || !storagePath) return;
    let alive = true;
    setLoading(true);
    setError(null);
    void fetchSignedUrl({ data: { storagePath } })
      .then((res) => {
        if (!alive) return;
        if (res.ok) setSignedUrl(res.signedUrl);
        else setError("Report file could not be loaded. It may have been uploaded before private storage was enabled.");
      })
      .catch(() => {
        if (alive) setError("Could not fetch a secure signed link for this report.");
      })
      .finally(() => {
        if (alive) setLoading(false);
      });
    return () => {
      alive = false;
    };
  }, [open, previewUrl, storagePath, fetchSignedUrl]);

  useEffect(() => {
    if (!open || !activeBox || !boxRef.current) return;
    const t = window.setTimeout(() => {
      boxRef.current?.scrollIntoView({ block: "center", inline: "center", behavior: "smooth" });
    }, 180);
    return () => window.clearTimeout(t);
  }, [open, activeBox, resolvedUrl, zoom]);

  const widthCls = zoom === "fit" ? "w-full" : zoom === "100" ? "w-[680px] max-w-none" : "w-[980px] max-w-none";

  return (
    <RefinedModal
      open={open}
      onOpenChange={onOpenChange}
      icon={<FileText size={18} strokeWidth={1.6} />}
      title={title}
      description={
        focusLabel
          ? `Highlighting ${focusLabel}${focusValue ? ` (${focusValue})` : ""} on the source report`
          : "Private source report preview (short-lived signed access)"
      }
      action="Close"
      onAction={() => onOpenChange(false)}
      wide
    >
      <div className="grid gap-3 bg-card p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">
            {activeBox
              ? `Matched page ${activeBox.page}: “${activeBox.matchedText.slice(0, 72)}”`
              : "Line highlight unavailable for older or manual entries."}
          </p>
          <div className="inline-flex items-center gap-1 rounded-full bg-secondary p-0.5">
            {(["fit", "100", "150"] as const).map((z) => (
              <button
                key={z}
                type="button"
                onClick={() => setZoom(z)}
                className={cn(
                  "inline-flex h-8 items-center gap-1 rounded-full px-3 font-brand text-xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:h-10",
                  zoom === z ? "bg-card text-foreground shadow-knob" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {z === "fit" ? "Fit" : z === "100" ? <><ZoomOut size={12} aria-hidden />100%</> : <><ZoomIn size={12} aria-hidden />150%</>}
              </button>
            ))}
          </div>
        </div>

        <div
          ref={scrollRef}
          className="relative max-h-[55dvh] overflow-auto rounded-xl border border-border/80 bg-secondary/40 p-2"
        >
          {loading ? (
            <div className="grid h-56 place-items-center text-sm text-muted-foreground">
              <span className="inline-flex items-center gap-2">
                <LoaderCircle size={16} className="animate-spin motion-reduce:animate-none" />
                Loading private report…
              </span>
            </div>
          ) : error ? (
            <div role="alert" className="grid h-44 place-items-center px-6 text-center text-xs leading-relaxed text-muted-foreground">
              {error}
            </div>
          ) : !resolvedUrl ? (
            <div className="grid h-44 place-items-center px-6 text-center text-xs leading-relaxed text-muted-foreground">
              No uploaded source image is attached to this entry. Line highlight unavailable for older or manual entries.
            </div>
          ) : pdfMode ? (
            <div className={cn("relative mx-auto", widthCls)}>
              <iframe
                src={resolvedUrl}
                title={title}
                className="h-[50dvh] w-full rounded-lg border bg-white"
              />
              {activeBox && (
                <p className="mt-2 rounded-lg bg-zone-borderline-tint px-3 py-2 text-xs text-zone-borderline">
                  Matched line (page <span className="num">{activeBox.page}</span>):{" "}
                  <span className="font-medium text-foreground">{activeBox.matchedText}</span>
                </p>
              )}
            </div>
          ) : (
            <div className={cn("relative mx-auto", widthCls)}>
              <img
                src={resolvedUrl}
                alt={`Source report: ${title}`}
                className="block h-auto w-full rounded-lg bg-white"
              />
              {activeBox && (
                <div
                  ref={boxRef}
                  aria-label={`Highlighted match for ${focusLabel ?? "value"}`}
                  style={{
                    left: `${activeBox.x * 100}%`,
                    top: `${activeBox.y * 100}%`,
                    width: `${Math.max(4, activeBox.w * 100)}%`,
                    height: `${Math.max(2.5, activeBox.h * 100)}%`,
                  }}
                  className="pointer-events-none absolute rounded-sm border-2 border-zone-borderline bg-zone-borderline/20"
                />
              )}
            </div>
          )}
        </div>
        {resolvedUrl && (
          <div className="flex justify-end">
            <a
              href={resolvedUrl}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(btnQuiet, "h-9 px-3.5 text-xs max-md:h-11")}
            >
              Open in new tab
            </a>
          </div>
        )}
      </div>
    </RefinedModal>
  );
}
