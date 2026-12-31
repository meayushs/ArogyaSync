import type { Zone } from "@/lib/health/types";
import { ZONE_COLOR, zoneBadgeLabel } from "@/lib/health/zones";
import { cn } from "@/lib/utils";

const tone: Record<Zone, string> = {
  normal: "bg-zone-normal-tint text-zone-normal",
  borderline: "bg-zone-borderline-tint text-zone-borderline",
  danger: "bg-zone-danger-tint text-zone-danger",
};

export function ZoneBadge({ zone, metric, label, className }: { zone: Zone; metric?: string | undefined; label?: string | undefined; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium", tone[zone], className)}>
      <span aria-hidden className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: ZONE_COLOR[zone] }} />
      {label ?? zoneBadgeLabel(zone, metric)}
    </span>
  );
}

export function zoneText(zone: Zone) {
  return zone === "normal" ? "text-zone-normal" : zone === "borderline" ? "text-zone-borderline" : "text-zone-danger";
}
