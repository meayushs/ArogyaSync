import { AnimatePresence, motion } from "framer-motion";
import { fmtDate, fmtTime } from "@/lib/health/format";
import { useGlucose } from "@/lib/health/store";
import type { VitalsEntry } from "@/lib/health/types";
import { glucoseZone, systolicZone } from "@/lib/health/zones";
import { ZoneBadge } from "./ZoneBadge";

/** Detail panel for the chart point that was clicked. */
export function ReadingInspector({ entry, focus }: { entry: VitalsEntry | undefined; focus: "bp" | "glucose" }) {
  const glu = useGlucose();
  return (
    <aside aria-live="polite" className="rounded-xl border bg-secondary p-5">
      <div className="eyebrow">Selected reading</div>
      <AnimatePresence mode="wait" initial={false}>
        {entry ? (
          <motion.div key={entry.id} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.16 }}>
            <div className="mt-3 flex flex-wrap items-baseline gap-x-2">
              <span className="num text-4xl leading-none">
                {focus === "bp" ? `${entry.systolic ?? "–"}/${entry.diastolic ?? "–"}` : entry.glucose !== undefined ? glu.show(entry.glucose) : "–"}
              </span>
              <span className="num text-xs text-muted-foreground">{focus === "bp" ? "mmHg" : glu.label}</span>
            </div>
            <div className="mt-3">
              {focus === "bp" && entry.systolic !== undefined && <ZoneBadge zone={systolicZone(entry.systolic)} />}
              {focus === "glucose" && entry.glucose !== undefined && <ZoneBadge zone={glucoseZone(entry.glucose, entry.glucoseType ?? "fasting")} />}
            </div>
            <dl className="mt-5 grid gap-3 border-t pt-4 text-sm">
              <Row label="Logged" value={`${fmtDate(entry.at)}, ${fmtTime(entry.at)}`} mono />
              {focus === "bp" && entry.glucose !== undefined && (
                <Row label={entry.glucoseType === "post" ? "Post-meal glucose" : "Fasting glucose"} value={`${glu.show(entry.glucose)} ${glu.label}`} mono />
              )}
              {focus === "glucose" && entry.systolic !== undefined && <Row label="Blood pressure" value={`${entry.systolic}/${entry.diastolic ?? "–"} mmHg`} mono />}
              {entry.heartRate !== undefined && <Row label="Heart rate" value={`${entry.heartRate} bpm`} mono />}
              <Row label="Meal or activity" value={entry.note ?? "No note added"} />
            </dl>
          </motion.div>
        ) : (
          <motion.p key="none" initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="mt-3 text-sm leading-relaxed text-muted-foreground">
            Click any point on the chart to see the exact reading, when it was taken and the note logged with it.
          </motion.p>
        )}
      </AnimatePresence>
    </aside>
  );
}

function Row({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
  return (
    <div className="grid gap-0.5">
      <dt className="text-[11px] text-muted-foreground">{label}</dt>
      <dd className={mono ? "num" : "leading-snug"}>{value}</dd>
    </div>
  );
}
