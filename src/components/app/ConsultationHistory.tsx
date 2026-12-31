import { ChevronDown } from "lucide-react";
import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { Bone } from "@/components/craft/Handoff";
import { fmtDate } from "@/lib/health/format";
import { getConsultations } from "@/lib/records.functions";
import type { RecordCursor } from "@/lib/production";
import { btnQuiet } from "./styles";
/** Saved exchanges stay separate from the current conversation; nothing is sent to AI automatically. */
export function ConsultationHistory() {
  const read = useServerFn(getConsultations);
  const [rows, setRows] = useState<{ id: string; prompt: string; response: string; at: string }[]>([]);
  const [cursor, setCursor] = useState<RecordCursor | null>(null);
  const [opened, setOpened] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const more = async () => {
    setBusy(true);
    setError(null);
    try { const res = await read({ data: cursor ? { cursor } : {} }); if (!res.ok) throw new Error(res.reason); setRows(old => [...old, ...res.conversations]); setCursor(res.nextCursor); setOpened(true); }
    catch { setError("Saved conversations could not be loaded. Try again."); toast.error("Saved conversations could not be loaded. Try again."); }
    finally { setBusy(false); }
  };
  return <section aria-label="Saved conversations" className="surface mt-8 p-5 sm:p-6">
    <h2 className="heading text-xl">Saved conversations</h2>
    <p className="mt-1 text-sm text-muted-foreground">Your previous exchanges, separate from this conversation.</p>
    {busy && !opened && <div aria-busy className="mt-4 grid gap-3"><Bone className="h-12 rounded-xl" /><Bone className="h-12 rounded-xl" /></div>}
    {error && <p role="alert" className="mt-4 text-sm text-zone-danger">{error}</p>}
    {opened && rows.length === 0 && !error && <p className="my-4 text-sm text-muted-foreground">No saved conversations yet. Ask a question above to start.</p>}
    <div className="divide-y">{rows.map(row => {
      const preview = row.prompt.replace(/\s+/g, " ").trim();
      return (
        <details key={row.id} className="group py-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-3 rounded-lg text-sm font-medium outline-hidden focus-visible:ring-2 focus-visible:ring-ring [&::-webkit-details-marker]:hidden">
            <span className="line-clamp-2 min-w-0 flex-1 break-words">{preview}</span>
            <span className="flex shrink-0 items-center gap-2 text-xs font-normal text-muted-foreground">
              <span className="num">{fmtDate(row.at)}</span>
              <ChevronDown aria-hidden size={15} className="transition-transform duration-200 group-open:rotate-180 motion-reduce:transition-none" />
            </span>
          </summary>
          <div className="mt-3 space-y-2.5">
            {preview !== row.prompt.trim() && (
              <p className="whitespace-pre-wrap break-words rounded-xl bg-secondary/50 px-3 py-2 text-xs leading-relaxed text-foreground">
                {row.prompt}
              </p>
            )}
            <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{row.response}</p>
          </div>
        </details>
      );
    })}</div>
    {(!opened || cursor) && <button disabled={busy} type="button" onClick={() => void more()} className={`${btnQuiet} mt-4 min-h-11`}>{busy ? "Loading conversations..." : opened ? "Load more conversations" : "View saved conversations"}</button>}
  </section>;
}
