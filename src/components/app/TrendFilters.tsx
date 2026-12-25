import * as PopoverPrimitive from "@radix-ui/react-popover";
import { format } from "date-fns";
import { CalendarRange, RotateCcw, SlidersHorizontal } from "lucide-react";
import { useState, type ReactNode } from "react";
import { caretCls } from "@/components/craft/Caret";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import {
  RANGE_KEYS,
  RANGE_LABEL,
  TREND_METRICS,
  TREND_METRIC_LABEL,
  TREND_SOURCES,
  TREND_SOURCE_LABEL,
  TREND_STATUS_LABEL,
  activeFilterCount,
  customRangeProblem,
  dayText,
  parseDay,
  toggleMetric,
  type RangeChoice,
  type RangeKey,
  type TimeWindow,
  type TrendFilters,
} from "@/lib/health/trends";
import type { Zone } from "@/lib/health/types";
import { cn } from "@/lib/utils";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

const STATUSES: (Zone | "all")[] = ["all", "normal", "borderline", "danger"];
const popoverCls = "z-50 rounded-2xl border bg-popover p-4 text-popover-foreground shadow-pop outline-hidden";
const focusRing = "outline-hidden focus-visible:ring-2 focus-visible:ring-ring";

function Chip({ on, onClick, children, radio }: { on: boolean; onClick: () => void; children: ReactNode; radio?: boolean }) {
  return (
    <button
      type="button"
      {...(radio ? { role: "radio", "aria-checked": on } : { "aria-pressed": on })}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors max-md:h-11 max-md:px-4 max-md:text-[13px]",
        focusRing,
        on ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-muted-foreground hover:text-foreground",
      )}
    >
      {children}
    </button>
  );
}

/** The three filters: which values, where they came from, and which band they sit in. */
function FilterGroups({ filters, onChange, stacked }: { filters: TrendFilters; onChange: (next: TrendFilters) => void; stacked?: boolean }) {
  const allMetrics = filters.metrics.length === 0;
  const group = cn("flex min-w-0 gap-2", stacked ? "flex-col" : "items-center");
  const chips = "flex flex-wrap gap-1.5";
  const label = "shrink-0 text-xs text-muted-foreground";
  return (
    <>
      <div className={group}>
        <span className={label} id={stacked ? "tf-metric-m" : "tf-metric"}>
          Vital / Metric
        </span>
        <div role="group" aria-labelledby={stacked ? "tf-metric-m" : "tf-metric"} className={chips}>
          <Chip on={allMetrics} onClick={() => onChange({ ...filters, metrics: [] })}>
            All
          </Chip>
          {TREND_METRICS.map((m) => (
            <Chip key={m} on={!allMetrics && filters.metrics.includes(m)} onClick={() => onChange({ ...filters, metrics: toggleMetric(filters.metrics, m) })}>
              {TREND_METRIC_LABEL[m]}
            </Chip>
          ))}
        </div>
      </div>
      <div className={group}>
        <span className={label}>Data Source</span>
        <div role="radiogroup" aria-label="Data Source" className={chips}>
          {(["all", ...TREND_SOURCES] as const).map((src) => (
            <Chip key={src} radio on={filters.source === src} onClick={() => onChange({ ...filters, source: src })}>
              {TREND_SOURCE_LABEL[src]}
            </Chip>
          ))}
        </div>
      </div>
      <div className={group}>
        <span className={label}>Status</span>
        <div role="radiogroup" aria-label="Status" className={chips}>
          {STATUSES.map((st) => (
            <Chip key={st} radio on={filters.status === st} onClick={() => onChange({ ...filters, status: st })}>
              {TREND_STATUS_LABEL[st]}
            </Chip>
          ))}
        </div>
      </div>
    </>
  );
}

/** From and To dates with a calendar, checked before they are applied. */
function CustomRange({ active, window, onApply }: { active: boolean; window: TimeWindow; onApply: (from: string, to: string) => void }) {
  const [open, setOpen] = useState(false);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [tried, setTried] = useState(false);
  // The calendar page follows whichever date was last typed or picked.
  const [month, setMonth] = useState(() => new Date());
  const today = dayText(Date.now());
  const problem = customRangeProblem(from, to);
  const a = parseDay(from);
  const b = parseDay(to);

  return (
    <Popover
      open={open}
      onOpenChange={(next) => {
        if (next) {
          // Opens on the range now on screen, so a small adjustment is one tap.
          setFrom(dayText(window.start));
          setTo(dayText(Math.min(window.end, Date.now())));
          setMonth(new Date(Math.min(window.end, Date.now())));
          setTried(false);
        }
        setOpen(next);
      }}
    >
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={active ? `Custom range, ${format(window.start, "d MMM yyyy")} to ${format(window.end, "d MMM yyyy")}` : "Custom range"}
          className={cn(
            "num inline-flex h-9 shrink-0 snap-start items-center gap-1.5 whitespace-nowrap rounded-full border px-3.5 text-[13px] font-semibold transition-colors max-md:h-11",
            focusRing,
            active ? "border-primary bg-primary text-primary-foreground" : "border-input bg-card text-muted-foreground hover:text-foreground",
          )}
        >
          <CalendarRange {...ic} />
          {active ? `${format(window.start, "d MMM")} – ${format(window.end, "d MMM yy")}` : "Custom Range"}
        </button>
      </PopoverTrigger>
      <PopoverContent align="end" sideOffset={10} collisionPadding={12} data-focus-popover aria-label="Custom range" className={cn(popoverCls, "w-[min(20rem,calc(100vw-1.5rem))] max-h-(--radix-popover-content-available-height) overflow-y-auto")}>
        <form
          className="grid gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            setTried(true);
            if (problem) return;
            onApply(from, to);
            setOpen(false);
          }}
        >
          <div className="grid grid-cols-2 gap-2">
            <label className="grid gap-1 text-xs text-muted-foreground">
              From
              <input type="date" value={from} max={to || today} onChange={(e) => {
                  setFrom(e.target.value);
                  const day = parseDay(e.target.value);
                  if (day) setMonth(day);
                }} className={cn(inputCls, "num h-10 px-2.5 max-md:h-11")} />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              To
              <input type="date" value={to} min={from || undefined} max={today} onChange={(e) => {
                  setTo(e.target.value);
                  const day = parseDay(e.target.value);
                  if (day) setMonth(day);
                }} className={cn(inputCls, "num h-10 px-2.5 max-md:h-11")} />
            </label>
          </div>
          <Calendar
            mode="range"
            numberOfMonths={1}
            {...(a ? { selected: { from: a, ...(b && b.getTime() >= a.getTime() ? { to: b } : {}) } } : {})}
            month={month}
            onMonthChange={setMonth}
            disabled={{ after: new Date() }}
            onSelect={(range) => {
              setFrom(range?.from ? dayText(range.from) : "");
              setTo(range?.to ? dayText(range.to) : "");
            }}
            className="mx-auto bg-transparent p-0"
          />
          {tried && problem && (
            <p role="alert" className="text-xs leading-relaxed text-zone-danger">
              {problem}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <button type="button" className={cn(btnQuiet, "h-9")} onClick={() => setOpen(false)}>
              Cancel
            </button>
            <button type="submit" className={cn(btnPrimary, "h-9 max-md:h-11")}>
              Apply range
            </button>
          </div>
        </form>
        <PopoverPrimitive.Arrow asChild>
          <span className={caretCls} />
        </PopoverPrimitive.Arrow>
      </PopoverContent>
    </Popover>
  );
}

/** Time range pills, the custom range, and the filters of the Vitals Trends page. */
export function TrendFilterBar({
  choice,
  window,
  filters,
  onRange,
  onCustom,
  onFilters,
  onReset,
}: {
  choice: RangeChoice;
  window: TimeWindow;
  filters: TrendFilters;
  onRange: (key: RangeKey) => void;
  onCustom: (from: string, to: string) => void;
  onFilters: (next: TrendFilters) => void;
  onReset: () => void;
}) {
  const count = activeFilterCount(filters);
  const reset = count > 0 && (
    <button type="button" onClick={onReset} className={cn(btnQuiet, "h-8 shrink-0 gap-1.5 px-3 text-xs max-md:h-11")}>
      <RotateCcw size={14} strokeWidth={1.5} />
      Reset
    </button>
  );

  return (
    <section aria-label="Time range and filters" data-trend-filters className="surface mb-8 p-3 sm:p-4">
      <div className="momentum-strip no-scrollbar -mx-1 flex snap-x items-center gap-2 overflow-x-auto px-1 py-1 md:flex-wrap md:justify-between md:overflow-visible">
        <div role="radiogroup" aria-label="Time range" className="inline-flex shrink-0 rounded-full border bg-secondary p-1">
          {RANGE_KEYS.map((key) => {
            const on = choice === key;
            return (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={on}
                onClick={() => onRange(key)}
                className={cn(
                  "num inline-flex h-8 min-w-11 snap-start items-center justify-center rounded-full px-3 text-[13px] font-semibold transition-colors max-md:h-10 max-md:min-w-12",
                  focusRing,
                  on ? "bg-primary text-primary-foreground shadow-knob" : "text-muted-foreground hover:text-foreground",
                )}
              >
                {RANGE_LABEL[key]}
              </button>
            );
          })}
        </div>
        <CustomRange active={choice === "custom"} window={window} onApply={onCustom} />
      </div>

      {/* Wide screens show every filter inline. */}
      <div className="mt-3 hidden flex-wrap items-center gap-x-6 gap-y-2.5 border-t pt-3 md:flex">
        <FilterGroups filters={filters} onChange={onFilters} />
        {reset && <div className="ml-auto">{reset}</div>}
      </div>

      {/* Phones keep them behind one button, so the charts stay near the top. */}
      <div className="mt-2 flex items-center justify-between gap-2 border-t pt-2 md:hidden">
        <Popover>
          <PopoverTrigger asChild>
            <button type="button" className={cn(btnQuiet, "gap-2")}>
              <SlidersHorizontal {...ic} />
              Filters
              {count > 0 && (
                <span data-filter-count className="num grid h-5 min-w-5 place-items-center rounded-full bg-primary px-1.5 text-[11px] font-semibold text-primary-foreground">
                  {count}
                </span>
              )}
            </button>
          </PopoverTrigger>
          <PopoverContent align="start" sideOffset={10} collisionPadding={12} data-focus-popover aria-label="Filters" className={cn(popoverCls, "grid w-[calc(100vw-1.5rem)] max-w-sm gap-4 overflow-y-auto max-h-(--radix-popover-content-available-height)")}>
            <FilterGroups stacked filters={filters} onChange={onFilters} />
            <PopoverPrimitive.Arrow asChild>
              <span className={caretCls} />
            </PopoverPrimitive.Arrow>
          </PopoverContent>
        </Popover>
        {reset}
      </div>
    </section>
  );
}
