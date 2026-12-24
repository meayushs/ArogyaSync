import { Link } from "@tanstack/react-router";
import { motion } from "framer-motion";
import {
  Activity,
  Bean,
  Droplet,
  Droplets,
  FlaskConical,
  Heart,
  Sun,
  TestTubes,
  type LucideIcon,
} from "lucide-react";
import { fmtDate } from "@/lib/health/format";
import type { PanelSummary } from "@/lib/health/snapshot";
import type { MetricGroup } from "@/lib/health/types";
import { GROUPS } from "@/lib/health/zones";
import { spring } from "@/lib/motion";
import { cn } from "@/lib/utils";
import { ZoneBadge, zoneText } from "./ZoneBadge";

const PANEL_ICON: Record<MetricGroup, LucideIcon> = {
  vitals: Activity,
  glycemic: Droplet,
  lipid: Droplets,
  liver: FlaskConical,
  kidney: Bean,
  cbc: TestTubes,
  thyroid: Sun,
};

/** Equal-weight summary cards, one per panel of the checkup. */
export function PanelCards({ panels, active }: { panels: PanelSummary[]; active: MetricGroup }) {
  return (
    <ul className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-4">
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
              className={cn(
                "surface flex h-full flex-col p-5 outline-hidden transition-colors hover:border-primary/40 focus-visible:ring-2 focus-visible:ring-ring",
                active === p.group && "border-primary/60",
              )}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="grid size-8 place-items-center rounded-full border-[1.5px] border-primary/60 bg-secondary text-primary">
                  <Icon size={15} strokeWidth={1.5} />
                </span>
                <Heart
                  size={18}
                  strokeWidth={1.5}
                  aria-hidden
                  className={p.zone ? zoneText(p.zone) : "text-muted-foreground/50"}
                />
              </div>
              <h3 className="mt-3 text-[15px] font-semibold tracking-tight">{p.label}</h3>
              <div className="mt-2">
                {p.zone ? (
                  <ZoneBadge zone={p.zone} className="h-5 px-2 text-[11px]" />
                ) : (
                  <span className="text-[11px] text-muted-foreground">Not recorded</span>
                )}
              </div>
              <dl className="mt-3 grid gap-2">
                {shown.map((r) => (
                  <div
                    key={r.id}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3"
                  >
                    <dt className="truncate text-[13px] text-muted-foreground">{r.label}</dt>
                    <dd className="flex items-baseline gap-1.5">
                      <span
                        className={cn(
                          "num text-sm",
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
              <div className="mt-auto pt-4 text-[11px] text-muted-foreground">
                <div className="border-t pt-3">
                  {p.measured
                    ? `${p.inRange} of ${p.measured} in range · ${p.at ? fmtDate(p.at) : ""}`
                    : `${p.rows.length} values to record`}
                </div>
              </div>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

/** Tabbed table of every value in one panel, with its reference range and status. */
export function PanelTable({ panels, active }: { panels: PanelSummary[]; active: MetricGroup }) {
  const panel = panels.find((p) => p.group === active) ?? panels[0];
  if (!panel) return null;
  return (
    <section
      id="panels"
      aria-labelledby="panels-title"
      className="surface scroll-mt-28 overflow-hidden"
    >
      <header className="border-b px-4 pt-5 sm:px-6">
        <div className="eyebrow">Reference ranges · WHO and standard clinical</div>
        <h2 id="panels-title" className="mt-1.5 heading text-3xl leading-tight">
          {panel.label}
        </h2>
        <nav aria-label="Checkup panels" className="-mx-1 mt-4 overflow-x-auto pb-3">
          <div className="inline-flex gap-1 px-1 py-1">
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
                    "relative whitespace-nowrap rounded-full px-3 py-1.5 text-[13px] font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                    on ? "text-primary" : "text-muted-foreground hover:text-foreground",
                  )}
                >
                  {on && (
                    <motion.span
                      layoutId="panel-tab"
                      transition={spring}
                      className="absolute inset-0 rounded-full bg-accent"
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
              <th scope="col" className="px-4 py-2.5 font-normal sm:px-6">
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
                <th scope="row" className="px-4 py-3 font-normal sm:px-6">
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
                <td className="num whitespace-nowrap px-3 py-3 text-xs text-muted-foreground">
                  {r.range} {r.unit}
                </td>
                <td className="px-3 py-3">
                  {r.zone ? (
                    <ZoneBadge zone={r.zone} className="h-5 px-2 text-[11px]" />
                  ) : (
                    <span className="text-xs text-muted-foreground">Not recorded</span>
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
