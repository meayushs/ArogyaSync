import type { Zone } from "@/lib/health/types";
import { ZONE_COLOR, ZONE_LABEL } from "@/lib/health/zones";
import { cn } from "@/lib/utils";

const tone: Record<Zone, string> = {
  normal: "bg-zone-normal-tint text-zone-normal",
  borderline: "bg-zone-borderline-tint text-zone-borderline",
  danger: "bg-zone-danger-tint text-zone-danger",
};

export function ZoneBadge({ zone, className }: { zone: Zone; className?: string }) {
  return (
    <span className={cn("inline-flex h-6 items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 text-xs font-medium", tone[zone], className)}>
      <span className="size-1.5 shrink-0 rounded-full" style={{ backgroundColor: ZONE_COLOR[zone] }} />
      {zone === "danger" ? "High" : ZONE_LABEL[zone]}
    </span>
  );
}

export function zoneText(zone: Zone) {
  return zone === "normal" ? "text-zone-normal" : zone === "borderline" ? "text-zone-borderline" : "text-zone-danger";
}
