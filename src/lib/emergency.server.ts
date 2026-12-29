import { DbError, getAdminDb, withPg, type PgClient } from "./db.server";
import {
  DEFAULT_EMERGENCY_CONSENT,
  buildPublicEmergencyView,
  doctorSnapshotMetaSchema,
  emergencyConsentSchema,
  emergencyTokenSchema,
  generateSecureToken,
  type DoctorSnapshotMeta,
  type EmergencyCardUpdate,
  type EmergencyConsent,
  type PublicEmergencyCard,
} from "./health/emergency";
import { attempt } from "./records.server";

interface EmergencyCardRow {
  token: string;
  revoked: boolean;
  revoked_at: string | null;
  consent: unknown;
  sos_name: string;
  sos_relation: string;
  sos_phone: string;
  updated_at: string;
}

export interface EmergencyCardState {
  token: string;
  revoked: boolean;
  revokedAt: string | null;
  consent: EmergencyConsent;
  sosName: string;
  sosRelation: string;
  sosPhone: string;
  updatedAt: string;
}

function presentCard(row: EmergencyCardRow): EmergencyCardState {
  const parsedConsent = emergencyConsentSchema.safeParse(row.consent);
  return {
    token: row.token,
    revoked: row.revoked === true,
    revokedAt: row.revoked_at,
    consent: parsedConsent.success ? parsedConsent.data : DEFAULT_EMERGENCY_CONSENT,
    sosName: row.sos_name ?? "",
    sosRelation: row.sos_relation ?? "",
    sosPhone: row.sos_phone ?? "",
    updatedAt: row.updated_at,
  };
}

/** Reads the signed-in user's emergency card settings, or null if not created yet. */
export const loadMyEmergencyCard = (db: PgClient, userId: string) =>
  attempt<{ card: EmergencyCardState | null }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("emergency_cards")
        .select("token, revoked, revoked_at, consent, sos_name, sos_relation, sos_phone, updated_at")
        .eq("user_id", userId)
        .maybeSingle();
      if (error) throw new DbError("unavailable");
      return { ok: true as const, card: data ? presentCard(data as EmergencyCardRow) : null };
    }),
  );

/** Creates or updates consent flags & SOS contact details while preserving the active token. */
export const saveMyEmergencyCard = (db: PgClient, userId: string, input: EmergencyCardUpdate) =>
  attempt<{ card: EmergencyCardState }>(() =>
    withPg(async () => {
      const now = new Date().toISOString();
      const { data: existing, error: exErr } = await db
        .from("emergency_cards")
        .select("token, revoked")
        .eq("user_id", userId)
        .maybeSingle();
      if (exErr) throw new DbError("unavailable");

      const token =
        existing && typeof (existing as { token?: unknown }).token === "string"
          ? (existing as { token: string }).token
          : generateSecureToken();
      const revoked =
        existing && typeof (existing as { revoked?: unknown }).revoked === "boolean"
          ? (existing as { revoked: boolean }).revoked
          : false;

      const row = {
        user_id: userId,
        token,
        revoked,
        consent: input.consent,
        sos_name: input.sosName,
        sos_relation: input.sosRelation,
        sos_phone: input.sosPhone,
        updated_at: now,
      };
      const { data, error } = existing
        ? await db
            .from("emergency_cards")
            .update({
              consent: input.consent,
              sos_name: input.sosName,
              sos_relation: input.sosRelation,
              sos_phone: input.sosPhone,
              updated_at: now,
            })
            .eq("user_id", userId)
            .select("token, revoked, revoked_at, consent, sos_name, sos_relation, sos_phone, updated_at")
            .single()
        : await db
            .from("emergency_cards")
            .insert(row)
            .select("token, revoked, revoked_at, consent, sos_name, sos_relation, sos_phone, updated_at")
            .single();
      if (error || !data) throw new DbError("unavailable");
      return { ok: true as const, card: presentCard(data as EmergencyCardRow) };
    }),
  );

/** Issues a brand-new random token immediately invalidating the previous QR link. */
export const rotateMyEmergencyToken = (db: PgClient, userId: string) =>
  attempt<{ card: EmergencyCardState }>(() =>
    withPg(async () => {
      const now = new Date().toISOString();
      const token = generateSecureToken();
      const { data: existing, error: exErr } = await db
        .from("emergency_cards")
        .select("id")
        .eq("user_id", userId)
        .maybeSingle();
      if (exErr) throw new DbError("unavailable");

      const { data, error } = existing
        ? await db
            .from("emergency_cards")
            .update({ token, revoked: false, revoked_at: null, updated_at: now })
            .eq("user_id", userId)
            .select("token, revoked, revoked_at, consent, sos_name, sos_relation, sos_phone, updated_at")
            .single()
        : await db
            .from("emergency_cards")
            .insert({
              user_id: userId,
              token,
              revoked: false,
              consent: DEFAULT_EMERGENCY_CONSENT,
              sos_name: "",
              sos_relation: "",
              sos_phone: "",
              updated_at: now,
            })
            .select("token, revoked, revoked_at, consent, sos_name, sos_relation, sos_phone, updated_at")
            .single();
      if (error || !data) throw new DbError("unavailable");
      return { ok: true as const, card: presentCard(data as EmergencyCardRow) };
    }),
  );

/** Immediately revokes the public emergency token so old printed/shared QR codes stop working. */
export const revokeMyEmergencyToken = (db: PgClient, userId: string) =>
  attempt<{ card: EmergencyCardState | null }>(() =>
    withPg(async () => {
      const now = new Date().toISOString();
      const { data, error } = await db
        .from("emergency_cards")
        .update({ revoked: true, revoked_at: now, updated_at: now })
        .eq("user_id", userId)
        .select("token, revoked, revoked_at, consent, sos_name, sos_relation, sos_phone, updated_at")
        .maybeSingle();
      if (error) throw new DbError("unavailable");
      return { ok: true as const, card: data ? presentCard(data as EmergencyCardRow) : null };
    }),
  );

/** Creates a minimal verification snapshot token embedded in the 14-day Doctor Visit PDF QR code. */
export const insertDoctorSnapshot = (
  db: PgClient,
  userId: string,
  input: { periodStart: string; periodEnd: string; digest: string; summaryMeta: DoctorSnapshotMeta },
) =>
  attempt<{ token: string; expiresAt: string }>(() =>
    withPg(async () => {
      const token = generateSecureToken();
      const expiresAt = new Date(Date.now() + 90 * 86_400_000).toISOString();
      const { error } = await db.from("doctor_summary_snapshots").insert({
        user_id: userId,
        token,
        period_start: input.periodStart,
        period_end: input.periodEnd,
        digest: input.digest,
        summary_meta: input.summaryMeta,
        revoked: false,
        expires_at: expiresAt,
      });
      if (error) throw new DbError("unavailable");
      return { ok: true as const, token, expiresAt };
    }),
  );

export type PublicEmergencyReadResult =
  | { ok: true; card: PublicEmergencyCard }
  | { ok: false; status: 404 | 503; reason: "not_found" | "revoked" | "unavailable" };

/**
 * Public Cloudflare Worker lookup via service_role.
 * Strictly checks token validity & revocation and strips EVERY unconsented/private field.
 */
export async function readPublicEmergencyCard(rawToken: string): Promise<PublicEmergencyReadResult> {
  const checked = emergencyTokenSchema.safeParse(rawToken);
  if (!checked.success) return { ok: false, status: 404, reason: "not_found" };

  try {
    const db = await getAdminDb();
    const { data: cardRow, error } = await db
      .from("emergency_cards")
      .select("user_id, revoked, consent, sos_name, sos_relation, sos_phone, updated_at")
      .eq("token", checked.data)
      .maybeSingle();
    if (error) return { ok: false, status: 503, reason: "unavailable" };
    if (!cardRow) return { ok: false, status: 404, reason: "not_found" };

    const row = cardRow as {
      user_id: string;
      revoked: boolean;
      consent: unknown;
      sos_name: string;
      sos_relation: string;
      sos_phone: string;
      updated_at: string;
    };
    if (row.revoked) return { ok: false, status: 404, reason: "revoked" };

    const consent = emergencyConsentSchema.safeParse(row.consent).success
      ? (row.consent as EmergencyConsent)
      : DEFAULT_EMERGENCY_CONSENT;

    // Fetch ONLY the fields needed by enabled consent flags.
    const [profileRes, medsRes] = await Promise.all([
      consent.bloodGroup || consent.allergies
        ? db
            .from("profiles")
            .select("blood_group, allergies")
            .eq("id", row.user_id)
            .maybeSingle()
        : Promise.resolve({ data: null, error: null }),
      consent.medications
        ? db
            .from("medications")
            .select("name, dosage, meal_timing, paused, sample")
            .eq("user_id", row.user_id)
            .eq("paused", false)
            .limit(40)
        : Promise.resolve({ data: [], error: null }),
    ]);

    if (profileRes.error || medsRes.error) return { ok: false, status: 503, reason: "unavailable" };
    const profile = (profileRes.data ?? {}) as { blood_group?: string | null; allergies?: unknown };
    const allergies = Array.isArray(profile.allergies)
      ? profile.allergies.filter((a): a is string => typeof a === "string").slice(0, 30)
      : [];
    const medications = Array.isArray(medsRes.data)
      ? (medsRes.data as Array<{ name: string; dosage: string; meal_timing: string; sample?: boolean }>)
          .filter((m) => !m.sample)
          .map((m) => ({ name: m.name, dosage: m.dosage, mealTiming: m.meal_timing }))
      : [];

    return {
      ok: true,
      card: buildPublicEmergencyView({
        updatedAt: row.updated_at,
        bloodGroup: profile.blood_group ?? null,
        allergies,
        medications,
        sosName: row.sos_name ?? "",
        sosRelation: row.sos_relation ?? "",
        sosPhone: row.sos_phone ?? "",
        consent,
      }),
    };
  } catch (err) {
    if (err instanceof DbError) return { ok: false, status: 503, reason: "unavailable" };
    return { ok: false, status: 503, reason: "unavailable" };
  }
}

export type PublicSnapshotReadResult =
  | {
      ok: true;
      snapshot: {
        periodStart: string;
        periodEnd: string;
        digest: string;
        createdAt: string;
        expiresAt: string;
        summaryMeta: DoctorSnapshotMeta;
      };
    }
  | { ok: false; status: 404 | 503; reason: "not_found" | "expired" | "unavailable" };

/** Public minimal verification endpoint for the QR code printed on the 14-day Doctor Visit PDF. */
export async function readPublicDoctorSnapshot(rawToken: string): Promise<PublicSnapshotReadResult> {
  const checked = emergencyTokenSchema.safeParse(rawToken);
  if (!checked.success) return { ok: false, status: 404, reason: "not_found" };
  try {
    const db = await getAdminDb();
    const { data, error } = await db
      .from("doctor_summary_snapshots")
      .select("period_start, period_end, digest, summary_meta, revoked, expires_at, created_at")
      .eq("token", checked.data)
      .maybeSingle();
    if (error) return { ok: false, status: 503, reason: "unavailable" };
    if (!data) return { ok: false, status: 404, reason: "not_found" };
    const row = data as {
      period_start: string;
      period_end: string;
      digest: string;
      summary_meta: unknown;
      revoked: boolean;
      expires_at: string;
      created_at: string;
    };
    if (row.revoked) return { ok: false, status: 404, reason: "not_found" };
    if (new Date(row.expires_at).getTime() < Date.now()) {
      return { ok: false, status: 404, reason: "expired" };
    }
    const meta = doctorSnapshotMetaSchema.safeParse(row.summary_meta);
    if (!meta.success) return { ok: false, status: 503, reason: "unavailable" };
    return {
      ok: true,
      snapshot: {
        periodStart: row.period_start,
        periodEnd: row.period_end,
        digest: row.digest,
        createdAt: row.created_at,
        expiresAt: row.expires_at,
        summaryMeta: meta.data,
      },
    };
  } catch {
    return { ok: false, status: 503, reason: "unavailable" };
  }
}
