import type { SupabaseClient } from "@supabase/supabase-js";
import { timedSpan } from "./tracing.server";
import { logEvent, OperationError } from "./production.server";

export type DbFailure = "not_configured" | "unavailable";

export class DbError extends Error {
  constructor(public reason: DbFailure) {
    super(reason);
  }
}

/**
 * Untyped table-query view over SupabaseClient so newly migrated Postgres tables work cleanly
 * before regenerating src/integrations/supabase/types.ts. Every user-scoped call passes the
 * per-request RLS-authenticated client from `requireSupabaseAuth`.
 */
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export type PgClient = SupabaseClient<any, "public", any>;

export function asPgClient(client: unknown): PgClient {
  return client as PgClient;
}

/** Lazy server-only admin client (service role). Use ONLY for internal tables & background flows. */
export async function getAdminDb(): Promise<PgClient> {
  if (!process.env["SUPABASE_URL"] || !process.env["SUPABASE_SERVICE_ROLE_KEY"]) {
    logEvent("error", "postgres", "not_configured");
    throw new DbError("not_configured");
  }
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  return supabaseAdmin as unknown as PgClient;
}

/** Extracts a Postgres SQLSTATE code (e.g. "23505" unique_violation) from a Supabase error. */
export function pgErrorCode(error: unknown): string | undefined {
  if (typeof error === "object" && error !== null && "code" in error && typeof (error as { code?: unknown }).code === "string") {
    return (error as { code: string }).code;
  }
  return undefined;
}

/** Wraps one Postgres query unit with tracing and safe failure classification (never leaks credentials). */
export async function withPg<T>(run: () => Promise<T>): Promise<T> {
  try {
    return await timedSpan("postgres", run);
  } catch (error) {
    if (error instanceof DbError || error instanceof OperationError) throw error;
    logEvent("error", "postgres", "unavailable");
    throw new DbError("unavailable");
  }
}
