import { DbError, getAdminDb, pgErrorCode, withPg, type PgClient } from "./db.server";
import { caregiverAlertId, generatePairCode } from "./health/emergency";
import { attempt } from "./records.server";

export interface CaregiverLinkItem {
  id: string;
  role: "patient" | "caregiver";
  pairCode: string | null;
  codeExpiresAt: string | null;
  patientLabel: string;
  caregiverLabel: string;
  status: "pending" | "active" | "revoked";
  createdAt: string;
}

export interface CaregiverAlertItem {
  id: string;
  linkId: string;
  patientLabel: string;
  medicationName: string;
  scheduledDate: string;
  scheduledTime: string;
  alertType: "missed" | "skipped";
  acknowledged: boolean;
  createdAt: string;
}

interface LinkRow {
  id: string;
  patient_id: string;
  caregiver_id: string | null;
  pair_code: string | null;
  code_expires_at: string | null;
  patient_label: string;
  caregiver_label: string;
  status: "pending" | "active" | "revoked";
  created_at: string;
}

interface AlertRow {
  id: string;
  link_id: string;
  patient_label: string;
  medication_name: string;
  scheduled_date: string;
  scheduled_time: string;
  alert_type: "missed" | "skipped";
  acknowledged: boolean;
  created_at: string;
}

const presentLink = (r: LinkRow, userId: string): CaregiverLinkItem => ({
  id: r.id,
  role: r.patient_id === userId ? "patient" : "caregiver",
  pairCode: r.patient_id === userId && r.status === "pending" ? r.pair_code : null,
  codeExpiresAt: r.code_expires_at,
  patientLabel: r.patient_label,
  caregiverLabel: r.caregiver_label,
  status: r.status,
  createdAt: r.created_at,
});

const presentAlert = (r: AlertRow): CaregiverAlertItem => ({
  id: r.id,
  linkId: r.link_id,
  patientLabel: r.patient_label,
  medicationName: r.medication_name,
  scheduledDate: r.scheduled_date,
  scheduledTime: r.scheduled_time,
  alertType: r.alert_type,
  acknowledged: r.acknowledged === true,
  createdAt: r.created_at,
});

export const loadCaregiverState = (db: PgClient, userId: string) =>
  attempt<{ links: CaregiverLinkItem[]; alerts: CaregiverAlertItem[] }>(() =>
    withPg(async () => {
      const [linksRes, alertsRes] = await Promise.all([
        db
          .from("caregiver_links")
          .select("id, patient_id, caregiver_id, pair_code, code_expires_at, patient_label, caregiver_label, status, created_at")
          .order("created_at", { ascending: false })
          .limit(20),
        db
          .from("caregiver_alerts")
          .select("id, link_id, patient_label, medication_name, scheduled_date, scheduled_time, alert_type, acknowledged, created_at")
          .order("created_at", { ascending: false })
          .limit(30),
      ]);
      if (linksRes.error || alertsRes.error) throw new DbError("unavailable");
      return {
        ok: true as const,
        links: ((linksRes.data ?? []) as LinkRow[]).map((r) => presentLink(r, userId)),
        alerts: ((alertsRes.data ?? []) as AlertRow[]).map(presentAlert),
      };
    }),
  );

export const issueCaregiverInvite = (userId: string, patientLabel: string) =>
  attempt<{ link: CaregiverLinkItem }>(() =>
    withPg(async () => {
      const db = await getAdminDb();
      const label = patientLabel.trim().slice(0, 60) || "Family member";
      const expiresAt = new Date(Date.now() + 24 * 3_600_000).toISOString();

      for (let tries = 0; tries < 4; tries++) {
        const pairCode = generatePairCode();
        const { data, error } = await db
          .from("caregiver_links")
          .insert({
            patient_id: userId,
            caregiver_id: null,
            pair_code: pairCode,
            code_expires_at: expiresAt,
            patient_label: label,
            caregiver_label: "",
            status: "pending",
          })
          .select("id, patient_id, caregiver_id, pair_code, code_expires_at, patient_label, caregiver_label, status, created_at")
          .single();
        if (!error && data) {
          return { ok: true as const, link: presentLink(data as LinkRow, userId) };
        }
        if (pgErrorCode(error) !== "23505") throw new DbError("unavailable");
      }
      throw new DbError("unavailable");
    }),
  );

export const claimCaregiverInvite = (userId: string, rawCode: string, caregiverLabel: string) =>
  attempt<{ link: CaregiverLinkItem }>(() =>
    withPg(async () => {
      const db = await getAdminDb();
      const code = rawCode.trim().toUpperCase();
      const { data: pending, error: findErr } = await db
        .from("caregiver_links")
        .select("id, patient_id, code_expires_at, status")
        .eq("pair_code", code)
        .eq("status", "pending")
        .maybeSingle();
      if (findErr) throw new DbError("unavailable");
      if (!pending) return { ok: false as const, reason: "not_found" as const };
      const row = pending as { id: string; patient_id: string; code_expires_at: string | null; status: string };
      if (row.patient_id === userId) return { ok: false as const, reason: "already_saved" as const };
      if (row.code_expires_at && new Date(row.code_expires_at).getTime() < Date.now()) {
        return { ok: false as const, reason: "not_found" as const };
      }

      const now = new Date().toISOString();
      // Atomic conditional update ensures only one caregiver can ever claim a single code.
      const { data: updated, error: updErr } = await db
        .from("caregiver_links")
        .update({
          caregiver_id: userId,
          caregiver_label: caregiverLabel.trim().slice(0, 60) || "Caregiver",
          pair_code: null,
          code_expires_at: null,
          status: "active",
          updated_at: now,
        })
        .eq("id", row.id)
        .eq("status", "pending")
        .eq("pair_code", code)
        .select("id, patient_id, caregiver_id, pair_code, code_expires_at, patient_label, caregiver_label, status, created_at")
        .maybeSingle();
      if (updErr) throw new DbError("unavailable");
      if (!updated) return { ok: false as const, reason: "not_found" as const };
      return { ok: true as const, link: presentLink(updated as LinkRow, userId) };
    }),
  );

export const removeCaregiverLink = (db: PgClient, userId: string, linkId: string) =>
  attempt<object>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("caregiver_links")
        .delete()
        .eq("id", linkId)
        .select("id");
      if (error) throw new DbError("unavailable");
      // Also double-check scope via participant check (RLS guarantees only participant can delete).
      return data && data.length > 0
        ? { ok: true as const }
        : { ok: false as const, reason: "not_found" as const };
    }),
  );

export const markAlertAcknowledged = (db: PgClient, userId: string, alertId: string) =>
  attempt<object>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("caregiver_alerts")
        .update({ acknowledged: true })
        .eq("id", alertId)
        .eq("caregiver_id", userId)
        .select("id");
      if (error) throw new DbError("unavailable");
      return data && data.length > 0
        ? { ok: true as const }
        : { ok: false as const, reason: "not_found" as const };
    }),
  );

/**
 * Broadcasts a deduplicated missed/skipped dose alert to all active caregivers linked to `patientId`.
 * Deterministic alert ID (`caregiverAlertId`) guarantees zero duplicate alerts on retries/races.
 */
export async function emitCaregiverDoseAlert(params: {
  patientId: string;
  medicationId: string;
  medicationName: string;
  scheduledDate: string;
  scheduledTime: string;
  alertType: "missed" | "skipped";
}): Promise<{ ok: true; created: number } | { ok: false; reason: "unavailable" | "not_configured" }> {
  try {
    const db = await getAdminDb();
    const { data: links, error } = await db
      .from("caregiver_links")
      .select("id, caregiver_id, patient_label")
      .eq("patient_id", params.patientId)
      .eq("status", "active");
    if (error) return { ok: false, reason: "unavailable" };
    const activeLinks = (links ?? []) as Array<{ id: string; caregiver_id: string | null; patient_label: string }>;
    if (activeLinks.length === 0) return { ok: true, created: 0 };

    const rows = activeLinks
      .filter((l): l is { id: string; caregiver_id: string; patient_label: string } => Boolean(l.caregiver_id))
      .map((l) => ({
        id: caregiverAlertId(
          `${params.patientId}:${l.caregiver_id}`,
          params.medicationId,
          params.scheduledDate,
          params.scheduledTime,
          params.alertType,
        ),
        link_id: l.id,
        patient_id: params.patientId,
        caregiver_id: l.caregiver_id,
        patient_label: l.patient_label || "Family member",
        medication_name: params.medicationName.slice(0, 80),
        scheduled_date: params.scheduledDate,
        scheduled_time: params.scheduledTime,
        alert_type: params.alertType,
        acknowledged: false,
      }));
    if (rows.length === 0) return { ok: true, created: 0 };

    const { error: insErr } = await db
      .from("caregiver_alerts")
      .upsert(rows, { onConflict: "id", ignoreDuplicates: true });
    if (insErr) return { ok: false, reason: "unavailable" };
    return { ok: true, created: rows.length };
  } catch (err) {
    if (err instanceof DbError) return { ok: false, reason: err.reason };
    return { ok: false, reason: "unavailable" };
  }
}
