import { format } from "date-fns";
import { FileDown } from "lucide-react";
import { toast } from "sonner";
import { ProgressButton } from "@/components/craft/ProgressButton";
import { useHealth } from "@/lib/health/store";
import { ic } from "./styles";

export function ExportPdfButton({ className, label = "Export 30-Day Doctor PDF" }: { className?: string; label?: string }) {
  const { entries, profile } = useHealth();
  return (
    <ProgressButton
      {...(className ? { className } : {})}
      label={label}
      doneLabel="Summary downloaded"
      icon={<FileDown {...ic} />}
      onRun={async (setProgress) => {
        const { buildDoctorPdf, downloadBlob } = await import("@/lib/health/pdf");
        const blob = await buildDoctorPdf(entries, profile, setProgress);
        downloadBlob(blob, `ArogyaSync-30-day-summary-${format(new Date(), "yyyy-MM-dd")}.pdf`);
      }}
      onError={() => toast.error("The summary could not be created. Please try again.")}
    />
  );
}
