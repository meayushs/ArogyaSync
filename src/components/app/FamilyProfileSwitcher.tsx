import { Check, ChevronDown, Users } from "lucide-react";
import { OriginPopover } from "@/components/craft/OriginPopover";
import { RELATIONSHIP_LABEL } from "@/lib/health/family";
import { useHealth } from "@/lib/health/store";
import { cn } from "@/lib/utils";
import { Link } from "@tanstack/react-router";

/** Compact accessible Family Profile switcher in AppShell header (desktop & mobile). */
export function FamilyProfileSwitcher({ className }: { className?: string }) {
  const { familyProfiles, activeProfile, activeProfileId, switchProfile, isDemo } = useHealth();
  if (isDemo || familyProfiles.length === 0 || !activeProfile) return null;

  const isNonSelf = !activeProfile.isDefault && activeProfile.relationship !== "self";
  const label = activeProfile.name.trim() || RELATIONSHIP_LABEL[activeProfile.relationship];

  return (
    <OriginPopover
      label="Switch family profile"
      side="bottom"
      align="end"
      trigger={
        <button
          type="button"
          data-profile-switcher
          aria-label={`Active profile: ${label}. Switch family profile`}
          className={cn(
            "tap relative inline-flex h-9 max-w-[10.5rem] items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:max-w-[7.5rem] max-md:px-2",
            isNonSelf
              ? "border-zone-borderline/50 bg-zone-borderline-tint text-zone-borderline"
              : "border-border/80 bg-secondary/75 text-foreground hover:border-primary/40",
            className,
          )}
        >
          <Users aria-hidden size={13} strokeWidth={1.9} className="shrink-0" />
          <span className="min-w-0 truncate">{label}</span>
          <ChevronDown aria-hidden size={12} strokeWidth={1.9} className="shrink-0 opacity-70" />
        </button>
      }
    >
      {(close) => (
        <div role="menu" aria-label="Family profiles" className="grid gap-1">
          <div className="px-2 pb-1 text-[11px] font-medium uppercase tracking-[0.05em] text-muted-foreground">
            Active member
          </div>
          {familyProfiles.map((p) => {
            const active = p.id === activeProfileId;
            const display = p.name.trim() || RELATIONSHIP_LABEL[p.relationship];
            return (
              <button
                key={p.id}
                type="button"
                role="menuitemradio"
                aria-checked={active}
                onClick={() => {
                  switchProfile(p.id);
                  close();
                }}
                className={cn(
                  "flex min-h-10 w-full items-center justify-between gap-2 rounded-xl px-2.5 py-2 text-left text-sm outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11",
                  active ? "bg-secondary font-medium text-foreground" : "text-muted-foreground hover:bg-secondary/60 hover:text-foreground",
                )}
              >
                <span className="min-w-0">
                  <span className="block truncate text-foreground">{display}</span>
                  <span className="block text-[11px] text-muted-foreground">
                    {RELATIONSHIP_LABEL[p.relationship]}
                  </span>
                </span>
                {active && <Check aria-hidden size={15} strokeWidth={2.2} className="shrink-0 text-primary" />}
              </button>
            );
          })}
          <div className="mt-1 border-t border-border/70 pt-1.5">
            <Link
              to="/settings"
              onClick={close}
              className="flex min-h-9 w-full items-center justify-center rounded-full border border-input bg-card px-3 text-xs font-medium text-foreground outline-hidden transition-colors hover:bg-secondary focus-visible:ring-2 focus-visible:ring-ring max-md:min-h-11"
            >
              Manage family profiles
            </Link>
          </div>
        </div>
      )}
    </OriginPopover>
  );
}
