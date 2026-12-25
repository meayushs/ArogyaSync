import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import * as PopoverPrimitive from "@radix-ui/react-popover";
import { format } from "date-fns";
import {
  CalendarRange,
  Check,
  ChevronDown,
  ChevronRight,
  Database,
  ListFilter,
  Minus,
  RotateCcw,
  ShieldCheck,
  Tag,
} from "lucide-react";
import { useState, type ReactNode } from "react";
import { caretCls } from "@/components/craft/Caret";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import {
  RANGE_KEYS,
  RANGE_LABEL,
  TREND_METRICS,
  TREND_METRIC_CATEGORIES,
  TREND_METRIC_COLOR,
  TREND_METRIC_LABEL,
  TREND_METRIC_UNIT,
  TREND_SOURCES,
  TREND_SOURCE_LABEL,
  TREND_STATUS_LABEL,
  activeFilterCount,
  categorySelectionState,
  customRangeProblem,
  dayText,
  parseDay,
  selectedFilterCount,
  toggleCategory,
  toggleMetric,
  type RangeChoice,
  type RangeKey,
  type TimeWindow,
  type TrendCategoryId,
  type TrendFilters,
  type TrendMetric,
} from "@/lib/health/trends";
import type { Zone } from "@/lib/health/types";
import { ZONE_COLOR } from "@/lib/health/zones";
import { cn } from "@/lib/utils";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

type FacetKey = "metrics" | "status" | "source";

const FACETS: readonly { key: FacetKey; label: string; icon: typeof Tag }[] = [
  { key: "metrics", label: "Metrics", icon: Tag },
  { key: "status", label: "Status", icon: ShieldCheck },
  { key: "source", label: "Source", icon: Database },
];

const STATUSES: readonly (Zone | "all")[] = ["all", "normal", "borderline", "danger"];
const STATUS_DESC: Record<Zone | "all", string> = {
  all: "Include every reading and unbanded values",
  normal: "Within the healthy reference band",
  borderline: "Slightly above or below ideal range",
  danger: "Requires closer attention or follow-up",
};
const SOURCE_DESC: Record<(typeof TREND_SOURCES)[number] | "all", string> = {
  all: "Readings from every source",
  manual: "Entered by hand in the app",
  lab: "Extracted from uploaded lab reports",
  watch: "Synced from Google Health",
};

const focusRing = "outline-hidden focus-visible:ring-2 focus-visible:ring-ring";
const popoverCls = "z-50 rounded-2xl border bg-popover text-popover-foreground shadow-pop outline-hidden";

/** Rounded-square tri-state checkbox styled with French Blue (light) / Icy Blue (dark). */
function FilterCheckbox({
  checked,
  onCheckedChange,
  label,
  id,
}: {
  checked: boolean | "indeterminate";
  onCheckedChange: () => void;
  label: string;
  id?: string;
}) {
  return (
    <CheckboxPrimitive.Root
      id={id}
      checked={checked}
      onCheckedChange={onCheckedChange}
      aria-label={label}
      className={cn(
        "grid size-[18px] shrink-0 cursor-pointer place-items-center rounded-[5px] border transition-all duration-150",
        focusRing,
        checked === true || checked === "indeterminate"
          ? "border-primary bg-primary text-primary-foreground"
          : "border-input bg-card hover:border-primary/60",
      )}
    >
      <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
        {checked === "indeterminate" ? <Minus size={12} strokeWidth={2.5} /> : <Check size={12} strokeWidth={2.75} />}
      </CheckboxPrimitive.Indicator>
    </CheckboxPrimitive.Root>
  );
}

/** Right-pane content shared by desktop two-pane popover and mobile bottom sheet. */
function FacetPane({
  facet,
  filters,
  onChange,
  expanded,
  onToggleExpand,
  mobile,
}: {
  facet: FacetKey;
  filters: TrendFilters;
  onChange: (next: TrendFilters) => void;
  expanded: Record<TrendCategoryId, boolean>;
  onToggleExpand: (id: TrendCategoryId) => void;
  mobile?: boolean;
}) {
  const isOverall = filters.metrics.length === 0;

  if (facet === "metrics") {
    return (
      <div className="grid gap-2">
        {/* Top summary row: Overall / All metrics */}
        <div
          className={cn(
            "flex items-center justify-between gap-2 rounded-xl px-2.5",
            mobile ? "min-h-11 py-2" : "py-1.5",
          )}
        >
          <div className="flex min-w-0 items-center gap-2.5">
            <FilterCheckbox
              id={mobile ? "tf-all-m" : "tf-all-d"}
              checked={isOverall}
              onCheckedChange={() => onChange({ ...filters, metrics: [] })}
              label="Overall / All metrics"
            />
            <button
              type="button"
              onClick={() => onChange({ ...filters, metrics: [] })}
              className={cn("flex min-w-0 items-baseline gap-1.5 text-left text-sm outline-hidden", focusRing)}
            >
              <span className={cn(isOverall ? "font-semibold text-foreground" : "font-medium text-foreground")}>
                Overall / All metrics
              </span>
              <span className="num text-xs text-muted-foreground">{TREND_METRICS.length}</span>
            </button>
          </div>
          {!isOverall && (
            <button
              type="button"
              onClick={() => onChange({ ...filters, metrics: [] })}
              className={cn(
                "shrink-0 rounded-md px-1.5 py-0.5 text-xs font-medium text-primary transition-colors hover:bg-primary/10",
                focusRing,
              )}
            >
              Reset to Overall
            </button>
          )}
        </div>

        {/* Grouped collapsible category cards matching the reference layout */}
        {TREND_METRIC_CATEGORIES.map((category) => {
          const open = expanded[category.id];
          const state = categorySelectionState(filters.metrics, category.metrics);
          const checkboxState: boolean | "indeterminate" =
            state === "all" ? true : state === "some" ? "indeterminate" : false;

          return (
            <div
              key={category.id}
              className="rounded-xl border border-border/70 bg-secondary/45 dark:bg-secondary/35"
            >
              <div
                className={cn(
                  "flex items-center justify-between gap-2 px-3",
                  mobile ? "min-h-12 py-2" : "py-2.5",
                )}
              >
                <div className="flex min-w-0 flex-1 items-center gap-2.5">
                  <FilterCheckbox
                    checked={checkboxState}
                    onCheckedChange={() =>
                      onChange({ ...filters, metrics: toggleCategory(filters.metrics, category.metrics) })
                    }
                    label={`${category.label} category`}
                  />
                  <button
                    type="button"
                    aria-expanded={open}
                    onClick={() => onToggleExpand(category.id)}
                    className={cn(
                      "flex min-w-0 flex-1 items-baseline gap-1.5 text-left outline-hidden",
                      focusRing,
                    )}
                  >
                    <span className="truncate text-[13px] font-semibold text-foreground">{category.label}</span>
                    <span className="num text-xs text-muted-foreground">{category.metrics.length}</span>
                  </button>
                </div>
                <button
                  type="button"
                  aria-label={`${open ? "Collapse" : "Expand"} ${category.label}`}
                  aria-expanded={open}
                  onClick={() => onToggleExpand(category.id)}
                  className={cn(
                    "grid size-7 shrink-0 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-card/80 hover:text-foreground max-md:size-9",
                    focusRing,
                  )}
                >
                  <ChevronDown
                    size={15}
                    strokeWidth={1.75}
                    className={cn("transition-transform duration-200", open ? "rotate-180" : "rotate-0")}
                  />
                </button>
              </div>

              <div className="filter-accordion" data-open={open ? "true" : "false"}>
                <div>
                  <ul className="grid gap-0.5 px-3 pb-2.5 pl-9">
                    {category.metrics.map((metric: TrendMetric) => {
                      const checked = filters.metrics.includes(metric);
                      return (
                        <li key={metric}>
                          <div
                            className={cn(
                              "flex items-center gap-2.5 rounded-lg px-2 transition-colors hover:bg-card/75",
                              mobile ? "min-h-11 py-1.5" : "py-1.5",
                              checked && "bg-card/85",
                            )}
                          >
                            <FilterCheckbox
                              checked={checked}
                              onCheckedChange={() =>
                                onChange({ ...filters, metrics: toggleMetric(filters.metrics, metric) })
                              }
                              label={TREND_METRIC_LABEL[metric]}
                            />
                            <button
                              type="button"
                              onClick={() =>
                                onChange({ ...filters, metrics: toggleMetric(filters.metrics, metric) })
                              }
                              className={cn(
                                "flex min-w-0 flex-1 items-center justify-between gap-2 text-left text-[13px] outline-hidden",
                                focusRing,
                              )}
                            >
                              <span className="flex min-w-0 items-center gap-2">
                                <span
                                  aria-hidden
                                  className="size-2 shrink-0 rounded-full"
                                  style={{ backgroundColor: TREND_METRIC_COLOR[metric] }}
                                />
                                <span
                                  className={cn(
                                    "truncate",
                                    checked ? "font-medium text-foreground" : "text-foreground/85",
                                  )}
                                >
                                  {TREND_METRIC_LABEL[metric]}
                                </span>
                              </span>
                              <span className="num shrink-0 text-[11px] text-muted-foreground">
                                {TREND_METRIC_UNIT[metric]}
                              </span>
                            </button>
                          </div>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              </div>
            </div>
          );
        })}
      </div>
    );
  }

  if (facet === "status") {
    return (
      <div role="radiogroup" aria-label="Status filter" className="grid gap-1.5">
        {STATUSES.map((status) => {
          const active = filters.status === status;
          return (
            <button
              key={status}
              type="button"
              role="radio"
              aria-checked={active}
              onClick={() => onChange({ ...filters, status })}
              className={cn(
                "flex w-full items-center gap-3 rounded-xl border px-3 text-left transition-colors",
                mobile ? "min-h-12 py-2.5" : "py-2.5",
                focusRing,
                active
                  ? "border-primary/45 bg-accent text-accent-foreground"
                  : "border-transparent bg-secondary/45 text-foreground/85 hover:bg-secondary/75",
              )}
            >
              <span
                aria-hidden
                className="size-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: status === "all" ? "var(--muted-foreground)" : ZONE_COLOR[status] }}
              />
              <span className="min-w-0 flex-1">
                <span className="block text-[13px] font-medium">{TREND_STATUS_LABEL[status]}</span>
                <span className="block text-[11px] text-muted-foreground">{STATUS_DESC[status]}</span>
              </span>
              {active && <Check size={15} strokeWidth={2.25} className="shrink-0 text-primary" />}
            </button>
          );
        })}
      </div>
    );
  }

  return (
    <div role="radiogroup" aria-label="Data source filter" className="grid gap-1.5">
      {(["all", ...TREND_SOURCES] as const).map((src) => {
        const active = filters.source === src;
        return (
          <button
            key={src}
            type="button"
            role="radio"
            aria-checked={active}
            onClick={() => onChange({ ...filters, source: src })}
            className={cn(
              "flex w-full items-center gap-3 rounded-xl border px-3 text-left transition-colors",
              mobile ? "min-h-12 py-2.5" : "py-2.5",
              focusRing,
              active
                ? "border-primary/45 bg-accent text-accent-foreground"
                : "border-transparent bg-secondary/45 text-foreground/85 hover:bg-secondary/75",
            )}
          >
            <span className="min-w-0 flex-1">
              <span className="block text-[13px] font-medium">{TREND_SOURCE_LABEL[src]}</span>
              <span className="block text-[11px] text-muted-foreground">{SOURCE_DESC[src]}</span>
            </span>
            {active && <Check size={15} strokeWidth={2.25} className="shrink-0 text-primary" />}
          </button>
        );
      })}
    </div>
  );
}

/** From and To dates with a calendar, checked before they are applied. Kept completely independent of Filters. */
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
      <PopoverContent align="end" sideOffset={10} collisionPadding={12} data-focus-popover aria-label="Custom range" className={cn(popoverCls, "w-[min(20rem,calc(100vw-1.5rem))] p-4 max-h-(--radix-popover-content-available-height) overflow-y-auto")}>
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
              <input
                type="date"
                value={from}
                max={to || today}
                onChange={(e) => {
                  setFrom(e.target.value);
                  const day = parseDay(e.target.value);
                  if (day) setMonth(day);
                }}
                className={cn(inputCls, "num h-10 px-2.5 max-md:h-11")}
              />
            </label>
            <label className="grid gap-1 text-xs text-muted-foreground">
              To
              <input
                type="date"
                value={to}
                min={from || undefined}
                max={today}
                onChange={(e) => {
                  setTo(e.target.value);
                  const day = parseDay(e.target.value);
                  if (day) setMonth(day);
                }}
                className={cn(inputCls, "num h-10 px-2.5 max-md:h-11")}
              />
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

/**
 * Toolbar of the Vitals Trends page:
 * - Date Range selector stays completely separate and untouched.
 * - Filters button opens a two-pane categorized popover on desktop and a touch-friendly bottom sheet on mobile.
 */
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
  const [desktopOpen, setDesktopOpen] = useState(false);
  const [mobileOpen, setMobileOpen] = useState(false);
  const [activeFacet, setActiveFacet] = useState<FacetKey>("metrics");
  const [draft, setDraft] = useState<TrendFilters>(filters);
  const [expanded, setExpanded] = useState<Record<TrendCategoryId, boolean>>({
    cardiovascular: true,
    metabolic: true,
    body_activity: true,
  });

  const badgeCount = selectedFilterCount(filters);
  const hasFilters = activeFilterCount(filters) > 0;
  const toggleExpand = (id: TrendCategoryId) => setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));

  const facetHasActive = (f: FacetKey, src: TrendFilters) =>
    f === "metrics" ? src.metrics.length > 0 : f === "status" ? src.status !== "all" : src.source !== "all";

  const triggerInner = (
    <>
      <ListFilter size={15} strokeWidth={1.75} />
      <span>Filters</span>
      {badgeCount > 0 && (
        <span
          data-filter-count
          className="num inline-flex h-5 min-w-5 items-center justify-center rounded-md bg-primary/12 px-1.5 text-[11px] font-semibold text-primary dark:bg-primary/20"
        >
          {badgeCount}
        </span>
      )}
    </>
  );

  const resetBtn = hasFilters && (
    <button
      type="button"
      onClick={onReset}
      className={cn(btnQuiet, "h-9 shrink-0 gap-1.5 px-3 text-xs max-md:h-11")}
    >
      <RotateCcw size={13} strokeWidth={1.6} />
      Reset
    </button>
  );

  const triggerCls = (open: boolean) =>
    cn(
      "inline-flex h-9 shrink-0 items-center gap-2 whitespace-nowrap rounded-xl border bg-card px-3 text-[13px] font-semibold text-foreground transition-all max-md:h-11 max-md:px-3.5",
      focusRing,
      open || hasFilters
        ? "border-primary/60 ring-2 ring-primary/20 hover:border-primary"
        : "border-input hover:border-primary/45 hover:bg-secondary/50",
    );

  return (
    <section aria-label="Time range and filters" data-trend-filters className="surface mb-8 p-3 sm:p-4">
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        {/* Independent Date Range selector (kept completely separate from Filters) */}
        <div className="momentum-strip no-scrollbar -mx-1 flex min-w-0 flex-1 snap-x items-center gap-2 overflow-x-auto px-1 py-0.5 md:flex-none md:overflow-visible">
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

        {/* Desktop separator + two-pane categorized Filters popover */}
        <div className="hidden items-center gap-2 md:flex">
          <span aria-hidden className="mr-1 h-5 w-px bg-border" />
          <Popover
            open={desktopOpen}
            onOpenChange={(next) => {
              if (next) setActiveFacet("metrics");
              setDesktopOpen(next);
            }}
          >
            <PopoverTrigger asChild>
              <button type="button" aria-haspopup="dialog" aria-expanded={desktopOpen} className={triggerCls(desktopOpen)}>
                {triggerInner}
              </button>
            </PopoverTrigger>
            <PopoverContent
              align="end"
              sideOffset={10}
              collisionPadding={16}
              aria-label="Categorized filters"
              className={cn(popoverCls, "w-[min(34rem,calc(100vw-2rem))] overflow-hidden p-0")}
            >
              <div className="flex min-h-[20rem] max-h-[27rem]">
                {/* Left rail: facet navigation */}
                <nav
                  aria-label="Filter dimensions"
                  className="flex w-[11.75rem] shrink-0 flex-col gap-1 border-r bg-secondary/65 p-2 dark:bg-secondary/50"
                >
                  {FACETS.map(({ key, label, icon: Icon }) => {
                    const isActive = activeFacet === key;
                    const hasValue = facetHasActive(key, filters);
                    return (
                      <button
                        key={key}
                        type="button"
                        aria-current={isActive ? "true" : undefined}
                        onClick={() => setActiveFacet(key)}
                        className={cn(
                          "flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left text-[13px] transition-colors",
                          focusRing,
                          isActive
                            ? "bg-card font-semibold text-foreground shadow-xs ring-1 ring-border/70 dark:bg-secondary/80"
                            : "text-muted-foreground hover:bg-card/60 hover:text-foreground",
                        )}
                      >
                        <span className="grid size-4 shrink-0 place-items-center">
                          {hasValue && !isActive ? (
                            <Check size={14} strokeWidth={2.25} className="text-primary" />
                          ) : (
                            <Icon
                              size={14}
                              strokeWidth={1.75}
                              className={hasValue || isActive ? "text-primary" : "text-muted-foreground"}
                            />
                          )}
                        </span>
                        <span className="min-w-0 flex-1 truncate">{label}</span>
                        {isActive && <ChevronRight size={14} strokeWidth={1.75} className="shrink-0 text-muted-foreground" />}
                      </button>
                    );
                  })}
                </nav>

                {/* Right pane: grouped collapsible checklist or facet options */}
                <div className="min-w-0 flex-1 overflow-y-auto p-3">
                  <FacetPane
                    facet={activeFacet}
                    filters={filters}
                    onChange={onFilters}
                    expanded={expanded}
                    onToggleExpand={toggleExpand}
                  />
                </div>
              </div>
              <PopoverPrimitive.Arrow asChild>
                <span className={caretCls} />
              </PopoverPrimitive.Arrow>
            </PopoverContent>
          </Popover>
          {resetBtn}
        </div>
      </div>

      {/* Mobile trigger row: touch-friendly bottom sheet with draft Clear / Apply */}
      <div className="mt-2.5 flex items-center justify-between gap-2 border-t pt-2.5 md:hidden">
        <button
          type="button"
          onClick={() => {
            setDraft(filters);
            setActiveFacet("metrics");
            setMobileOpen(true);
          }}
          className={triggerCls(mobileOpen)}
        >
          {triggerInner}
        </button>
        {resetBtn}
      </div>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent
          side="bottom"
          aria-label="Filters"
          className="flex max-h-[85dvh] flex-col gap-0 overflow-hidden rounded-t-3xl border-t bg-popover p-0 [&>button]:max-md:right-2 [&>button]:max-md:top-2 [&>button]:max-md:grid [&>button]:max-md:size-11 [&>button]:max-md:place-items-center"
        >
          <div className="mx-auto mt-2.5 h-1 w-10 shrink-0 rounded-full bg-border" aria-hidden />
          <SheetHeader className="shrink-0 px-4 pb-3 pt-2 text-left">
            <SheetTitle className="heading text-lg">Filters</SheetTitle>
            <SheetDescription className="text-xs">
              Highlight specific metrics over your Overall Health Points curve.
            </SheetDescription>
          </SheetHeader>

          {/* Horizontal facet pills on mobile */}
          <div className="no-scrollbar flex shrink-0 gap-2 overflow-x-auto border-y bg-secondary/65 px-4 py-2.5 dark:bg-secondary/50">
            {FACETS.map(({ key, label, icon: Icon }) => {
              const isActive = activeFacet === key;
              const hasValue = facetHasActive(key, draft);
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setActiveFacet(key)}
                  className={cn(
                    "inline-flex h-11 shrink-0 items-center gap-2 rounded-full border px-4 text-[13px] font-medium transition-colors",
                    focusRing,
                    isActive
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-input bg-card text-foreground",
                  )}
                >
                  {hasValue && !isActive ? (
                    <Check size={14} strokeWidth={2.25} className="text-primary" />
                  ) : (
                    <Icon size={14} strokeWidth={1.75} />
                  )}
                  <span>{label}</span>
                </button>
              );
            })}
          </div>

          <div className="min-h-0 flex-1 overflow-y-auto px-4 py-3">
            <FacetPane
              mobile
              facet={activeFacet}
              filters={draft}
              onChange={setDraft}
              expanded={expanded}
              onToggleExpand={toggleExpand}
            />
          </div>

          <div className="flex shrink-0 items-center justify-between gap-3 border-t bg-card px-4 py-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
            <button
              type="button"
              onClick={() => setDraft({ metrics: [], source: "all", status: "all" })}
              className={cn(btnQuiet, "h-11 flex-1")}
            >
              Clear
            </button>
            <button
              type="button"
              onClick={() => {
                onFilters(draft);
                setMobileOpen(false);
              }}
              className={cn(btnPrimary, "h-11 flex-1")}
            >
              Apply
              {selectedFilterCount(draft) > 0 ? ` (${selectedFilterCount(draft)})` : ""}
            </button>
          </div>
        </SheetContent>
      </Sheet>
    </section>
  );
}
