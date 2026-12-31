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
  const raw = row.range.trim();
  if (row.id === "spo2" && raw === "95 or above") return "95% or higher";
  if (!raw || raw === "–" || raw === "-") return "No standard range";
  return row.unit ? `${raw} ${row.unit}` : raw;
}

/** Equal-weight summary cards, one per panel of the checkup. */
export function PanelCards({ panels, active }: { panels: PanelSummary[]; active: MetricGroup }) {
  const [openGroup, setOpenGroup] = useState<MetricGroup | null>(null);
  const detail = panels.find((p) => p.group === openGroup);
  const DetailIcon = detail ? PANEL_ICON[detail.group] : Activity;
  const measured = panels.reduce((sum, p) => sum + p.measured, 0);
  const inRange = panels.reduce((sum, p) => sum + p.inRange, 0);
  const recorded = panels.filter((p) => p.measured > 0).length;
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
                  "surface group relative flex h-full flex-col justify-between p-5 outline-hidden transition-[border-color,box-shadow] hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring sm:p-6",
                  active === p.group && "border-primary/60 max-md:ring-1 max-md:ring-primary/50",
                )}
              >
                <div>
                  <div className="mb-4 flex items-center justify-between gap-2">
                    <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-royal">
                      <Icon size={18} strokeWidth={1.75} />
                    </span>
                    {p.zone ? (
                      <ZoneBadge
                        zone={p.zone}
                        label={p.measured > 0 && p.inRange === 0 ? "Needs Attention" : undefined}
                        className="h-6 shrink-0 px-2.5 text-[11px]"
                      />
                    ) : (
                      <span className="shrink-0 text-[11px] text-muted-foreground">Unlogged</span>
                    )}
                  </div>
                  <h3 className="mb-4 text-[17px] font-semibold leading-snug tracking-tight">{p.label}</h3>
                  <dl className="divide-y divide-border/70">
                    {shown.map((r) => (
                      <div
                        key={r.id}
                        className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 py-2.5 first:pt-0 last:pb-0"
                      >
                        <dt className="truncate text-xs text-muted-foreground">{r.label}</dt>
                        <dd className="flex items-center gap-2">
                          <span
                            className={cn(
                              "num whitespace-nowrap text-sm font-semibold leading-none",
                              r.zone && r.zone !== "normal"
                                ? zoneText(r.zone)
                                : r.value
                                  ? "text-foreground"
                                  : "text-muted-foreground",
                            )}
                          >
                            {r.value ?? "–"}
                          </span>
                          <span
                            className={cn(
                              "size-2 shrink-0 rounded-full",
                              r.zone ? `bg-current ${zoneText(r.zone)}` : "bg-input",
                            )}
                            aria-hidden
                          />
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
                <div className="mt-6 border-t border-border/70 pt-4 text-xs text-muted-foreground">
                  <div className="mb-1.5 flex items-center justify-between gap-2 font-brand text-[11px]">
                    <span>
                      {p.measured ? (
                        <>
                          <span className="num">{p.inRange}</span> of <span className="num">{p.measured}</span> in range
                        </>
                      ) : (
                        <>
                          <span className="num">{p.rows.length}</span> values to record
                        </>
                      )}
                    </span>
                    <span className="num font-semibold text-foreground">
                      {p.measured ? `${Math.round((p.inRange / p.measured) * 100)}%` : "0%"}
                    </span>
                  </div>
                  <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                    <div
                      className="h-full w-full origin-left rounded-full bg-royal transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                      style={{ transform: `scaleX(${p.measured ? p.inRange / p.measured : 0})` }}
                    />
                    <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-4">
                      <span className="border-r border-card/80" />
                      <span className="border-r border-card/80" />
                      <span className="border-r border-card/80" />
                      <span />
                    </div>
                  </div>
                </div>
              </Link>
            </li>
          );
        })}
        <li className="sm:col-span-2 lg:col-span-4">
          <Link to="/kaya" aria-label="Health summary, open KayaSaiyam AI" className="surface group relative flex h-full flex-col justify-between gap-5 p-5 outline-hidden transition-[border-color,box-shadow] hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring sm:p-6">
            <div className="flex flex-col gap-5 lg:flex-row lg:items-center lg:justify-between lg:gap-8">
              <div className="flex min-w-0 items-center justify-between gap-3 lg:shrink-0">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="grid size-10 shrink-0 place-items-center rounded-full bg-secondary text-royal">
                    <ClipboardList size={18} strokeWidth={1.75} aria-hidden />
                  </span>
                  <div className="min-w-0">
                    <h3 className="truncate text-[17px] font-semibold tracking-tight">Health summary</h3>
                    <p className="text-xs text-muted-foreground">Open KayaSaiyam AI for guidance</p>
                  </div>
                </div>
                <ChevronRight size={16} strokeWidth={1.75} aria-hidden className="shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none lg:hidden" />
              </div>
              <dl className="grid flex-1 grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4 lg:gap-x-8">
                {[
                  ["Panels recorded", `${recorded} of ${panels.length}`],
                  ["Values recorded", measured],
                  ["Within range", inRange],
                  ["Outside range", measured - inRange],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="truncate text-xs text-muted-foreground">{label}</dt>
                    <dd className="num mt-1 whitespace-nowrap text-lg font-semibold leading-none text-foreground">{value}</dd>
                  </div>
                ))}
              </dl>
              <ChevronRight size={16} strokeWidth={1.75} aria-hidden className="hidden shrink-0 text-muted-foreground transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none lg:block" />
            </div>
            <div className="border-t border-border/70 pt-4 text-xs text-muted-foreground">
              <div className="mb-1.5 flex items-center justify-between gap-2 font-brand text-[11px]">
                <span>In-range readings</span>
                <span className="num font-semibold text-foreground">
                  {measured ? `${inRange}/${measured} (${Math.round((inRange / measured) * 100)}%)` : "0/0 (0%)"}
                </span>
              </div>
              <div className="relative h-1.5 w-full overflow-hidden rounded-full bg-secondary">
                <div
                  className="h-full w-full origin-left rounded-full bg-primary transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
                  style={{ transform: `scaleX(${measured ? inRange / measured : 0})` }}
                />
                <div aria-hidden className="pointer-events-none absolute inset-0 grid grid-cols-4">
                  <span className="border-r border-card/80" />
                  <span className="border-r border-card/80" />
                  <span className="border-r border-card/80" />
                  <span />
                </div>
              </div>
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
                    {r.zone && <ZoneBadge zone={r.zone} metric={r.id} className="h-5 px-2 text-[11px]" />}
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
            <tr className="eyebrow border-b text-[11px]">
              <th scope="col" className="px-4 py-2.5 font-normal sm:px-6 max-md:sticky max-md:left-0 max-md:z-[1] max-md:max-w-36 max-md:border-r max-md:border-border/60 max-md:bg-card dark:max-md:bg-surface-mobile">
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
                <th scope="row" className="px-4 py-3 font-normal sm:px-6 max-md:sticky max-md:left-0 max-md:z-[1] max-md:max-w-36 max-md:border-r max-md:border-border/60 max-md:bg-card dark:max-md:bg-surface-mobile">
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
                    <ZoneBadge zone={r.zone} metric={r.id} className="h-5 px-2 text-[11px]" />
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
