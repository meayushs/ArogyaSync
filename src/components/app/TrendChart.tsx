import { format } from "date-fns";
import { ComposedChart, Line, ReferenceArea, ReferenceLine, ResponsiveContainer, XAxis, YAxis } from "recharts";
import { useIsMobile } from "@/hooks/use-mobile";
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

const NUM = "var(--font-num)";
const tick = { fontSize: 11, fontWeight: 500, fontFamily: NUM, fill: "var(--muted-foreground)" } as const;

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
  formatY,
}: {
  points: TrendPoint[];
  /** [borderline starts, danger starts] on the y axis. Left out for a value with no bands. */
  thresholds?: [number, number];
  /** Colours each dot by its band; without it every dot is royal blue. */
  zoneOf?: (value: number) => Zone;
  days: number;
  floor: number;
  ceiling: number;
  selectedId?: string | undefined;
  onSelect?: (id: string) => void;
  height?: number;
  /** Writes the y-axis numbers in another unit; the data itself is unchanged. */
  formatY?: (value: number) => string;
}) {
  const end = new Date();
  end.setHours(23, 59, 59, 999);
  const start = new Date(end);
  start.setDate(start.getDate() - (days - 1));
  start.setHours(0, 0, 0, 0);

  // Phones get a shorter chart, fewer and shorter date labels so they never collide, and a finger-sized area around each point.
  const phone = useIsMobile();
  const chartHeight = phone ? Math.min(height, 260) : height;
  const stepDays = phone ? phoneTickStep(days) : days <= 7 ? 1 : 5;
  const ticks: number[] = [];
  for (let d = new Date(start); d <= end; d.setDate(d.getDate() + stepDays)) {
    ticks.push(new Date(d).setHours(12, 0, 0, 0));
  }

  const data = points.filter((p) => p.t >= start.getTime() && p.t <= end.getTime()).sort((a, b) => a.t - b.t);
  const values = data.flatMap((p) => (p.secondary !== undefined ? [p.value, p.secondary] : [p.value]));
  const yMin = Math.floor(Math.min(floor, ...values) / 10) * 10;
  const yMax = Math.ceil(Math.max(ceiling, ...values) / 10) * 10;
  const [t1, t2] = thresholds ?? [];

  if (!data.length) {
    return (
      <div style={{ height: chartHeight }} className="grid place-items-center rounded-lg border border-dashed text-sm text-muted-foreground">
        No readings in this period yet.
      </div>
    );
  }

  return (
    <div style={{ height: chartHeight }} className="w-full [&_.recharts-surface]:overflow-visible [&_.recharts-wrapper]:outline-hidden">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: -8 }}>
          <XAxis
            dataKey="t"
            type="number"
            scale="time"
            domain={[start.getTime(), end.getTime()]}
            ticks={ticks}
            tickFormatter={(t: number) => format(new Date(t), days <= 7 ? "EEE" : phone ? "d MMM" : "dd MMM")}
            axisLine={false}
            tickLine={false}
            tick={tick}
            tickMargin={10}
          />
          <YAxis
            domain={[yMin, yMax]}
            ticks={t1 !== undefined && t2 !== undefined ? [yMin, t1, t2, yMax] : [yMin, (yMin + yMax) / 2, yMax]}
            {...(formatY ? { tickFormatter: formatY } : {})}
            axisLine={false}
            tickLine={false}
            tick={tick}
            width={44}
            allowDataOverflow
          />
          {/* Each band is its own child: the chart does not look inside a fragment. */}
          {t1 !== undefined && <ReferenceArea y1={yMin} y2={t1} fill={ZONE_TINT.normal} fillOpacity={1} stroke="none" />}
          {t1 !== undefined && t2 !== undefined && <ReferenceArea y1={t1} y2={t2} fill={ZONE_TINT.borderline} fillOpacity={1} stroke="none" />}
          {t2 !== undefined && <ReferenceArea y1={t2} y2={yMax} fill={ZONE_TINT.danger} fillOpacity={1} stroke="none" />}
          {t1 !== undefined && <ReferenceLine y={t1} stroke={ZONE_COLOR.borderline} strokeDasharray="5 5" strokeWidth={1} />}
          {t2 !== undefined && <ReferenceLine y={t2} stroke={ZONE_COLOR.danger} strokeDasharray="5 5" strokeWidth={1} />}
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
              const color = zoneOf ? ZONE_COLOR[zoneOf(payload.value)] : "var(--primary)";
              return (
                <g
                  key={payload.id}
                  {...(onSelect ? { role: "button", tabIndex: 0, "aria-pressed": selected } : { role: "img" })}
                  aria-label={payload.label}
                  onClick={() => onSelect?.(payload.id)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      onSelect?.(payload.id);
                    }
                  }}
                  className={`${onSelect ? "cursor-pointer " : ""}outline-hidden [&:focus-visible>circle:last-child]:stroke-foreground`}
                >
                  <circle cx={cx} cy={cy} r={phone ? 22 : 12} fill="transparent" />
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

/** Days between date labels on a phone-width chart: at most four labels across the axis. */
export function phoneTickStep(days: number) {
  return Math.max(2, Math.ceil(days / 4));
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
