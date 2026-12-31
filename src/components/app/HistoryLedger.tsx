import { AnimatePresence, motion } from "framer-motion";
import { Activity, ChevronDown, Copy, Eye, EyeOff, FlaskConical, ListFilter, MoreHorizontal, PencilLine, Pill } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { HoldToDelete } from "@/components/craft/HoldToDelete";
import { OriginMenu } from "@/components/craft/OriginMenu";
import { PillPagination } from "@/components/craft/PillPagination";
import { SearchExpand } from "@/components/craft/SearchExpand";
import { entrySearchText, entrySummary, entryTitle, fmtDate, fmtTime } from "@/lib/health/format";
import { useGlucose, useHealth } from "@/lib/health/store";
import type { Entry, Sex, Zone } from "@/lib/health/types";
import { sleepText } from "@/lib/health/watch";
import { METRICS, bpZone, glucoseZone, heartRateZone, worstZone } from "@/lib/health/zones";
import { spring } from "@/lib/motion";
import { RecordCoverage } from "./RecordCoverage";
import { EditMetricModal } from "./EditMetricModal";
import { ZoneBadge, zoneText } from "./ZoneBadge";
import { btnQuiet, ic, iconBtn } from "./styles";

export type HistoryFilter = "all" | "vitals" | "lab" | "prescription";
const FILTERS: { value: HistoryFilter; label: string }[] = [
  { value: "all", label: "All records" },
  { value: "vitals", label: "Vitals" },
  { value: "lab", label: "Lab reports" },
  { value: "prescription", label: "Prescriptions" },
];

function entryZone(e: Entry, sex?: Sex): Zone | null {
  const zones: Zone[] = [];
  if (e.systolic !== undefined) zones.push(bpZone(e.systolic, e.diastolic));
  if (e.kind === "vitals") {
    if (e.glucose !== undefined) zones.push(glucoseZone(e.glucose, e.glucoseType ?? "fasting"));
    if (e.spo2 !== undefined) zones.push(METRICS.spo2.zone(e.spo2));
    if (e.bmi !== undefined) zones.push(METRICS.bmi.zone(e.bmi));
  } else {
    for (const m of e.metrics) zones.push(METRICS[m.key].zone(m.value, sex));
  }
  return zones.length ? worstZone(zones) : null;
}

function entryZoneBadgeMetric(e: Entry, zone: Zone | null): string | undefined {
  if (!zone || zone === "normal" || e.kind !== "vitals") return undefined;
  const otherMatches =
    (e.systolic !== undefined && bpZone(e.systolic, e.diastolic) === zone) ||
    (e.glucose !== undefined && glucoseZone(e.glucose, e.glucoseType ?? "fasting") === zone) ||
    (e.bmi !== undefined && METRICS.bmi.zone(e.bmi) === zone);
  if (otherMatches) return undefined;
  if (e.spo2 !== undefined && METRICS.spo2.zone(e.spo2) === zone) return "spo2";
  return undefined;
}

const KIND_ICON = { vitals: Activity, lab: FlaskConical, prescription: Pill } as const;
const PAGE = 8;

export function HistoryLedger({
  query,
  filter,
  onQuery,
  onFilter,
}: {
  query: string;
  filter: HistoryFilter;
  onQuery: (q: string) => void;
  onFilter: (f: HistoryFilter) => void;
}) {
  const { entries, removeEntry, profile } = useHealth();
  const [openId, setOpenId] = useState<string | null>(null);
  const [wanted, setWanted] = useState(1);
  const [editId, setEditId] = useState<string | null>(null);

  const rows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return entries.filter((e) => (filter === "all" || e.kind === filter) && (!q || entrySearchText(e).includes(q)));
  }, [entries, query, filter]);
  const counts = useMemo(() => {
    const c: Record<HistoryFilter, number> = { all: entries.length, vitals: 0, lab: 0, prescription: 0 };
    for (const e of entries) c[e.kind] += 1;
    return c;
  }, [entries]);
  const active = FILTERS.find((f) => f.value === filter) ?? FILTERS[0];
  const pages = Math.max(1, Math.ceil(rows.length / PAGE));
  const page = Math.min(wanted, pages);

  // A new search or filter starts again from the first page.
  useEffect(() => setWanted(1), [query, filter]);

  return (
    <section aria-labelledby="history-title" className="surface">
      <header className="grid gap-3 border-b px-4 py-4 sm:px-6 md:flex md:flex-wrap md:items-center">
        <div className="mr-auto min-w-0">
          <h2 id="history-title" className="text-xl font-semibold leading-tight tracking-tight">
            Unified history
          </h2>
          <p className="num mt-1 text-sm text-muted-foreground">
            {rows.length} of {entries.length} records
          </p>
        </div>
        {/* Phones: search and filter share a row of their own, so the title never moves when the search opens. */}
        <div className="flex min-w-0 items-center gap-2 md:contents">
        <div className="flex min-w-0 flex-1 md:contents">
        <SearchExpand value={query} onChange={onQuery} label="Search history" placeholder="Search readings, notes, labs" width={232} />
        </div>
        <OriginMenu
          label="Filter records"
          trigger={
            <button type="button" aria-label={`Filter records: ${active?.label ?? "All records"}`} className={btnQuiet}>
              <ListFilter {...ic} />
              <span className="hidden sm:inline">{active?.label}</span>
              <ChevronDown size={14} strokeWidth={1.5} className="text-muted-foreground" />
            </button>
          }
          items={FILTERS.map((f) => ({
            label: f.label,
            checked: f.value === filter,
            hint: String(counts[f.value]),
            onSelect: () => onFilter(f.value),
          }))}
        />
        </div>
      </header>

      {rows.length === 0 ? (
        <div className="px-6 py-14 text-center text-sm text-muted-foreground">
          {entries.length === 0 ? "No records yet. Log a reading or scan a report above." : "No records match this search."}
          {entries.length > 0 && <button type="button" className={`${btnQuiet} mx-auto mt-3 flex min-h-11`} onClick={() => { onQuery(""); onFilter("all"); }}>Reset search and filters</button>}
        </div>
      ) : (
        <ul>
          <AnimatePresence initial={false}>
            {rows.slice((page - 1) * PAGE, page * PAGE).map((e) => {
              const Icon = KIND_ICON[e.kind];
              const zone = entryZone(e, profile.sex);
              const open = openId === e.id;
              const title = entryTitle(e);
              return (
                <motion.li
                  key={e.id}
                  layout="position"
                  initial={{ opacity: 0, height: 0 }}
                  animate={{ opacity: 1, height: "auto" }}
                  exit={{ opacity: 0, height: 0 }}
                  transition={spring}
                  className="overflow-hidden border-b last:border-b-0"
                >
                  <div className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-4 py-3 sm:px-6 max-[399px]:grid-cols-[minmax(0,1fr)_auto]">
                    <span className="grid size-9 place-items-center rounded-full border bg-secondary text-muted-foreground max-[399px]:hidden">
                      <Icon {...ic} />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
                        <span className={e.kind === "vitals" ? "num truncate text-sm font-medium" : "truncate text-sm font-medium"}>{title}</span>
                        {zone && <ZoneBadge zone={zone} metric={entryZoneBadgeMetric(e, zone)} className="h-5 px-2 text-[11px]" />}
                      </div>
                      <div className="mt-0.5 truncate text-xs text-muted-foreground">
                        <span className="num">
                          {fmtDate(e.at)} · {fmtTime(e.at)}
                        </span>
                        {e.kind === "vitals" ? e.note && <span> · {e.note}</span> : <span> · {e.source}</span>}
                      </div>
                    </div>
                    <div className="flex items-center gap-0.5">
                      <OriginMenu
                        label={`Actions for ${title}`}
                        trigger={
                          <button type="button" aria-label={`Actions for ${title}`} className={iconBtn}>
                            <MoreHorizontal {...ic} />
                          </button>
                        }
                        items={[
                          {
                            label: open ? "Hide details" : "View details",
                            icon: open ? <EyeOff {...ic} /> : <Eye {...ic} />,
                            onSelect: () => setOpenId(open ? null : e.id),
                          },
                          {
                            label: "Edit metric",
                            icon: <PencilLine {...ic} />,
                            onSelect: () => setEditId(e.id),
                          },
                          {
                            label: "Copy summary",
                            icon: <Copy {...ic} />,
                            onSelect: () => {
                              void navigator.clipboard?.writeText(entrySummary(e)).then(
                                () => toast("Summary copied"),
                                () => toast.error("Copying is not available in this browser."),
                              );
                            },
                          },
                        ]}
                      />
                      <HoldToDelete
                        label={title}
                        onConfirm={() => {
                          removeEntry(e.id);
                          toast("Record deleted");
                        }}
                      />
                    </div>
                  </div>
                  <AnimatePresence initial={false}>
                    {open && (
                      <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }} exit={{ height: 0, opacity: 0 }} transition={spring} className="overflow-hidden">
                        <Details entry={e} sex={profile.sex} />
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.li>
              );
            })}
          </AnimatePresence>
        </ul>
      )}

      {pages > 1 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t px-4 py-4 sm:px-6">
          <p className="num text-xs text-muted-foreground">
            {(page - 1) * PAGE + 1}–{Math.min(page * PAGE, rows.length)} of {rows.length}
          </p>
          <PillPagination label="History pages" page={page} pages={pages} onPage={setWanted} />
        </div>
      )}

      <RecordCoverage />
      <EditMetricModal entry={entries.find((e) => e.id === editId) ?? null} onClose={() => setEditId(null)} />
    </section>
  );
}

function Details({ entry, sex }: { entry: Entry; sex: Sex | undefined }) {
  const glu = useGlucose();
  const cells: { label: string; value: string; zone?: Zone }[] = [];
  if (entry.systolic !== undefined) {
    cells.push({ label: "Blood pressure", value: `${entry.systolic}/${entry.diastolic ?? "–"} mmHg`, zone: bpZone(entry.systolic, entry.diastolic) });
  }
  if (entry.kind !== "vitals" && entry.heartRate !== undefined) cells.push({ label: "Heart rate", value: `${entry.heartRate} bpm`, zone: heartRateZone(entry.heartRate) });
  if (entry.kind === "vitals") {
    if (entry.glucose !== undefined) {
      const type = entry.glucoseType ?? "fasting";
      cells.push({ label: type === "post" ? "Post-meal glucose" : "Fasting glucose", value: `${glu.show(entry.glucose)} ${glu.label}`, zone: glucoseZone(entry.glucose, type) });
    }
    if (entry.heartRate !== undefined) cells.push({ label: "Heart rate", value: `${entry.heartRate} bpm` });
    if (entry.spo2 !== undefined) cells.push({ label: "SpO2", value: `${entry.spo2} %`, zone: METRICS.spo2.zone(entry.spo2) });
    if (entry.bmi !== undefined) cells.push({ label: "BMI", value: `${entry.bmi} kg/m²`, zone: METRICS.bmi.zone(entry.bmi) });
    if (entry.steps !== undefined) cells.push({ label: "Daily steps", value: `${entry.steps.toLocaleString("en-IN")} steps` });
    if (entry.sleepMinutes !== undefined) cells.push({ label: "Sleep", value: sleepText(entry.sleepMinutes) });
  } else {
    for (const m of entry.metrics) {
      const sugar = m.key === "fasting_glucose" || m.key === "pp_glucose";
      cells.push({ label: METRICS[m.key].label, value: sugar ? `${glu.show(m.value)} ${glu.label}` : `${m.value} ${METRICS[m.key].unit}`, zone: METRICS[m.key].zone(m.value, sex) });
    }
  }
  return (
    <div className="mx-4 mb-4 rounded-xl border border-border/70 bg-secondary/75 px-4 py-3 max-md:border-0 sm:mx-6 sm:ml-[4.5rem]">
      <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
        {cells.map((c) => (
          <div key={c.label} className="min-w-0">
            <dt className="text-[11px] text-muted-foreground">{c.label}</dt>
            <dd className={`num break-words text-sm ${c.zone && c.zone !== "normal" ? zoneText(c.zone) : ""}`}>{c.value}</dd>
          </div>
        ))}
      </dl>
      {entry.kind === "vitals" && entry.note && <p className="mt-3 break-words border-t pt-3 text-sm text-muted-foreground">{entry.note}</p>}
    </div>
  );
}
