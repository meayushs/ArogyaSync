import { format } from "date-fns";
import { ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import type { Zone } from "@/lib/health/types";
import { ZONE_COLOR, ZONE_LABEL, ZONE_TINT } from "@/lib/health/zones";

export interface TrendPoint {
  id: string;
  t: number;
  value: number;
  secondary?: number;
  label: string;
}

interface DotProps {
  cx?: number;
  cy?: number;
  payload?: TrendPoint;
}

const MONO = "var(--font-mono)";
const tick = { fontSize: 11, fontFamily: MONO, fill: "var(--muted-foreground)" } as const;

/** Time series over dashed threshold bands. Dots take the colour of the band they sit in; click one to inspect it. */
export function TrendChart({
  points,
  thresholds,
  zoneOf,
  days,
  floor,
  ceiling,
  selectedId,
  onSelect,
  height = 320,
}: {
  points: TrendPoint[];
  /** [borderline starts, danger starts] on the y axis. */
  thresholds: [number, number];
  zoneOf: (value: number) => Zone;
  days: number;
  floor: number;
  ceiling: number;
  selectedId?: string | undefined;
  onSelect?: (id: string) => void;
  height?: number;
}) {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);

  const stepDays = days <= 7 ? 1 : 5;
  const ticks: number[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + stepDays)) {
    ticks.push(new Date(d).setHours(12, 0, 0, 0));
  }

  const data = points.filter((p) => p.t >= start.getTime() && p.t <= end.getTime()).sort((a, b) => a.t - b.t);
  const values = data.flatMap((p) => (p.secondary !== undefined ? [p.value, p.secondary] : [p.value]));
  const yMin = Math.floor(Math.min(floor, ...values) / 10) * 10;
  const yMax = Math.ceil(Math.max(ceiling, ...values) / 10) * 10;
  const [t1, t2] = thresholds;
  const bandLabel = (zone: Zone) => ({
    value: ZONE_LABEL[zone].toUpperCase(),
    position: "insideTopRight" as const,
    fontSize: 10,
    fontFamily: MONO,
    letterSpacing: 1,
    fill: ZONE_COLOR[zone],
    offset: 8,
  });

  if (!data.length) {
    return (
      <div style={{ height }} className="grid place-items-center rounded-lg border border-dashed text-sm text-muted-foreground">
        No readings in this period yet.
      </div>
    );
  }

  return (
    <div style={{ height }} className="w-full [&_.recharts-surface]:overflow-visible [&_.recharts-wrapper]:outline-hidden">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={[start.getTime(), end.getTime()]}
            ticks={ticks}
            tickFormatter={(t: number) => format(new Date(t), days <= 7 ? "EEE" : "dd MMM")}
            axisLine={false}
            tickLine={false}
            tick={tick}
            tickMargin={10}
          />
          <YAxis
            domain={[yMin, yMax]}
            ticks={[yMin, t1, t2, yMax]}
            axisLine={false}
            tickLine={false}
            tick={tick}
            width={44}
            allowDataOverflow
          />
          <ReferenceArea y1={yMin} y2={t1} fill={ZONE_TINT.normal} fillOpacity={1} stroke="none" label={bandLabel("normal")} />
          <ReferenceArea y1={t1} y2={t2} fill={ZONE_TINT.borderline} fillOpacity={1} stroke="none" label={bandLabel("borderline")} />
          <ReferenceArea y1={t2} y2={yMax} fill={ZONE_TINT.danger} fillOpacity={1} stroke="none" label={bandLabel("danger")} />
          <ReferenceLine y={t1} stroke={ZONE_COLOR.borderline} strokeDasharray="5 5" strokeWidth={1} />
          <ReferenceLine y={t2} stroke={ZONE_COLOR.danger} strokeDasharray="5 5" strokeWidth={1} />
          <Line dataKey="secondary" type="monotone" stroke="var(--muted-foreground)" strokeOpacity={0.45} strokeWidth={1} dot={false} activeDot={false} isAnimationActive={false} connectNulls />
          <Line
            dataKey="value"
            type="monotone"
            stroke="var(--foreground)"
            strokeWidth={1.25}
            activeDot={false}
            animationDuration={500}
            dot={(raw: unknown) => {
              const { cx, cy, payload } = raw as DotProps;
              if (cx === undefined || cy === undefined || !payload) return <g key="empty" />;
              const selected = payload.id === selectedId;
              const color = ZONE_COLOR[zoneOf(payload.value)];
              return (
                <g
                  key={payload.id}
                  role="button"
                  tabIndex={0}
                  aria-label={payload.label}
                  aria-pressed={selected}
                  onClick={() => onSelect?.(payload.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect?.(payload.id);
                    }
                  }}
                  className="cursor-pointer outline-hidden [&:focus-visible>circle:last-child]:stroke-foreground"
                >
                  <circle cx={cx} cy={cy} r={12} fill="transparent" />
                  {selected && <circle cx={cx} cy={cy} r={9} fill={color} fillOpacity={0.18} />}
                  <circle cx={cx} cy={cy} r={selected ? 5.5 : 4} fill={color} stroke="var(--card)" strokeWidth={1.5} style={{ transition: "r 160ms ease" }} />
                </g>
              );
            }}
          />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

export function BandLegend({ items }: { items: { zone: Zone; range: string }[] }) {
  return (
    <ul className="flex flex-wrap gap-x-5 gap-y-1.5 text-xs text-muted-foreground">
      {items.map((item) => (
        <li key={item.zone} className="flex items-center gap-2">
          <span className="h-0 w-4 border-t border-dashed" style={{ borderColor: ZONE_COLOR[item.zone] }} />
          <span style={{ color: ZONE_COLOR[item.zone] }} className="font-medium">
            {ZONE_LABEL[item.zone]}
          </span>
          <span className="num">{item.range}</span>
        </li>
      ))}
    </ul>
  );
}
