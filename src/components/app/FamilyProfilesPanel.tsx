import * as CheckboxPrimitive from "@radix-ui/react-checkbox";
import { useServerFn } from "@tanstack/react-start";
import { Check, LoaderCircle, Trash2, UserPlus, Users } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { addFamilyProfile, revokeMemberProfile } from "@/lib/family.functions";
import { RELATIONSHIP_LABEL, type ConsentMethod, type ProfileRelationship } from "@/lib/health/family";
import { useHealth } from "@/lib/health/store";
import { cn } from "@/lib/utils";
import { Card } from "./ProfileForm";
import { btnPrimary, btnQuiet, ic, inputCls } from "./styles";

const MEMBER_RELATIONS: Exclude<ProfileRelationship, "self">[] = [
  "mother",
  "father",
  "spouse",
  "child",
  "other",
];

/** Family Profile management with explicit consent attestation and immediate RLS revocation. */
export function FamilyProfilesPanel() {
  const { familyProfiles, activeProfileId, switchProfile, refreshFamilyProfiles, familyEnabled, isDemo } = useHealth();
  const createFn = useServerFn(addFamilyProfile);
  const revokeFn = useServerFn(revokeMemberProfile);

  const [name, setName] = useState("");
  const [relationship, setRelationship] = useState<Exclude<ProfileRelationship, "self">>("mother");
  const [age, setAge] = useState("");
  const [consentMethod, setConsentMethod] = useState<Exclude<ConsentMethod, "self_account">>("written_verbal_attestation");
  const [attested, setAttested] = useState(false);
  const [busy, setBusy] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault();
    if (isDemo || !familyEnabled) return;
    if (name.trim().length < 2) {
      setError("Enter the family member's name.");
      return;
    }
    const years = age.trim() === "" ? null : Number(age);
    if (years !== null && (!Number.isInteger(years) || years < 1 || years > 120)) {
      setError("Enter a valid age between 1 and 120.");
      return;
    }
    if (!attested) {
      setError("Confirm consent attestation before creating a family member profile.");
      return;
    }
    setError(null);
    setBusy(true);
    try {
      const res = await createFn({
        data: {
          name: name.trim(),
          relationship,
          age: years,
          sex: null,
          bloodGroup: null,
          consentMethod,
          consentAttested: true,
        },
      });
      if (!res.ok) {
        setError("Could not create family profile. Check your connection and try again.");
        return;
      }
      setName("");
      setAge("");
      setAttested(false);
      await refreshFamilyProfiles();
      switchProfile(res.profile.id);
      toast.success(`Switched to ${res.profile.name}`);
    } catch {
      setError("Could not create family profile right now.");
    } finally {
      setBusy(false);
    }
  };

  const handleRevoke = async (id: string, memberName: string) => {
    if (isDemo || !familyEnabled) return;
    setRevokingId(id);
    try {
      const res = await revokeFn({ data: { profileId: id } });
      if (!res.ok) {
        toast.error("Could not revoke access for that profile.");
        return;
      }
      await refreshFamilyProfiles();
      toast.success(`Consent revoked for ${memberName}`);
    } catch {
      toast.error("Could not revoke access right now.");
    } finally {
      setRevokingId(null);
    }
  };

  return (
    <Card
      title="Family profiles"
      lead="Manage consented health records for parents, spouse, or children. Each profile has isolated Emergency QR links, logs, and reminders enforced by database Row Level Security."
    >
      {!familyEnabled && !isDemo && (
        <p className="mb-4 rounded-xl bg-secondary/70 px-3.5 py-2.5 text-xs leading-relaxed text-muted-foreground">
          Multi-profile support activates once migration 004 is applied in Supabase. Your Self
          profile continues to work normally.
        </p>
      )}

      <ul className="divide-y divide-border/70">
        {familyProfiles.map((p) => {
          const isCurrent = p.id === activeProfileId;
          const display = p.name.trim() || RELATIONSHIP_LABEL[p.relationship];
          return (
            <li key={p.id} className="flex flex-wrap items-center justify-between gap-3 py-3 first:pt-0">
              <div className="flex min-w-0 items-center gap-3">
                <span className="grid size-9 shrink-0 place-items-center rounded-full bg-secondary text-primary">
                  <Users size={16} strokeWidth={1.75} aria-hidden />
                </span>
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-foreground">
                    {display}{" "}
                    <span className="text-xs font-normal text-muted-foreground">
                      · {RELATIONSHIP_LABEL[p.relationship]}
                    </span>
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {p.isDefault ? "Primary account owner" : "Consented profile"}
                  </p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {isCurrent ? (
                  <span className="inline-flex h-8 items-center gap-1 rounded-full bg-zone-normal-tint px-3 text-xs font-medium text-zone-normal">
                    <Check size={13} strokeWidth={2.2} aria-hidden />
                    Active
                  </span>
                ) : (
                  <button
                    type="button"
                    className={cn(btnQuiet, "h-9 px-3.5 text-xs max-md:h-11")}
                    onClick={() => switchProfile(p.id)}
                  >
                    Switch
                  </button>
                )}
                {!p.isDefault && (
                  <button
                    type="button"
                    disabled={revokingId === p.id || isDemo || !familyEnabled}
                    aria-label={`Revoke consent for ${display}`}
                    className={cn(btnQuiet, "h-9 px-3 text-xs text-zone-danger hover:bg-zone-danger-tint max-md:h-11")}
                    onClick={() => void handleRevoke(p.id, display)}
                  >
                    {revokingId === p.id ? (
                      <LoaderCircle size={13} className="animate-spin motion-reduce:animate-none" />
                    ) : (
                      <Trash2 size={13} strokeWidth={1.75} aria-hidden />
                    )}
                    Revoke
                  </button>
                )}
              </div>
            </li>
          );
        })}
      </ul>

      {familyEnabled && !isDemo && (
        <form onSubmit={(e) => void handleAdd(e)} className="mt-6 grid gap-4 border-t border-border/70 pt-5">
          <div className="flex items-center gap-2 font-brand text-sm font-semibold text-foreground">
            <UserPlus size={16} strokeWidth={1.8} className="text-primary" aria-hidden />
            Add family member
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="grid gap-1 text-xs text-muted-foreground">
              Name
              <input
                className={inputCls}
                value={name}
                maxLength={80}
                placeholder="e.g. Sunita"
                onChange={(e) => setName(e.target.value)}
              />
            </label>
            <div className="grid gap-1 text-xs text-muted-foreground">
              <span>Relationship</span>
              <Select value={relationship} onValueChange={(v) => setRelationship(v as Exclude<ProfileRelationship, "self">)}>
                <SelectTrigger className="h-11 rounded-2xl bg-card text-foreground">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {MEMBER_RELATIONS.map((rel) => (
                    <SelectItem key={rel} value={rel}>
                      {RELATIONSHIP_LABEL[rel]}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
            <label className="grid gap-1 text-xs text-muted-foreground">
              Age (optional)
              <input
                className={`${inputCls} num`}
                inputMode="numeric"
                value={age}
                onChange={(e) => setAge(e.target.value.replace(/\D/g, "").slice(0, 3))}
                placeholder="58"
              />
            </label>
          </div>
          <div className="grid gap-1 text-xs text-muted-foreground sm:max-w-sm">
            <span>Consent basis</span>
            <Select
              value={consentMethod}
              onValueChange={(v) => setConsentMethod(v as Exclude<ConsentMethod, "self_account">)}
            >
              <SelectTrigger className="h-11 rounded-2xl bg-card text-foreground">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="written_verbal_attestation">
                  Explicit consent from adult family member
                </SelectItem>
                <SelectItem value="guardian_attestation">
                  Parent / lawful guardian consent (under 18)
                </SelectItem>
              </SelectContent>
            </Select>
          </div>
          <label
            htmlFor="family-consent-attest"
            className="flex min-h-11 cursor-pointer items-start gap-3 py-1 text-xs leading-relaxed text-muted-foreground"
          >
            <CheckboxPrimitive.Root
              id="family-consent-attest"
              checked={attested}
              onCheckedChange={(v) => setAttested(v === true)}
              className="mt-0.5 grid size-[18px] shrink-0 place-items-center rounded-[6px] border-[1.5px] border-primary/40 bg-card outline-hidden transition-colors focus-visible:ring-2 focus-visible:ring-ring data-[state=checked]:border-primary data-[state=checked]:bg-primary data-[state=checked]:text-primary-foreground"
            >
              <CheckboxPrimitive.Indicator className="grid place-items-center text-current">
                <Check size={12} strokeWidth={2.75} />
              </CheckboxPrimitive.Indicator>
            </CheckboxPrimitive.Root>
            <span>
              I confirm this family member has given explicit permission (or I am the lawful parent/guardian) for me to store and manage their health records in ArogyaSync.
            </span>
          </label>
          {error && (
            <p role="alert" className="text-xs font-medium text-zone-danger">
              {error}
            </p>
          )}
          <div className="flex justify-end">
            <button type="submit" disabled={busy} className={btnPrimary}>
              {busy && <LoaderCircle {...ic} className="animate-spin motion-reduce:animate-none" />}
              Create consented profile
            </button>
          </div>
        </form>
      )}
    </Card>
  );
}
