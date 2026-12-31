import { z } from "zod";
import { profileFieldsSchema, type ProfileFields, type Settings } from "./profile";

/**
 * Family / Care Profiles domain rules (pure, shared across browser, server, and tests).
 * Every non-Self profile requires explicit consent attestation before data can be stored or read.
 */

export const PROFILE_RELATIONSHIPS = ["self", "mother", "father", "spouse", "child", "other"] as const;
export type ProfileRelationship = (typeof PROFILE_RELATIONSHIPS)[number];

export const RELATIONSHIP_LABEL: Record<ProfileRelationship, string> = {
  self: "Self",
  mother: "Mother",
  father: "Father",
  spouse: "Spouse",
  child: "Child",
  other: "Family member",
};

export const CONSENT_METHODS = [
  "self_account",
  "guardian_attestation",
  "written_verbal_attestation",
] as const;
export type ConsentMethod = (typeof CONSENT_METHODS)[number];

export interface HealthProfileRecord extends ProfileFields {
  id: string;
  ownerUserId: string;
  relationship: ProfileRelationship;
  isDefault: boolean;
  consentConfirmedAt: string;
  consentMethod: ConsentMethod;
  revokedAt: string | null;
  settings: Settings;
}

export const createFamilyProfileSchema = z
  .object({
    name: profileFieldsSchema.shape.name,
    relationship: z.enum(["mother", "father", "spouse", "child", "other"]),
    age: profileFieldsSchema.shape.age.default(null),
    sex: profileFieldsSchema.shape.sex.default(null),
    bloodGroup: profileFieldsSchema.shape.bloodGroup.default(null),
    consentMethod: z.enum(["guardian_attestation", "written_verbal_attestation"]),
    consentAttested: z.literal(true),
  })
  .strict();
export type CreateFamilyProfileInput = z.infer<typeof createFamilyProfileSchema>;

export const ACTIVE_PROFILE_KEY_PREFIX = "arogyasync.activeProfile.";

export function activeProfileStorageKey(userId: string): string {
  return `${ACTIVE_PROFILE_KEY_PREFIX}${userId}`;
}

export function readStoredActiveProfileId(
  userId: string,
  storage: Pick<Storage, "getItem"> | undefined = typeof window === "undefined" ? undefined : window.localStorage,
): string | null {
  if (!storage || !userId) return null;
  try {
    const raw = storage.getItem(activeProfileStorageKey(userId));
    return raw && /^[0-9a-f-]{36}$/i.test(raw) ? raw : null;
  } catch {
    return null;
  }
}

export function writeStoredActiveProfileId(
  userId: string,
  profileId: string,
  storage: Pick<Storage, "setItem"> | undefined = typeof window === "undefined" ? undefined : window.localStorage,
): void {
  if (!storage || !userId) return;
  try {
    storage.setItem(activeProfileStorageKey(userId), profileId);
  } catch {
    // Ignore restricted private browsing storage.
  }
}

/** Resolves which profile is active; falls back strictly to the default Self profile if missing or revoked. */
export function resolveActiveProfile<T extends { id: string; isDefault: boolean; revokedAt: string | null }>(
  profiles: readonly T[],
  requestedId: string | null | undefined,
): T | null {
  const active = profiles.filter((p) => !p.revokedAt);
  if (active.length === 0) return null;
  if (requestedId) {
    const hit = active.find((p) => p.id === requestedId);
    if (hit) return hit;
  }
  return active.find((p) => p.isDefault) ?? active[0] ?? null;
}

/** Pure helper enforcing explicit consent before a non-Self profile can be read or modified. */
export function isProfileAccessAllowed(params: {
  actorUserId: string;
  ownerUserId: string;
  revokedAt: string | null;
  membershipActive: boolean;
}): boolean {
  if (!params.actorUserId || params.revokedAt !== null) return false;
  if (params.actorUserId === params.ownerUserId) return true;
  return params.membershipActive;
}

/** Scopes every TanStack Query key by activeProfileId so switching members never flashes stale data. */
export function scopedProfileKey(
  base: string,
  userId: string,
  profileId: string | null | undefined,
  ...rest: unknown[]
): readonly unknown[] {
  return [base, userId, profileId ?? "self", ...rest] as const;
}

/** Formats the unmistakable non-Self management banner label. */
export function managingBannerLabel(profile: { name: string; relationship: ProfileRelationship; isDefault: boolean } | null): string | null {
  if (!profile || profile.isDefault || profile.relationship === "self") return null;
  const rel = RELATIONSHIP_LABEL[profile.relationship];
  const display = profile.name.trim() || rel;
  return display.toLowerCase() === rel.toLowerCase() ? `Managing: ${rel}` : `Managing: ${display} (${rel})`;
}
