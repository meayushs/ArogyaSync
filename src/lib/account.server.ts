import { logEvent } from "./production.server";
import { supabaseAdmin } from "@/integrations/supabase/client.server";
import { MongoError, withDb, type MongoFailure } from "./mongo.server";

export type EraseResult = { ok: true } | { ok: false; reason: MongoFailure | "auth" };

/**
 * Permanently removes one account: its MongoDB documents first, then the sign-in itself.
 * The records go first so a failure part-way never leaves health data behind without an owner who can delete it.
 */
export async function eraseAccount(userId: string): Promise<EraseResult> {
  try {
    await withDb((db) =>
      Promise.all(
        ["medications", "medication_logs", "calorie_logs", "checkups", "ai_consultations", "health_connections", "oauth_states", "users", "user_roles", "idempotency_keys"].map((name) =>
          db.collection(name).deleteMany({ userId }),
        ),
      ),
    );
  } catch (error) {
    if (error instanceof MongoError) return { ok: false, reason: error.reason };
    throw error;
  }
  // Rows left in the tables used before the move to MongoDB go too.
  await Promise.all([
    supabaseAdmin.from("health_entries").delete().eq("user_id", userId),
    supabaseAdmin.from("profiles").delete().eq("id", userId),
  ]);
  const { error } = await supabaseAdmin.auth.admin.deleteUser(userId);
  if (error && error.status !== 404) {
    logEvent("error", "account", "operation_failed");
    return { ok: false, reason: "auth" };
  }
  return { ok: true };
}
