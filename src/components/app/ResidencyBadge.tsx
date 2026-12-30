import { MapPin } from "lucide-react";

/** Subtle, factual Supabase data residency indicator (never exaggerated marketing copy). */
export function ResidencyBadge({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex max-w-full min-w-0 items-center gap-1.5 rounded-full border border-border/80 bg-secondary/60 px-2.5 py-1 text-[11.5px] font-medium text-muted-foreground ${className}`}
      aria-label="Data region: Supabase Mumbai (ap-south-1)"
    >
      <MapPin aria-hidden size={12} strokeWidth={1.85} className="shrink-0 text-primary" />
      <span className="min-w-0 truncate">Data region: Mumbai (ap-south-1)</span>
    </span>
  );
}
