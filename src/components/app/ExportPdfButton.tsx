import { useState } from "react";
import { useCare } from "@/lib/health/care-store";
import { scheduledOn } from "@/lib/health/medications";
import { format } from "date-fns";
import { FileDown } from "lucide-react";
import { toast } from "sonner";
import { ProgressButton } from "@/components/craft/ProgressButton";
import { useHealth } from "@/lib/health/store";
import { ic } from "./styles";

export function ExportPdfButton({ className, label = "Export 30-Day Doctor PDF" }: { className?: string; label?: string }) {
  const { entries, profile } = useHealth();
  const care = useCare();
  const [includeCare, setIncludeCare] = useState(false);
  return (
    <div className="grid gap-2"><label className="flex min-h-11 items-center gap-2 text-xs text-muted-foreground"><input type="checkbox" checked={includeCare} onChange={e=>setIncludeCare(e.target.checked)}/>Include medicines and adherence</label>
    <ProgressButton
      {...(className ? { className } : {})}
      label={label}
      doneLabel="Summary downloaded"
      icon={<FileDown {...ic} />}
      onRun={async (setProgress) => {
        const { buildDoctorPdf, downloadBlob } = await import("@/lib/health/pdf");
        if(includeCare&&!care.data)throw new Error("Pill schedules are not loaded yet.");
        const week=care.data?.summary.reduce((a,d)=>({taken:a.taken+d.taken,total:a.total+d.total}),{taken:0,total:0});
        const blob = await buildDoctorPdf(entries, profile, setProgress, includeCare && care.data && week ? {...week,medications:care.data.medications.filter(m=>scheduledOn(m,care.date))}:undefined);
        downloadBlob(blob, `ArogyaSync-30-day-summary-${format(new Date(), "yyyy-MM-dd")}.pdf`);
      }}
      onError={() => toast.error("The summary could not be created. Please try again.")}
    /></div>
  );
}
