import { useServerFn } from "@tanstack/react-start";
import { ChevronDown } from "lucide-react";
import { useMemo, useState } from "react";
import { Bone, Handoff } from "@/components/craft/Handoff";
import { OriginMenu } from "@/components/craft/OriginMenu";
import { fmtDate } from "@/lib/health/format";
import { fallbackExplain, type LabExplanation } from "@/lib/health/kaya";
import { isDoc } from "@/lib/health/snapshot";
import { useHealth } from "@/lib/health/store";
import { METRICS, systolicZone } from "@/lib/health/zones";
import { explainLab } from "@/lib/kaya.functions";
import { ZoneBadge } from "./ZoneBadge";
import { btnPrimary, btnQuiet } from "./styles";

const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Turns the out-of-range values on a saved report into plain-language notes. */
export function LabExplainer() {
  const { entries } = useHealth();
  const explain = useServerFn(explainLab);
  const docs = useMemo(() => entries.filter(isDoc), [entries]);
  const [docId, setDocId] = useState<string | null>(null);
  const [state, setState] = useState<{ id: string; loading: boolean; result: LabExplanation | null; live: boolean } | null>(null);
  const doc = docs.find((d) => d.id === docId) ?? docs[0];

  if (!doc) {
    return (
      <section className="surface p-6">
        <div className="eyebrow">Lab report explainer</div>
        <p className="mt-3 text-sm text-muted-foreground">Scan or save a lab report first. Its values will be explained here.</p>
      </section>
    );
  }

  const flagged = [
    ...(doc.systolic !== undefined && systolicZone(doc.systolic) !== "normal" ? [{ label: "Systolic BP", value: `${doc.systolic} mmHg`, zone: systolicZone(doc.systolic) }] : []),
    ...doc.metrics
      .map((m) => ({ label: METRICS[m.key].label, value: `${m.value} ${METRICS[m.key].unit}`, zone: METRICS[m.key].zone(m.value) }))
      .filter((m) => m.zone !== "normal"),
  ];
  const current = state?.id === doc.id ? state : null;

  const run = async () => {
    setState({ id: doc.id, loading: true, result: null, live: false });
    const values = [
      ...(doc.systolic !== undefined ? [`Systolic BP ${doc.systolic} mmHg (${systolicZone(doc.systolic)})`] : []),
      ...doc.metrics.map((m) => `${METRICS[m.key].label} ${m.value} ${METRICS[m.key].unit} (${METRICS[m.key].zone(m.value)}, target ${METRICS[m.key].target})`),
    ].join("; ");
    const [res] = await Promise.all([explain({ data: { values } }).catch(() => null), pause(800)]);
    const result = res?.ok ? res.explanation : fallbackExplain(doc.metrics, doc.systolic);
    setState({ id: doc.id, loading: false, result, live: Boolean(res?.ok) });
  };

  return (
    <section aria-labelledby="explainer-title" className="surface p-5 sm:p-6">
      <div className="eyebrow">Lab report explainer</div>
      <h2 id="explainer-title" className="mt-1.5 font-serif text-3xl leading-tight">
        Your report, in plain words
      </h2>

      <div className="mt-5 grid gap-3">
        <OriginMenu
          align="start"
          label="Choose a report"
          trigger={
            <button type="button" className={`${btnQuiet} h-12 w-full justify-between`}>
              <span className="min-w-0 text-left">
                <span className="block truncate">{doc.title}</span>
              </span>
              <span className="flex shrink-0 items-center gap-2">
                <span className="num text-xs text-muted-foreground">{fmtDate(doc.at)}</span>
                <ChevronDown size={14} strokeWidth={1.5} className="text-muted-foreground" />
              </span>
            </button>
          }
          items={docs.map((d) => ({ label: d.title, hint: fmtDate(d.at), checked: d.id === doc.id, onSelect: () => setDocId(d.id) }))}
        />

        <ul className="flex flex-wrap gap-2">
          {flagged.length === 0 && <li className="text-sm text-muted-foreground">All values on this report are within range.</li>}
          {flagged.map((f) => (
            <li key={f.label} className="flex items-center gap-2 rounded-full border bg-background py-1 pl-3 pr-1 text-xs">
              <span className="text-muted-foreground">{f.label}</span>
              <span className="num">{f.value}</span>
              <ZoneBadge zone={f.zone} className="h-5 px-2 text-[11px]" />
            </li>
          ))}
        </ul>

        {!current && (
          <button type="button" className={btnPrimary} onClick={() => void run()}>
            Explain this report
          </button>
        )}
      </div>

      {current && (
        <Handoff
          className="mt-6 border-t pt-5"
          loading={current.loading}
          skeleton={
            <div className="grid gap-5">
              <div className="grid gap-2">
                <Bone className="w-full" />
                <Bone className="w-4/5" />
              </div>
              {flagged.map((f) => (
                <div key={f.label} className="grid gap-2 border-l-2 border-border pl-4">
                  <Bone className="h-3 w-40" />
                  <Bone className="w-full" />
                  <Bone className="w-3/4" />
                </div>
              ))}
            </div>
          }
        >
          {current.result && (
            <div className="grid gap-5 text-[15px] leading-relaxed">
              <p>{current.result.summary}</p>
              {current.result.items.map((item) => (
                <div key={item.label} className="grid gap-1 border-l-2 border-border pl-4">
                  <div className="num text-xs text-muted-foreground">{item.label}</div>
                  <p>{item.text}</p>
                </div>
              ))}
              <p className="text-xs text-muted-foreground">
                {current.live ? "Explained by KayaSaiyam AI." : "Explained from KayaSaiyam's reference notes."} Take the report itself to your doctor.
              </p>
            </div>
          )}
        </Handoff>
      )}
    </section>
  );
}
