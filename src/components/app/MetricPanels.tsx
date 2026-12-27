import { Link } from "@tanstack/react-router";
import { motion, useReducedMotion } from "framer-motion";
import { useState } from "react";
import {
  Activity,
  Bean,
  Droplet,
  Droplets,
  FlaskConical,
  ClipboardList,
  ChevronRight,
  Info,
  Magnet,
  Sun,
  TestTubes,
  type LucideIcon,
} from "lucide-react";
import { OriginPopover } from "@/components/craft/OriginPopover";
import { RefinedModal } from "@/components/craft/RefinedModal";
import { TickedBar } from "@/components/craft/TickedBar";
import { fmtDate } from "@/lib/health/format";
import type { PanelSummary } from "@/lib/health/snapshot";
import type { MetricGroup } from "@/lib/health/types";
import { GROUPS } from "@/lib/health/zones";
import { spring, springSnappy } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { SectionHeader } from "./SectionHeader";
import { ZoneBadge, zoneText } from "./ZoneBadge";

const PANEL_ICON: Record<MetricGroup, LucideIcon> = {
  vitals: Activity,
  glycemic: Droplet,
  lipid: Droplets,
  liver: FlaskConical,
  kidney: Bean,
  cbc: TestTubes,
  thyroid: Sun,
  iron: Magnet,
};

/** Dashboard reference copy only; measured units and clinical ranges stay unchanged. */
function referenceText(row: PanelSummary["rows"][number]) {
  if (row.id === "spo2" && row.range === "95 or above") return "95% or higher";
  if (row.id === "steps" && row.range === "–") return "No standard range";
  return `${row.range} ${row.unit}`;
}

/** Equal-weight summary cards, one per panel of the checkup. */
export function PanelCards({ panels, active }: { panels: PanelSummary[]; active: MetricGroup }) {
  const [openGroup, setOpenGroup] = useState<MetricGroup | null>(null);
  const detail = panels.find((p) => p.group === openGroup);
  const DetailIcon = detail ? PANEL_ICON[detail.group] : Activity;
  const measured = panels.reduce((sum, p) => sum + p.measured, 0);
  const inRange = panels.reduce((sum, p) => sum + p.inRange, 0);
  const recorded = panels.filter((p) => p.measured > 0).length;
  const hasBloodEntries = panels.some(
    (p) => p.group !== "vitals" && p.measured > 0,
  );
  const scoreRows = panels.flatMap((p) =>
    p.rows.filter((r) => r.zone !== undefined && r.id !== "bmi"),
  );
  const scorePct = hasBloodEntries && scoreRows.length
    ? (scoreRows.filter((r) => r.zone === "normal").length / scoreRows.length) * 100
    : 0;
  return (
    <>
      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 md:gap-5 lg:grid-cols-4">
        {panels.map((p) => {
          const shown = p.rows.slice(0, 4);
          const Icon = PANEL_ICON[p.group];
          return (
            <li key={p.group}>
              <Link
                to="/"
                search={{ panel: p.group }}
                resetScroll={false}
                aria-label={`${p.label}, open panel`}
                onClick={() => setOpenGroup(p.group)}
                className={cn(
                  "surface group relative flex h-full flex-col justify-between gap-4 p-5 outline-hidden transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring",
                  active === p.group && "border-primary/60",
                )}
              >
                <div>
                <div className="flex items-center justify-between gap-2">
                  <span className="grid size-8 place-items-center rounded-full border-[1.5px] border-royal/60 bg-secondary text-royal">
                    <Icon size={15} strokeWidth={1.5} />
                  </span>
                  <ChevronRight size={16} strokeWidth={1.5} aria-hidden className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
                </div>
                <h3 className="mt-3 truncate text-base font-semibold tracking-tight">{p.label}</h3>
                <div className="mt-2">
                  {p.zone ? (
                    <ZoneBadge zone={p.zone} className="h-5 px-2 text-[11px]" />
                  ) : (
                    <span className="text-[11px] text-muted-foreground">Not recorded</span>
                  )}
                </div>
                <dl className="mt-4 grid gap-2.5">
                  {shown.map((r) => (
                    <div
                      key={r.id}
                      className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3"
                    >
                      <dt className="truncate text-sm text-muted-foreground">{r.label}</dt>
                      <dd className="flex items-baseline gap-1.5">
                        <span
                          className={cn(
                            "num whitespace-nowrap text-base font-semibold leading-none",
                            r.zone && r.zone !== "normal"
                              ? zoneText(r.zone)
                              : r.value
                                ? ""
                                : "text-muted-foreground",
                          )}
                        >
                          {r.value ?? "–"}
                        </span>
                        <span
                          className={cn(
                            "size-1.5 self-center rounded-full",
                            r.zone ? `bg-current ${zoneText(r.zone)}` : "bg-input",
                          )}
                          aria-hidden
                        />
                      </dd>
                    </div>
                  ))}
                </dl>
                </div>
                <div className="text-xs text-muted-foreground">
                  <div className="grid gap-2.5 border-t pt-3">
                    <TickedBar
                      label={`${p.label}: values in range`}
                      value={p.measured ? (p.inRange / p.measured) * 100 : 0}
                      tone={p.zone ?? "primary"}
                      className="h-3"
                    />
                    <span className="num truncate">
                      {p.measured
                        ? `${p.inRange} of ${p.measured} in range · ${p.at ? fmtDate(p.at) : ""}`
                        : `${p.rows.length} values to record`}
                    </span>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
        <li>
          <Link to="/kaya" aria-label="Health summary, open KayaSaiyam AI" className="surface group relative flex h-full flex-col justify-between gap-4 p-5 outline-hidden transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring">
            <div>
              <div className="flex items-center justify-between gap-2">
              <span className="grid size-8 place-items-center rounded-full border-[1.5px] border-royal/60 bg-secondary text-royal">
                <ClipboardList size={15} strokeWidth={1.5} aria-hidden />
              </span>
              <ChevronRight size={16} strokeWidth={1.5} aria-hidden className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
              </div>
              <h3 className="mt-3 truncate text-base font-semibold tracking-tight">Health summary</h3>
              <p className="mt-2 text-[11px] text-muted-foreground">Across your {panels.length} panels</p>
              <dl className="mt-4 grid gap-2.5">
                {[
                  ["Panels recorded", `${recorded} of ${panels.length}`],
                  ["Values recorded", measured],
                  ["Within range", inRange],
                  ["Outside range", measured - inRange],
                ].map(([label, value]) => (
                  <div key={label} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3">
                    <dt className="truncate text-sm text-muted-foreground">{label}</dt>
                    <dd className="num whitespace-nowrap text-base font-semibold leading-none">{value}</dd>
                  </div>
                ))}
              </dl>
            </div>
            <div className="grid gap-2.5 border-t pt-3 text-xs text-muted-foreground">
              <TickedBar label="Health summary: values in range" value={scorePct} tone="primary" className="h-3" />
              <span>{hasBloodEntries ? "Ask AI about your results" : "Add blood entries to calculate score"}</span>
            </div>
          </Link>
        </li>
      </ul>
      <RefinedModal
        open={detail !== undefined}
        onOpenChange={(open) => !open && setOpenGroup(null)}
        icon={<DetailIcon size={18} strokeWidth={1.5} />}
        title={detail?.label ?? ""}
        description={
          detail?.measured
            ? `${detail.inRange} of ${detail.measured} recorded values are within their reference range${detail.at ? `. Last recorded ${fmtDate(detail.at)}.` : "."}`
            : "Nothing in this panel has been recorded yet."
        }
        action="Done"
        onAction={() => setOpenGroup(null)}
      >
        {detail && (
          <>
            <div className="bg-card px-6 py-4">
              <TickedBar
                label={`${detail.label}: values in range`}
                value={detail.measured ? (detail.inRange / detail.measured) * 100 : 0}
                tone={detail.zone ?? "primary"}
              />
            </div>
            <dl className="grid gap-px border-t bg-border">
              {detail.rows.map((r) => (
                <div
                  key={r.id}
                  className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-4 bg-card px-6 py-2.5"
                >
                  <dt className="min-w-0">
                    <span className="block truncate text-sm">{r.label}</span>
                    <span className="num block text-[11px] text-muted-foreground">
                      ref. {referenceText(r)}
                    </span>
                  </dt>
                  <dd className="flex items-center gap-2.5">
                    <span
                      className={cn(
                        "num text-[15px] font-semibold",
                        r.zone && r.zone !== "normal"
                          ? zoneText(r.zone)
                          : !r.value && "text-muted-foreground",
                      )}
                    >
                      {r.value ?? "–"}
                    </span>
                    {r.zone && <ZoneBadge zone={r.zone} className="h-5 px-2 text-[11px]" />}
                  </dd>
                </div>
              ))}
            </dl>
          </>
        )}
      </RefinedModal>
    </>
  );
}

/** Tabbed table of every value in one panel, with its reference range and status. */
export function PanelTable({ panels, active }: { panels: PanelSummary[]; active: MetricGroup }) {
  const reduced = useReducedMotion();
  const panel = panels.find((p) => p.group === active) ?? panels[0];
  if (!panel) return null;
  return (
    <section
      id="panels"
      aria-labelledby="panels-title"
      className="surface scroll-mt-28 overflow-hidden"
    >
      <header className="border-b px-4 pt-5 sm:px-6">
        <SectionHeader
          id="panels-title"
          title={panel.label}
          subtitle="Every value against its WHO or standard clinical reference range"
        />
        <nav aria-label="Checkup panels" className="momentum-strip no-scrollbar -mx-1 mt-4 overflow-x-auto pb-2">
          <div className="inline-flex items-center rounded-full border bg-secondary p-1">
            {GROUPS.map((g) => {
              const on = g.key === panel.group;
              return (
                <Link
                  key={g.key}
                  to="/"
                  search={{ panel: g.key }}
                  resetScroll={false}
                  replace
                  aria-current={on ? "true" : undefined}
                  className={cn(
                    "relative whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:inline-flex max-md:min-h-10 max-md:items-center",
                    on ? "text-foreground" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId="panel-tab"
                      transition={reduced ? { duration: 0 } : springSnappy}
                      className="absolute inset-0 rounded-full border bg-card shadow-card"
                    />
                  )}
                  <span className="relative">{g.short}</span>
                </Link>
              );
            })}
          </div>
        </nav>
      </header>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[34rem] text-left text-sm">
          <thead>
            <tr className="eyebrow border-b text-[10px]">
              <th scope="col" className="px-4 py-2.5 font-normal sm:px-6 max-md:sticky max-md:left-0 max-md:z-[1] max-md:bg-card">
                Metric
              </th>
              <th scope="col" className="px-3 py-2.5 text-right font-normal">
                Latest
              </th>
              <th scope="col" className="px-3 py-2.5 font-normal">
                Reference range
              </th>
              <th scope="col" className="px-3 py-2.5 font-normal">
                Status
              </th>
              <th scope="col" className="px-4 py-2.5 text-right font-normal sm:px-6">
                Recorded
              </th>
            </tr>
          </thead>
          <tbody>
            {panel.rows.map((r) => (
              <tr key={r.id} className="border-b last:border-b-0">
                <th scope="row" className="px-4 py-3 font-normal sm:px-6 max-md:sticky max-md:left-0 max-md:z-[1] max-md:max-w-36 max-md:bg-card">
                  {r.label}
                </th>
                <td className="whitespace-nowrap px-3 py-3 text-right">
                  <span
                    className={cn(
                      "num text-[15px]",
                      r.zone && r.zone !== "normal"
                        ? zoneText(r.zone)
                        : !r.value
                          ? "text-muted-foreground"
                          : "",
                    )}
                  >
                    {r.value ?? "–"}
                  </span>
                </td>
                <td className="num whitespace-nowrap px-3 py-2 text-xs text-muted-foreground">
                  <span className="flex w-full items-center justify-between gap-2">
                    <span>{referenceText(r)}</span>
                    <OriginPopover
                      label={`Reference range for ${r.label}`}
                      trigger={
                        <button
                          type="button"
                          aria-label={`About the reference range for ${r.label}`}
                          className="relative grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground outline-hidden transition-colors hover:bg-secondary hover:text-primary focus-visible:ring-2 focus-visible:ring-ring data-[state=open]:bg-secondary data-[state=open]:text-primary max-md:size-11"
                        >
                          <Info size={14} strokeWidth={1.5} />
                        </button>
                      }
                    >
                      {(close) => (
                        <div className="font-sans tracking-normal text-foreground">
                          <div className="text-sm font-semibold">{r.label}</div>
                          <dl className="mt-3 grid gap-px overflow-hidden rounded-xl border bg-border text-[13px]">
                            <div className="flex items-baseline justify-between gap-3 bg-card px-3 py-2">
                              <dt className="text-muted-foreground">Reference</dt>
                              <dd className="num font-semibold">
                                {referenceText(r)}
                              </dd>
                            </div>
                            <div className="flex items-baseline justify-between gap-3 bg-card px-3 py-2">
                              <dt className="text-muted-foreground">Your latest</dt>
                              <dd
                                className={cn(
                                  "num font-semibold",
                                  r.zone && r.zone !== "normal" && zoneText(r.zone),
                                )}
                              >
                                {r.value ?? "Not recorded"}
                              </dd>
                            </div>
                          </dl>
                          <p className="mt-3 whitespace-normal text-xs leading-relaxed text-muted-foreground">
                            {r.standardSource === "WHO"
                              ? "Evaluated strictly against official World Health Organization (WHO) cutoffs, adjusted for sex where specified."
                              : "Prioritizes your scanned lab report's biological reference range when available; otherwise falls back to standard clinical ranges adjusted for sex."}
                          </p>
                          <button
                            type="button"
                            onClick={close}
                            className="mt-3 inline-flex h-9 w-full items-center justify-center rounded-full bg-primary max-md:h-11 px-4 text-[13px] font-medium text-primary-foreground outline-hidden transition-colors hover:bg-primary-hover focus-visible:ring-2 focus-visible:ring-ring"
                          >
                            Got it
                          </button>
                        </div>
                      )}
                    </OriginPopover>
                  </span>
                </td>
                <td className="px-3 py-3">
                  {r.zone ? (
                    <ZoneBadge zone={r.zone} className="h-5 px-2 text-[11px]" />
                  ) : (
                    <span className="text-xs text-muted-foreground">{r.value !== undefined ? (r.id === "steps" ? "No goal set" : "No standard range") : "Not recorded"}</span>
                  )}
                </td>
                <td className="num whitespace-nowrap px-4 py-3 text-right text-xs text-muted-foreground sm:px-6">
                  {r.at ? fmtDate(r.at) : "–"}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
