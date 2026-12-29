import { logEvent } from "./production.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { DbError, getAdminDb, type DbFailure } from "./db.server";

export type EraseResult = { ok: true } | { ok: false; reason: DbFailure | "auth" };

const USER_TABLES = [
  "medications",
  "medication_logs",
  "calorie_logs",
  "checkups",
  "ai_consultations",
  "emergency_cards",
  "doctor_summary_snapshots",
  "escalation_deliveries",
  "meal_pill_triggers",
  "weekly_digests",
  "lab_report_snapshots",
  "health_connections",
  "oauth_states",
  "user_roles",
  "idempotency_keys",
  "health_entries",
] as const;

/**
 * Permanently removes one account: all Supabase Postgres rows first, then the Auth sign-in itself.
 * Deleting data first ensures a partial failure never leaves orphaned health data without an owner.
 */
export async function eraseAccount(userId: string): Promise<EraseResult> {
  try {
    const db = await getAdminDb();
    await Promise.all([
      ...USER_TABLES.map((table) => db.from(table).delete().eq("user_id", userId)),
      db.from("caregiver_alerts").delete().eq("patient_id", userId),
      db.from("caregiver_alerts").delete().eq("caregiver_id", userId),
      db.from("caregiver_links").delete().eq("patient_id", userId),
      db.from("caregiver_links").delete().eq("caregiver_id", userId),
      db.from("profiles").delete().eq("id", userId),
    ]);
  } catch (error) {
    if (error instanceof DbError) return { ok: false, reason: error.reason };
    throw error;
  }

  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error && error.status !== 404) {
    logEvent("error", "account", "operation_failed");
    return { ok: false, reason: "auth" };
  }
  return { ok: true };
}
