import { PencilLine } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { checkEdits, editableValues, sanitizeSpo2Input, type ValueEdit } from "@/lib/health/edit";
import { entryTitle } from "@/lib/health/format";
import { useHealth } from "@/lib/health/store";
import type { Entry } from "@/lib/health/types";
import { cn } from "@/lib/utils";
import { inputCls } from "./styles";

/** Pop-up for correcting the values of one saved record. */
export function EditMetricModal({ entry, onClose }: { entry: Entry | null; onClose: () => void }) {
  const { editEntry } = useHealth();
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setDraft({});
    setError(null);
  }, [entry?.id]);

  const values = entry ? editableValues(entry) : [];
  const id = (v: { panel: string; key: string }) => `${v.panel}.${v.key}`;

  const save = () => {
    if (!entry) return;
    const edits: ValueEdit[] = [];
    for (const v of values) {
      const typed = draft[id(v)];
      if (typed === undefined) continue;
      if (typed.trim() === "") {
        setError(`Enter a value for ${v.label}.`);
        return;
      }
      const next = Number(typed);
      if (next !== v.value) edits.push({ panel: v.panel, key: v.key, value: next });
    }
    if (!edits.length) {
      onClose();
      return;
    }
    const problem = checkEdits(entry, edits);
    setError(problem);
    if (problem) return;
    editEntry(entry, edits);
    toast("Record updated", { description: `${edits.length} ${edits.length === 1 ? "value was" : "values were"} corrected.` });
    onClose();
  };

  return (
    <RefinedModal
      open={entry !== null}
      onOpenChange={(open) => !open && onClose()}
      icon={<PencilLine size={18} strokeWidth={1.5} />}
      title="Edit metric"
      description={entry ? `Correct any value saved in “${entryTitle(entry)}”. The record keeps its date and every value you leave alone.` : ""}
      action="Save changes"
      onAction={save}
    >
      <ul className="grid gap-px bg-border">
        {values.map((v) => (
          <li key={id(v)} className="grid grid-cols-[minmax(0,1fr)_7rem] items-center gap-3 bg-card px-4 py-2.5 md:grid-cols-[minmax(0,1fr)_7rem_3.5rem] md:px-6">
            <label htmlFor={`edit-${id(v)}`} className="min-w-0">
              <span className="block break-words text-sm">{v.label}</span>
              <span className="num block text-[11px] text-muted-foreground">
                {v.min}–{v.max} allowed
                {v.unit && <span className="md:hidden"> · {v.unit}</span>}
              </span>
            </label>
            <input
              id={`edit-${id(v)}`}
              inputMode="decimal"
              aria-invalid={Boolean(error)}
              value={draft[id(v)] ?? String(v.value)}
              onChange={(e) => {
                const prev = draft[id(v)] ?? String(v.value);
                const value =
                  v.key === "spo2"
                    ? sanitizeSpo2Input(e.target.value, prev)
                    : e.target.value.replace(/[^\d.]/g, "").slice(0, 8);
                setDraft((d) => ({ ...d, [id(v)]: value }));
                setError(null);
              }}
              className={cn(inputCls, "num h-10 font-semibold max-md:h-11")}
            />
            <span className="num truncate text-xs text-muted-foreground max-md:hidden">{v.unit}</span>
          </li>
        ))}
      </ul>
      <p role="alert" className={cn("bg-card px-6 text-sm text-zone-danger", error ? "border-t py-3" : "sr-only")}>
        {error}
      </p>
    </RefinedModal>
  );
}
