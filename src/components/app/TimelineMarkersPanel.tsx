import { format } from "date-fns";
import { CalendarClock, Plus, Trash2, X } from "lucide-react";
import { useState } from "react";
import {
  MARKER_DISCLAIMER,
  computeBeforeAfterStats,
  type TimelineEventKind,
  type TimelineMarkerCluster,
} from "@/lib/health/timeline-markers";
import { localDate } from "@/lib/health/medications";
import { cn } from "@/lib/utils";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

const KIND_LABEL: Record<TimelineEventKind, string> = {
  medication_start: "Started medicine",
  medication_stop: "Stopped / paused",
  dose_change: "Dose changed",
  habit: "Tracked habit",
};

/** Touch-friendly marker strip + Before/After comparison card (strictly non-causal). */
export function TimelineMarkersPanel({
  clusters,
  selected,
  onSelect,
  readings,
  metricLabel,
  metricUnit,
  canAddHabit,
  onAddHabit,
  onDeleteEvent,
}: {
  clusters: readonly TimelineMarkerCluster[];
  selected: TimelineMarkerCluster | null;
  onSelect: (cluster: TimelineMarkerCluster | null) => void;
  readings: readonly { t: number; value: number }[];
  metricLabel: string;
  metricUnit: string;
  canAddHabit: boolean;
  onAddHabit: (input: { label: string; detail: string; eventDate: string }) => Promise<boolean>;
  onDeleteEvent?: (id: string) => void;
}) {
  const [adding, setAdding] = useState(false);
  const [label, setLabel] = useState("");
  const [detail, setDetail] = useState("");
  const [eventDate, setEventDate] = useState(localDate());
  const [saving, setSaving] = useState(false);

  const stats = selected ? computeBeforeAfterStats(readings, selected.t) : null;
  const fmtWin = (a: number, b: number) =>
    `${format(new Date(a), "d MMM")}–${format(new Date(b), "d MMM")}`;

  const submitHabit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!label.trim()) return;
    setSaving(true);
    const ok = await onAddHabit({ label: label.trim(), detail: detail.trim(), eventDate });
    setSaving(false);
    if (ok) {
      setLabel("");
      setDetail("");
      setAdding(false);
    }
  };

  return (
    <div className="mt-4 grid gap-3 border-t border-border/70 pt-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
          <CalendarClock size={14} strokeWidth={1.8} className="text-primary" aria-hidden />
          <span>Timeline markers ({clusters.length})</span>
        </div>
        {canAddHabit && (
          <button
            type="button"
            onClick={() => setAdding((v) => !v)}
            className={cn(btnQuiet, "h-8 px-3 text-xs max-md:h-10")}
          >
            <Plus size={13} strokeWidth={2} aria-hidden />
            {adding ? "Cancel" : "Add habit marker"}
          </button>
        )}
      </div>

      {adding && (
        <form
          onSubmit={(e) => void submitHabit(e)}
          className="grid gap-3 rounded-xl border border-border/80 bg-secondary/45 p-3.5 sm:grid-cols-4"
        >
          <input
            aria-label="Habit or event label"
            className={cn(inputCls, "bg-card sm:col-span-2")}
            placeholder="e.g. Started 30-min evening walk"
            value={label}
            maxLength={80}
            onChange={(e) => setLabel(e.target.value)}
          />
          <input
            aria-label="Event date"
            type="date"
            max={localDate()}
            className={cn(inputCls, "num bg-card")}
            value={eventDate}
            onChange={(e) => setEventDate(e.target.value)}
          />
          <button type="submit" disabled={saving || !label.trim()} className={cn(btnPrimary, "h-11")}>
            Save marker
          </button>
          <input
            aria-label="Optional note"
            className={cn(inputCls, "bg-card sm:col-span-4")}
            placeholder="Optional note (e.g. 5 days/week)"
            value={detail}
            maxLength={160}
            onChange={(e) => setDetail(e.target.value)}
          />
        </form>
      )}

      {clusters.length === 0 ? (
        <p className="text-xs text-muted-foreground">
          No medication or habit markers inside this date window.
        </p>
      ) : (
        <div className="flex flex-wrap gap-2">
          {clusters.map((c) => {
            const active = selected?.id === c.id;
            const summary =
              c.events.length === 1
                ? c.events[0]!.label
                : `${c.events.length} events on ${format(new Date(c.t), "d MMM")}`;
            return (
              <button
                key={c.id}
                type="button"
                aria-pressed={active}
                onClick={() => onSelect(active ? null : c)}
                className={cn(
                  "inline-flex min-h-9 max-w-full items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border/80 bg-secondary/70 text-foreground hover:border-primary/45",
                )}
              >
                <span className="num shrink-0 opacity-80">{format(new Date(c.t), "d MMM")}</span>
                <span className="min-w-0 truncate">{summary}</span>
              </button>
            );
          })}
        </div>
      )}

      {selected && stats && (
        <div
          role="region"
          aria-label="Timeline marker details"
          data-marker-detail
          className="grid gap-3 rounded-2xl border border-border/80 bg-secondary/45 p-4"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="min-w-0 space-y-1">
              {selected.events.map((ev) => (
                <div key={ev.id} className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-card px-2 py-0.5 text-[11px] font-medium text-primary">
                    {KIND_LABEL[ev.kind]}
                  </span>
                  <span className="text-sm font-semibold text-foreground">{ev.label}</span>
                  <span className="num text-xs text-muted-foreground">
                    · {format(new Date(selected.t), "d MMM yyyy")}
                  </span>
                  {ev.detail && <span className="text-xs text-muted-foreground">({ev.detail})</span>}
                  {onDeleteEvent && !ev.id.startsWith("med-start:") && (
                    <button
                      type="button"
                      aria-label={`Remove ${ev.label}`}
                      onClick={() => onDeleteEvent(ev.id)}
                      className="tap inline-flex size-6 items-center justify-center rounded-full text-muted-foreground hover:text-zone-danger"
                    >
                      <Trash2 size={12} aria-hidden />
                    </button>
                  )}
                </div>
              ))}
            </div>
            <button
              type="button"
              aria-label="Close marker details"
              onClick={() => onSelect(null)}
              className="tap grid size-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card hover:text-foreground"
            >
              <X {...ic} />
            </button>
          </div>

          <dl className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <div className="rounded-xl bg-card p-3">
              <dt className="text-[11px] text-muted-foreground">Before ({metricLabel})</dt>
              <dd className="num mt-1 text-base font-bold text-foreground">
                {stats.before ? `${stats.before.mean} ${metricUnit}` : "Not enough readings yet"}
              </dd>
              {stats.before && (
                <dd className="num mt-0.5 text-[11px] text-muted-foreground">
                  n={stats.before.count} · {fmtWin(stats.before.startTs, stats.before.endTs)}
                </dd>
              )}
            </div>
            <div className="rounded-xl bg-card p-3">
              <dt className="text-[11px] text-muted-foreground">After ({metricLabel})</dt>
              <dd className="num mt-1 text-base font-bold text-foreground">
                {stats.after ? `${stats.after.mean} ${metricUnit}` : "Not enough readings yet"}
              </dd>
              {stats.after && (
                <dd className="num mt-0.5 text-[11px] text-muted-foreground">
                  n={stats.after.count} · {fmtWin(stats.after.startTs, stats.after.endTs)}
                </dd>
              )}
            </div>
            <div className="rounded-xl bg-card p-3">
              <dt className="text-[11px] text-muted-foreground">Raw difference</dt>
              <dd className="num mt-1 text-base font-bold text-foreground">
                {stats.delta !== null
                  ? `${stats.delta > 0 ? `+${stats.delta}` : stats.delta} ${metricUnit}`
                  : "Not enough readings yet"}
              </dd>
            </div>
          </dl>

          <p className="text-[11.5px] leading-relaxed text-muted-foreground">{MARKER_DISCLAIMER}</p>
        </div>
      )}
    </div>
  );
}
