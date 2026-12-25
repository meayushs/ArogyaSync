import { useState } from "react";
import { useServerFn } from "@tanstack/react-start";
import { toast } from "sonner";
import { getConsultations } from "@/lib/records.functions";
import type { RecordCursor } from "@/lib/production";
import { btnQuiet } from "./styles";
/** Saved exchanges stay separate from the current conversation; nothing is sent to AI automatically. */
export function ConsultationHistory() {
  const read = useServerFn(getConsultations);
  const [rows, setRows] = useState<{ id: string; prompt: string; response: string; at: string }[]>([]);
  const [cursor, setCursor] = useState<RecordCursor | null>(null);
  const [opened, setOpened] = useState(false), [busy, setBusy] = useState(false);
  const more = async () => {
    setBusy(true);
    try { const res = await read({ data: cursor ? { cursor } : {} }); if (!res.ok) throw new Error(res.reason); setRows(old => [...old, ...res.conversations]); setCursor(res.nextCursor); setOpened(true); }
    catch { toast.error("Saved conversations could not be loaded. Try again."); }
    finally { setBusy(false); }
  };
  return <section aria-label="Saved conversations" className="surface mt-8 p-5 sm:p-6">
    <h2 className="heading text-xl">Saved conversations</h2>
    <p className="mt-1 text-sm text-muted-foreground">Your previous exchanges, separate from this conversation.</p>
    {opened && rows.length === 0 && <p className="my-4 text-sm text-muted-foreground">No saved conversations yet. Ask a question above to start.</p>}
    <div className="divide-y">{rows.map(row => <details key={row.id} className="py-4"><summary className="min-h-11 cursor-pointer break-words text-sm font-medium">{row.prompt}</summary><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-relaxed text-muted-foreground">{row.response}</p></details>)}</div>
    {(!opened || cursor) && <button disabled={busy} type="button" onClick={() => void more()} className={`${btnQuiet} mt-4 min-h-11`}>{busy ? "Loading conversations..." : opened ? "Load more conversations" : "View saved conversations"}</button>}
  </section>;
}
