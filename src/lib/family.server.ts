import { DbError, pgErrorCode, withPg, type PgClient } from "./db.server";
import {
  type CreateFamilyProfileInput,
  type HealthProfileRecord,
  type ProfileRelationship,
} from "./health/family";
import { profileFromStored, settingsFromStored } from "./health/profile";
import { attempt, readProfile } from "./records.server";

interface Claims {
  email?: unknown;
  user_metadata?: unknown;
}

interface HealthProfileRow {
  id: string;
  owner_user_id: string;
  full_name: string;
  relationship: ProfileRelationship;
  is_default: boolean;
  age: number | null;
  sex: string | null;
  height_cm: number | null;
  weight_kg: number | null;
  blood_group: string | null;
  conditions: unknown;
  medications: unknown;
  allergies: unknown;
  diet: string | null;
  avatar: string | null;
  settings: unknown;
  consent_confirmed_at: string;
  consent_method: HealthProfileRecord["consentMethod"];
  revoked_at: string | null;
}

const isMissingTable = (err: unknown) => {
  const code = pgErrorCode(err);
  return code === "42P01" || code === "PGRST205" || code === "42703";
};

function mapHealthProfile(row: HealthProfileRow): HealthProfileRecord {
  const stored: Record<string, unknown> = {
    name: row.full_name,
    age: row.age,
    sex: row.sex,
    heightCm: row.height_cm,
    weightKg: row.weight_kg,
    bloodGroup: row.blood_group,
    conditions: row.conditions,
    medications: row.medications,
    allergies: row.allergies,
    diet: row.diet,
    avatar: row.avatar,
  };
  const fields = profileFromStored(stored);
  return {
    ...fields,
    id: row.id,
    ownerUserId: row.owner_user_id,
    relationship: row.relationship,
    isDefault: row.is_default === true,
    consentConfirmedAt: row.consent_confirmed_at,
    consentMethod: row.consent_method,
    revokedAt: row.revoked_at,
    settings: settingsFromStored(row.settings),
  };
}

/**
 * Resolves the verified active profile_id (owner or non-revoked consented member).
 * Returns null if migration 004 has not been applied yet (caller falls back to legacy user_id scope).
 */
export async function resolveAccessibleProfileId(
  db: PgClient,
  userId: string,
  requestedProfileId?: string | null,
): Promise<string | null> {
  if (requestedProfileId) {
    const { data, error } = await db
      .from("health_profiles")
      .select("id, owner_user_id, revoked_at")
      .eq("id", requestedProfileId)
      .is("revoked_at", null)
      .maybeSingle();
    if (error) {
      if (isMissingTable(error)) return null;
      throw new DbError("unavailable");
    }
    if (!data) throw new DbError("unavailable");
    return (data as { id: string }).id;
  }

  const { data, error } = await db
    .from("health_profiles")
    .select("id")
    .eq("owner_user_id", userId)
    .eq("is_default", true)
    .is("revoked_at", null)
    .maybeSingle();
  if (error) {
    if (isMissingTable(error)) return null;
    throw new DbError("unavailable");
  }
  return data ? (data as { id: string }).id : null;
}

/** Lists all active consented health profiles accessible to the signed-in user (Self first). */
export const listFamilyProfiles = (db: PgClient, userId: string, claims: Claims) =>
  attempt<{ profiles: HealthProfileRecord[]; familyEnabled: boolean }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("health_profiles")
        .select(
          "id, owner_user_id, full_name, relationship, is_default, age, sex, height_cm, weight_kg, blood_group, conditions, medications, allergies, diet, avatar, settings, consent_confirmed_at, consent_method, revoked_at",
        )
        .is("revoked_at", null)
        .order("is_default", { ascending: false })
        .order("created_at", { ascending: true })
        .limit(30);

      if (error) {
        if (isMissingTable(error)) {
          // Migration 004 pending: return synthetic Self profile derived from public.profiles.
          const legacy = await readProfile(db, userId, claims);
          return {
            ok: true as const,
            familyEnabled: false,
            profiles: [
              {
                ...legacy,
                id: userId,
                ownerUserId: userId,
                relationship: "self" as const,
                isDefault: true,
                consentConfirmedAt: legacy.createdAt ?? new Date().toISOString(),
                consentMethod: "self_account" as const,
                revokedAt: null,
              },
            ],
          };
        }
        throw new DbError("unavailable");
      }

      const rows = (data ?? []) as HealthProfileRow[];
      if (rows.length === 0) {
        // Auto-create the default Self row from public.profiles on first access after migration.
        const legacy = await readProfile(db, userId, claims);
        const now = new Date().toISOString();
        const { data: created, error: insErr } = await db
          .from("health_profiles")
          .insert({
            owner_user_id: userId,
            full_name: legacy.name,
            relationship: "self",
            is_default: true,
            age: legacy.age,
            sex: legacy.sex,
            height_cm: legacy.heightCm,
            weight_kg: legacy.weightKg,
            blood_group: legacy.bloodGroup,
            conditions: legacy.conditions,
            medications: legacy.medications,
            allergies: legacy.allergies,
            diet: legacy.diet,
            avatar: legacy.avatar,
            settings: legacy.settings,
            consent_confirmed_at: now,
            consent_method: "self_account",
          })
          .select(
            "id, owner_user_id, full_name, relationship, is_default, age, sex, height_cm, weight_kg, blood_group, conditions, medications, allergies, diet, avatar, settings, consent_confirmed_at, consent_method, revoked_at",
          )
          .single();
        if (insErr || !created) throw new DbError("unavailable");
        await db.from("profile_memberships").upsert(
          { profile_id: (created as { id: string }).id, user_id: userId, role: "owner", consented_at: now },
          { onConflict: "profile_id,user_id" },
        );
        return {
          ok: true as const,
          familyEnabled: true,
          profiles: [mapHealthProfile(created as HealthProfileRow)],
        };
      }

      return { ok: true as const, familyEnabled: true, profiles: rows.map(mapHealthProfile) };
    }),
  );

/** Creates a new non-Self family member profile strictly requiring explicit consent attestation. */
export const createFamilyProfile = (db: PgClient, userId: string, input: CreateFamilyProfileInput) =>
  attempt<{ profile: HealthProfileRecord }>(() =>
    withPg(async () => {
      const now = new Date().toISOString();
      const { data, error } = await db
        .from("health_profiles")
        .insert({
          owner_user_id: userId,
          full_name: input.name.trim(),
          relationship: input.relationship,
          is_default: false,
          age: input.age,
          sex: input.sex,
          blood_group: input.bloodGroup,
          consent_confirmed_at: now,
          consent_method: input.consentMethod,
          consent_scope: { records: true, medications: true, nutrition: true, ai: true, emergencyQr: true },
        })
        .select(
          "id, owner_user_id, full_name, relationship, is_default, age, sex, height_cm, weight_kg, blood_group, conditions, medications, allergies, diet, avatar, settings, consent_confirmed_at, consent_method, revoked_at",
        )
        .single();
      if (error || !data) throw new DbError("unavailable");
      const profile = mapHealthProfile(data as HealthProfileRow);
      await db.from("profile_memberships").upsert(
        { profile_id: profile.id, user_id: userId, role: "owner", consented_at: now },
        { onConflict: "profile_id,user_id" },
      );
      return { ok: true as const, profile };
    }),
  );

/** Revokes consent on a non-Self family profile, blocking RLS reads/writes immediately. */
export const revokeFamilyProfile = (db: PgClient, userId: string, profileId: string) =>
  attempt<{ revokedId: string }>(() =>
    withPg(async () => {
      const now = new Date().toISOString();
      const { data, error } = await db
        .from("health_profiles")
        .update({ revoked_at: now, updated_at: now })
        .eq("id", profileId)
        .eq("owner_user_id", userId)
        .eq("is_default", false)
        .select("id");
      if (error) throw new DbError("unavailable");
      if (!data || data.length === 0) return { ok: false as const, reason: "not_found" as const };
      await db
        .from("profile_memberships")
        .update({ revoked_at: now })
        .eq("profile_id", profileId);
      return { ok: true as const, revokedId: profileId };
    }),
  );
