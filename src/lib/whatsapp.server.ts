import { DbError, getAdminDb, pgErrorCode, withPg, type PgClient } from "./db.server";
import { resolveAccessibleProfileId } from "./family.server";
import {
  OTP_TTL_MS,
  PENDING_CONFIRM_TTL_MS,
  formatWhatsAppConfirmation,
  hexToBytes,
  normalizeE164,
  parseWhatsAppCommand,
} from "./health/whatsapp";
import { attempt } from "./records.server";

const encoder = new TextEncoder();

/**
 * Cryptographic HMAC-SHA256 verification for Meta's `X-Hub-Signature-256` header
 * using Web Crypto API (`crypto.subtle.verify` is natively constant-time in Workers & Node).
 * Fails closed when secret or signature is absent/malformed.
 */
export async function verifyWhatsAppSignature(
  rawBody: string,
  signatureHeader: string | null,
  appSecret: string | undefined,
): Promise<boolean> {
  if (!appSecret || !signatureHeader || !signatureHeader.startsWith("sha256=")) return false;
  const sigBytes = hexToBytes(signatureHeader.slice("sha256=".length));
  if (!sigBytes || sigBytes.byteLength !== 32) return false;
  try {
    const key = await crypto.subtle.importKey(
      "raw",
      encoder.encode(appSecret),
      { name: "HMAC", hash: "SHA-256" },
      false,
      ["verify"],
    );
    return await crypto.subtle.verify(
      "HMAC",
      key,
      sigBytes.buffer as ArrayBuffer,
      encoder.encode(rawBody),
    );
  } catch {
    return false;
  }
}

export async function sha256HexServer(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Sends an outbound reply via Meta WhatsApp Cloud API when configured. */
async function sendWhatsAppReply(toE164: string, body: string): Promise<boolean> {
  const token = process.env["WHATSAPP_API_TOKEN"];
  const phoneId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
  if (!token || !phoneId) return false;
  try {
    const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        messaging_product: "whatsapp",
        to: toE164.replace(/[^\d]/g, ""),
        type: "text",
        text: { body },
      }),
      signal: AbortSignal.timeout(5000),
    });
    return res.ok;
  } catch {
    return false;
  }
}

interface IncomingWhatsAppPayload {
  entry?: Array<{
    changes?: Array<{
      value?: {
        messages?: Array<{
          id?: string;
          from?: string;
          type?: string;
          text?: { body?: string };
        }>;
      };
    }>;
  }>;
}

export interface WhatsAppWebhookResult {
  processed: number;
  duplicates: number;
  replies: { to: string; body: string }[];
}

/**
 * Processes an authenticated WhatsApp webhook payload:
 * 1. Deduplicates retries by `wamid` (`whatsapp_processed_messages` PK).
 * 2. Requires a verified, non-revoked linked phone number.
 * 3. Strictly creates a 15-min pending confirmation — NEVER saves health data on first message.
 * 4. Saves ONLY on explicit YES / CONFIRM; discards on NO / CANCEL.
 */
export async function handleWhatsAppWebhookPayload(
  payload: IncomingWhatsAppPayload,
  now = new Date(),
  deps?: {
    db?: PgClient;
    sendReply?: (to: string, body: string) => Promise<boolean>;
  },
): Promise<WhatsAppWebhookResult> {
  const db = deps?.db ?? (await getAdminDb());
  const reply = deps?.sendReply ?? sendWhatsAppReply;
  const messages = (payload.entry ?? []).flatMap((e) =>
    (e.changes ?? []).flatMap((c) => c.value?.messages ?? []),
  );

  let processed = 0;
  let duplicates = 0;
  const replies: { to: string; body: string }[] = [];

  for (const msg of messages) {
    const wamid = msg.id?.trim();
    const fromE164 = normalizeE164(msg.from ?? "");
    const text = msg.text?.body?.trim() ?? "";
    if (!wamid || !fromE164 || msg.type !== "text" || !text) continue;

    // 1. Idempotency claim by wamid.
    const { error: dedupeErr } = await db
      .from("whatsapp_processed_messages")
      .insert({ wamid, received_at: now.toISOString() });
    if (dedupeErr) {
      if (pgErrorCode(dedupeErr) === "23505") {
        duplicates += 1;
        continue;
      }
      continue;
    }

    // 2. Lookup verified non-revoked phone link.
    const { data: linkRow } = await db
      .from("whatsapp_links")
      .select("user_id, profile_id")
      .eq("phone_e164", fromE164)
      .not("verified_at", "is", null)
      .is("revoked_at", null)
      .maybeSingle();

    if (!linkRow) {
      const body = "This number is not linked to an ArogyaSync account. Link and verify it in Settings → WhatsApp.";
      await reply(fromE164, body);
      replies.push({ to: fromE164, body });
      processed += 1;
      continue;
    }

    const link = linkRow as { user_id: string; profile_id: string };
    const { data: profRow } = await db
      .from("health_profiles")
      .select("full_name, relationship")
      .eq("id", link.profile_id)
      .is("revoked_at", null)
      .maybeSingle();
    const profileLabel =
      (profRow as { full_name?: string; relationship?: string } | null)?.full_name?.trim() || "Self";

    const parsed = parseWhatsAppCommand(text);

    if (parsed.kind === "confirm") {
      const { data: pending } = await db
        .from("whatsapp_pending_confirmations")
        .select("id, intent_type, payload, summary_text, expires_at")
        .eq("phone_e164", fromE164)
        .eq("status", "pending")
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();

      if (!pending || new Date((pending as { expires_at: string }).expires_at).getTime() < now.getTime()) {
        const body = "No active pending entry to confirm. Send a reading like \"BP 130/85\" or \"taken\".";
        await reply(fromE164, body);
        replies.push({ to: fromE164, body });
        processed += 1;
        continue;
      }

      const p = pending as {
        id: string;
        intent_type: "vitals" | "dose";
        payload: Record<string, unknown>;
        summary_text: string;
      };
      // Atomic conditional claim prevents double-saving under concurrent retries.
      const { data: claimed } = await db
        .from("whatsapp_pending_confirmations")
        .update({ status: "confirmed", updated_at: now.toISOString() })
        .eq("id", p.id)
        .eq("status", "pending")
        .select("id")
        .maybeSingle();
      if (!claimed) {
        duplicates += 1;
        continue;
      }

      if (p.intent_type === "vitals") {
        const coreVitals: Record<string, number> = {};
        const glycemic: Record<string, number> = {};
        if (typeof p.payload["systolic"] === "number") coreVitals["systolic"] = p.payload["systolic"];
        if (typeof p.payload["diastolic"] === "number") coreVitals["diastolic"] = p.payload["diastolic"];
        if (typeof p.payload["spo2"] === "number") coreVitals["spo2"] = p.payload["spo2"];
        if (typeof p.payload["heartRate"] === "number") coreVitals["heartRate"] = p.payload["heartRate"];
        if (typeof p.payload["glucose"] === "number") {
          const k = p.payload["glucoseType"] === "post" ? "pp_glucose" : "fasting_glucose";
          glycemic[k] = p.payload["glucose"];
        }
        await db.from("checkups").insert({
          id: crypto.randomUUID(),
          user_id: link.user_id,
          profile_id: link.profile_id,
          recorded_at: now.toISOString(),
          source: "manual",
          kind: "vitals",
          note: "Logged via verified WhatsApp",
          panels: { coreVitals, glycemic, lipid: {}, liver: {}, kidney: {}, cbc: {}, thyroidVitamins: {}, ironProfile: {} },
        });
        if (typeof p.payload["weightKg"] === "number") {
          await db
            .from("health_profiles")
            .update({ weight_kg: p.payload["weightKg"], updated_at: now.toISOString() })
            .eq("id", link.profile_id);
        }
      }

      const body = `Saved for ${profileLabel}: ${p.summary_text}.`;
      await reply(fromE164, body);
      replies.push({ to: fromE164, body });
      processed += 1;
      continue;
    }

    if (parsed.kind === "cancel") {
      await db
        .from("whatsapp_pending_confirmations")
        .update({ status: "cancelled", updated_at: now.toISOString() })
        .eq("phone_e164", fromE164)
        .eq("status", "pending");
      const body = "Cancelled — nothing was saved.";
      await reply(fromE164, body);
      replies.push({ to: fromE164, body });
      processed += 1;
      continue;
    }

    if (parsed.kind === "unknown") {
      await reply(fromE164, parsed.reason);
      replies.push({ to: fromE164, body: parsed.reason });
      processed += 1;
      continue;
    }

    // Create 15-min pending confirmation — NEVER save on first message.
    const summary =
      parsed.kind === "dose"
        ? `Mark latest scheduled dose as ${parsed.status}`
        : parsed.summary;
    const expiresAt = new Date(now.getTime() + PENDING_CONFIRM_TTL_MS).toISOString();
    await db.from("whatsapp_pending_confirmations").insert({
      user_id: link.user_id,
      profile_id: link.profile_id,
      phone_e164: fromE164,
      intent_type: parsed.kind,
      payload: parsed,
      summary_text: summary,
      status: "pending",
      expires_at: expiresAt,
    });
    const body = formatWhatsAppConfirmation(summary, profileLabel);
    await reply(fromE164, body);
    replies.push({ to: fromE164, body });
    processed += 1;
  }

  return { processed, duplicates, replies };
}

export const isWhatsAppWebhookConfigured = () =>
  Boolean(
    process.env["WHATSAPP_API_TOKEN"] &&
      process.env["WHATSAPP_PHONE_NUMBER_ID"] &&
      process.env["WHATSAPP_APP_SECRET"] &&
      process.env["WHATSAPP_VERIFY_TOKEN"],
  );

export const getWhatsAppLinkStatus = (userId: string) =>
  attempt<{ configured: boolean; link: { phoneE164: string; verifiedAt: string | null; pending: boolean } | null }>(() =>
    withPg(async () => {
      const configured = isWhatsAppWebhookConfigured();
      try {
        const db = await getAdminDb();
        const { data, error } = await db
          .from("whatsapp_links")
          .select("phone_e164, verified_at, revoked_at")
          .eq("user_id", userId)
          .is("revoked_at", null)
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        if (error) return { ok: true as const, configured, link: null };
        if (!data) return { ok: true as const, configured, link: null };
        const row = data as { phone_e164: string; verified_at: string | null };
        return {
          ok: true as const,
          configured,
          link: { phoneE164: row.phone_e164, verifiedAt: row.verified_at, pending: !row.verified_at },
        };
      } catch {
        return { ok: true as const, configured, link: null };
      }
    }),
  );

export const startWhatsAppVerification = (db: PgClient, userId: string, rawPhone: string, profileId?: string) =>
  attempt<{ sent: boolean; message: string }>(() =>
    withPg(async () => {
      const e164 = normalizeE164(rawPhone);
      if (!e164) return { ok: false as const, reason: "unavailable" as const };
      const resolvedProfile = await resolveAccessibleProfileId(db, userId, profileId);
      if (!resolvedProfile) throw new DbError("unavailable");
      const admin = await getAdminDb();
      const otp = String(Math.floor(100000 + Math.random() * 900000));
      const hash = await sha256HexServer(`${userId}:${e164}:${otp}`);
      const expiresAt = new Date(Date.now() + OTP_TTL_MS).toISOString();

      await admin.from("whatsapp_links").insert({
        user_id: userId,
        profile_id: resolvedProfile,
        phone_e164: e164,
        verification_code_hash: hash,
        code_expires_at: expiresAt,
      });
      const sent = await sendWhatsAppReply(
        e164,
        `Your ArogyaSync verification code is ${otp}. Enter it in Settings to enable two-way WhatsApp logging (expires in 10 min).`,
      );
      return {
        ok: true as const,
        sent,
        message: sent
          ? "Verification code sent on WhatsApp."
          : "Meta WhatsApp credentials are not configured on this server yet.",
      };
    }),
  );

export const verifyWhatsAppOtp = (userId: string, rawPhone: string, code: string) =>
  attempt<{ verified: true }>(() =>
    withPg(async () => {
      const e164 = normalizeE164(rawPhone);
      if (!e164 || !/^\d{6}$/.test(code)) return { ok: false as const, reason: "not_found" as const };
      const admin = await getAdminDb();
      const hash = await sha256HexServer(`${userId}:${e164}:${code}`);
      const { data } = await admin
        .from("whatsapp_links")
        .select("id, verification_code_hash, code_expires_at")
        .eq("user_id", userId)
        .eq("phone_e164", e164)
        .is("revoked_at", null)
        .is("verified_at", null)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!data) return { ok: false as const, reason: "not_found" as const };
      const row = data as { id: string; verification_code_hash: string; code_expires_at: string };
      if (new Date(row.code_expires_at).getTime() < Date.now() || row.verification_code_hash !== hash) {
        return { ok: false as const, reason: "not_found" as const };
      }
      await admin
        .from("whatsapp_links")
        .update({ verified_at: new Date().toISOString(), verification_code_hash: null, updated_at: new Date().toISOString() })
        .eq("id", row.id);
      return { ok: true as const, verified: true as const };
    }),
  );
