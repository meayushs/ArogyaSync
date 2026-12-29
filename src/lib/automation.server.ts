import { DbError, getAdminDb, pgErrorCode, withPg, type PgClient } from "./db.server";
import { emitCaregiverDoseAlert } from "./caregiver.server";
import {
  DEFAULT_TIMEZONE,
  buildAnonymizedDigestPayload,
  deterministicDigestBullets,
  digestBulletsSchema,
  escalationDeliveryId,
  evaluateEscalations,
  extractedBiomarkerSchema,
  mealAnchorFireAt,
  safeTimezone,
  shiftTimesByOffset,
  timezoneOffsetDeltaMinutes,
  wallClockInZone,
  type AlertChannel,
  type ExtractedBiomarker,
  type LabSnapshotRecord,
  type WeeklyDigestStats,
} from "./health/automation";
import { dateShift, doseBlock, DEFAULT_REMINDERS, type DoseLog, type Medication } from "./health/medications";
import { callGroq } from "./kaya.server";
import { logEvent } from "./production.server";
import { attempt } from "./records.server";

export interface AutomationPrefs {
  timezone: string;
  digestOptIn: boolean;
  alertChannel: AlertChannel;
  alertTarget: string;
  driftDismissals: Record<string, string>;
}

export interface WeeklyDigestRecord {
  id: string;
  weekStart: string;
  weekEnd: string;
  stats: WeeklyDigestStats;
  bullets: string[];
  source: "groq" | "deterministic";
  deliveredChannels: string[];
  createdAt: string;
}

/** Dispatches a single notification through Telegram, WhatsApp, Resend email, or HTTPS webhook. */
async function deliverExternal(
  channel: AlertChannel,
  target: string,
  subject: string,
  message: string,
): Promise<{ ok: boolean; status: "sent" | "skipped" | "failed"; reason: string }> {
  if (channel === "in_app") return { ok: true, status: "sent", reason: "in_app" };
  const dest = target.trim();
  if (!dest) return { ok: false, status: "skipped", reason: "missing_target" };

  try {
    if (channel === "telegram") {
      const botToken = process.env["TELEGRAM_BOT_TOKEN"];
      if (!botToken) return { ok: false, status: "skipped", reason: "telegram_unconfigured" };
      const res = await fetch(`https://api.telegram.org/bot${botToken}/sendMessage`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ chat_id: dest, text: `${subject}\n${message}` }),
        signal: AbortSignal.timeout(5000),
      });
      return res.ok
        ? { ok: true, status: "sent", reason: "telegram" }
        : { ok: false, status: "failed", reason: `telegram_${res.status}` };
    }

    if (channel === "whatsapp") {
      const token = process.env["WHATSAPP_API_TOKEN"];
      const phoneId = process.env["WHATSAPP_PHONE_NUMBER_ID"];
      if (!token || !phoneId) return { ok: false, status: "skipped", reason: "whatsapp_unconfigured" };
      const res = await fetch(`https://graph.facebook.com/v21.0/${encodeURIComponent(phoneId)}/messages`, {
        method: "POST",
        headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
        body: JSON.stringify({
          messaging_product: "whatsapp",
          to: dest.replace(/[^\d]/g, ""),
          type: "text",
          text: { body: `${subject}\n${message}` },
        }),
        signal: AbortSignal.timeout(5000),
      });
      return res.ok
        ? { ok: true, status: "sent", reason: "whatsapp" }
        : { ok: false, status: "failed", reason: `whatsapp_${res.status}` };
    }

    if (channel === "email") {
      const apiKey = process.env["RESEND_API_KEY"];
      const from = process.env["ALERT_FROM_EMAIL"] || "ArogyaSync <alerts@arogyasync.app>";
      if (!apiKey) return { ok: false, status: "skipped", reason: "email_unconfigured" };
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from, to: [dest], subject, text: message }),
        signal: AbortSignal.timeout(5000),
      });
      return res.ok
        ? { ok: true, status: "sent", reason: "email" }
        : { ok: false, status: "failed", reason: `email_${res.status}` };
    }

    if (channel === "webhook") {
      // Strictly allow HTTPS webhooks only (blocks SSRF to plain HTTP/internal targets).
      if (!dest.startsWith("https://")) {
        return { ok: false, status: "skipped", reason: "https_required" };
      }
      const res = await fetch(dest, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ source: "arogyasync", subject, message, sentAt: new Date().toISOString() }),
        signal: AbortSignal.timeout(5000),
      });
      return res.ok
        ? { ok: true, status: "sent", reason: "webhook" }
        : { ok: false, status: "failed", reason: `webhook_${res.status}` };
    }
    return { ok: false, status: "skipped", reason: "unsupported_channel" };
  } catch {
    return { ok: false, status: "failed", reason: "timeout_or_network" };
  }
}

interface RawMedRow {
  id: string;
  user_id: string;
  name: string;
  dosage: string;
  dose_pattern: Medication["dosePattern"];
  meal_timing: Medication["mealTiming"];
  times: string[];
  start_date: string;
  duration_days: number;
  notes: string;
  paused: boolean;
  sample: boolean;
  stock_count?: number | null;
  units_per_dose?: number;
  low_stock_days?: number;
  expiry_date?: string | null;
  is_prn?: boolean;
  meal_anchor?: "breakfast" | "lunch" | "dinner" | null;
  meal_offset_minutes?: number;
}

interface RawLogRow {
  id: string;
  user_id: string;
  medication_id: string;
  date: string;
  time: string;
  status: DoseLog["status"];
  snoozed_until: string | null;
  updated_at: string;
  taken_at?: string | null;
  stock_decremented?: boolean;
}

const mapMed = (r: RawMedRow): Medication => ({
  id: r.id,
  name: r.name,
  dosage: r.dosage,
  dosePattern: r.dose_pattern,
  mealTiming: r.meal_timing,
  times: Array.isArray(r.times) ? r.times : [],
  startDate: r.start_date,
  durationDays: r.duration_days,
  notes: r.notes ?? "",
  paused: r.paused === true,
  sample: r.sample === true,
  ...(r.stock_count !== undefined ? { stockCount: r.stock_count } : {}),
  ...(r.units_per_dose !== undefined ? { unitsPerDose: Number(r.units_per_dose) } : {}),
  ...(r.low_stock_days !== undefined ? { lowStockDays: r.low_stock_days } : {}),
  ...(r.expiry_date !== undefined ? { expiryDate: r.expiry_date } : {}),
  ...(r.is_prn !== undefined ? { isPrn: r.is_prn === true } : {}),
  ...(r.meal_anchor !== undefined ? { mealAnchor: r.meal_anchor } : {}),
  ...(r.meal_offset_minutes !== undefined ? { mealOffsetMinutes: r.meal_offset_minutes } : {}),
});

const mapLog = (r: RawLogRow): DoseLog => ({
  id: r.id,
  medicationId: r.medication_id,
  date: r.date,
  time: r.time,
  status: r.status,
  snoozedUntil: r.snoozed_until,
  updatedAt: r.updated_at,
  ...(r.taken_at !== undefined ? { takenAt: r.taken_at } : {}),
  ...(r.stock_decremented !== undefined ? { stockDecremented: r.stock_decremented === true } : {}),
});

/**
 * 1. Auto-Escalation Dose Ladder + Meal-Anchored Pill Trigger dispatcher.
 * Executed every 15 minutes via Cloudflare Worker Cron Trigger or CRON_SECRET retry route.
 * Strictly idempotent via `escalation_deliveries` primary key and TOCTOU-rechecked before T+45m ping.
 */
export async function runEscalationLadderCron(now = new Date()): Promise<{
  ok: true;
  checkedUsers: number;
  escalationsSent: number;
  mealTriggersSent: number;
}> {
  const db = await getAdminDb();

  // First process any due meal-anchored pill triggers atomically.
  let mealTriggersSent = 0;
  const { data: dueTriggers } = await db
    .from("meal_pill_triggers")
    .select("id, user_id, medication_id, meal_date, meal_type, fire_at")
    .eq("status", "queued")
    .lte("fire_at", now.toISOString())
    .limit(100);

  for (const trig of (dueTriggers ?? []) as Array<{
    id: string;
    user_id: string;
    medication_id: string;
    meal_date: string;
    meal_type: string;
    fire_at: string;
  }>) {
    // Conditional claim avoids duplicate delivery across overlapping cron runs.
    const { data: claimed } = await db
      .from("meal_pill_triggers")
      .update({ status: "sent", updated_at: now.toISOString() })
      .eq("id", trig.id)
      .eq("status", "queued")
      .select("id")
      .maybeSingle();
    if (!claimed) continue;

    const [{ data: med }, { data: prof }] = await Promise.all([
      db.from("medications").select("name, dosage").eq("id", trig.medication_id).eq("user_id", trig.user_id).maybeSingle(),
      db.from("profiles").select("alert_channel, alert_target").eq("id", trig.user_id).maybeSingle(),
    ]);
    const medInfo = med as { name?: string; dosage?: string } | null;
    const pInfo = prof as { alert_channel?: AlertChannel; alert_target?: string } | null;
    if (medInfo?.name) {
      await deliverExternal(
        pInfo?.alert_channel ?? "in_app",
        pInfo?.alert_target ?? "",
        "After-meal pill reminder",
        `Time for ${medInfo.name} (${medInfo.dosage ?? ""}) after your ${trig.meal_type}.`,
      );
      mealTriggersSent += 1;
    }
  }

  // Next scan active users with medications for T+0 / T+15 / T+45 escalation.
  const { data: medRows, error: medErr } = await db
    .from("medications")
    .select("*")
    .eq("paused", false)
    .limit(1000);
  if (medErr) {
    logEvent("error", "cron-escalation", "unavailable");
    return { ok: true, checkedUsers: 0, escalationsSent: 0, mealTriggersSent };
  }

  const byUser = new Map<string, Medication[]>();
  for (const r of (medRows ?? []) as RawMedRow[]) {
    const list = byUser.get(r.user_id) ?? [];
    list.push(mapMed(r));
    byUser.set(r.user_id, list);
  }

  let escalationsSent = 0;
  for (const [userId, meds] of byUser.entries()) {
    const { data: profData } = await db
      .from("profiles")
      .select("timezone, reminders, alert_channel, alert_target")
      .eq("id", userId)
      .maybeSingle();
    const prof = (profData ?? {}) as {
      timezone?: string;
      reminders?: { enabled?: boolean; quietStart?: string; quietEnd?: string };
      alert_channel?: AlertChannel;
      alert_target?: string;
    };
    const tz = safeTimezone(prof.timezone);
    const local = wallClockInZone(now, tz);
    const yesterday = dateShift(local.date, -1);
    const { data: logRows } = await db
      .from("medication_logs")
      .select("*")
      .eq("user_id", userId)
      .gte("date", yesterday)
      .lte("date", local.date);
    const logs = ((logRows ?? []) as RawLogRow[]).map(mapLog);

    const candidates = evaluateEscalations({
      medications: meds,
      logs,
      now,
      timeZone: tz,
      quietStart: prof.reminders?.quietStart ?? DEFAULT_REMINDERS.quietStart,
      quietEnd: prof.reminders?.quietEnd ?? DEFAULT_REMINDERS.quietEnd,
    });

    for (const c of candidates) {
      const id = escalationDeliveryId(userId, c.medicationId, c.scheduledDate, c.scheduledTime, c.tier);
      // Claim idempotency row BEFORE sending (prevents double-send under overlapping cron runs).
      const { error: claimErr } = await db.from("escalation_deliveries").insert({
        id,
        user_id: userId,
        medication_id: c.medicationId,
        scheduled_date: c.scheduledDate,
        scheduled_time: c.scheduledTime,
        tier: c.tier,
        channel: c.tier === 45 ? "caregiver+channel" : (prof.alert_channel ?? "in_app"),
        status: "skipped",
        reason: "in_flight",
      });
      if (claimErr) {
        if (pgErrorCode(claimErr) === "23505") continue; // Already processed.
        continue;
      }

      // TOCTOU race guard: re-verify the dose was not logged Taken at T+44m right before sending T+45m ping!
      if (c.tier === 45) {
        const { data: freshLog } = await db
          .from("medication_logs")
          .select("status")
          .eq("user_id", userId)
          .eq("medication_id", c.medicationId)
          .eq("date", c.scheduledDate)
          .eq("time", c.scheduledTime)
          .maybeSingle();
        const status = (freshLog as { status?: string } | null)?.status;
        if (status === "taken" || status === "skipped") {
          await db
            .from("escalation_deliveries")
            .update({ status: "skipped", reason: `logged_${status}` })
            .eq("id", id);
          continue;
        }
        await emitCaregiverDoseAlert({
          patientId: userId,
          medicationId: c.medicationId,
          medicationName: c.medicationName,
          scheduledDate: c.scheduledDate,
          scheduledTime: c.scheduledTime,
          alertType: "missed",
        });
      }

      const label =
        c.tier === 0
          ? `Reminder: ${c.medicationName} (${c.dosage}) is due now (${c.scheduledTime}).`
          : c.tier === 15
            ? `Gentle nudge: ${c.medicationName} (${c.dosage}) from ${c.scheduledTime} is still unlogged. Mark Taken or Snooze 15m.`
            : `Care coordination alert: ${c.medicationName} (${c.dosage}) from ${c.scheduledTime} has not been logged for 45+ min.`;
      const delivery = await deliverExternal(
        prof.alert_channel ?? "in_app",
        prof.alert_target ?? "",
        c.tier === 45 ? "ArogyaSync: Unlogged dose (T+45m)" : "ArogyaSync tablet reminder",
        label,
      );
      await db
        .from("escalation_deliveries")
        .update({ status: delivery.status, reason: delivery.reason })
        .eq("id", id);
      if (delivery.ok) escalationsSent += 1;
    }
  }

  return { ok: true, checkedUsers: byUser.size, escalationsSent, mealTriggersSent };
}

/** Queues meal-anchored pill triggers when breakfast, lunch, or dinner is logged (idempotent). */
export async function queueMealTriggersForLog(
  db: PgClient,
  userId: string,
  params: { calorieLogId: string; date: string; mealType: string; recordedAt: string },
): Promise<number> {
  if (params.mealType !== "breakfast" && params.mealType !== "lunch" && params.mealType !== "dinner") {
    return 0;
  }
  const { data: meds, error } = await db
    .from("medications")
    .select("id, meal_offset_minutes")
    .eq("user_id", userId)
    .eq("paused", false)
    .eq("meal_anchor", params.mealType);
  if (error || !meds?.length) return 0;

  let queued = 0;
  for (const m of meds as Array<{ id: string; meal_offset_minutes?: number }>) {
    const fireAt = mealAnchorFireAt(params.recordedAt, m.meal_offset_minutes ?? 20);
    // Upsert with ignoreDuplicates guarantees logging 2 breakfasts never creates duplicate alerts.
    const { error: insErr } = await db.from("meal_pill_triggers").upsert(
      {
        user_id: userId,
        medication_id: m.id,
        calorie_log_id: params.calorieLogId,
        meal_date: params.date,
        meal_type: params.mealType,
        fire_at: fireAt,
        status: "queued",
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id,medication_id,meal_date,meal_type", ignoreDuplicates: true },
    );
    if (!insErr) queued += 1;
  }
  return queued;
}

/** Cancels any queued meal trigger when its parent meal log is deleted. */
export async function cancelMealTriggersForLog(db: PgClient, userId: string, calorieLogId: string) {
  await db
    .from("meal_pill_triggers")
    .update({ status: "cancelled", updated_at: new Date().toISOString() })
    .eq("user_id", userId)
    .eq("calorie_log_id", calorieLogId)
    .eq("status", "queued");
}

/**
 * 5. Automated Weekly Health Digest (Sunday evening UTC).
 * Aggregates 7 days deterministically, sends ONLY anonymized counts to Groq (zero PII),
 * falls back to deterministic 3-bullet summary on any AI failure, archives idempotently.
 */
export async function runWeeklyDigestCron(now = new Date()): Promise<{
  ok: true;
  generated: number;
  skipped: number;
}> {
  const db = await getAdminDb();
  const { data: users, error } = await db
    .from("profiles")
    .select("id, timezone, alert_channel, alert_target")
    .eq("digest_opt_in", true)
    .limit(500);
  if (error) {
    logEvent("error", "cron-digest", "unavailable");
    return { ok: true, generated: 0, skipped: 0 };
  }

  let generated = 0;
  let skipped = 0;
  for (const u of (users ?? []) as Array<{
    id: string;
    timezone?: string;
    alert_channel?: AlertChannel;
    alert_target?: string;
  }>) {
    const tz = safeTimezone(u.timezone);
    const weekEnd = wallClockInZone(now, tz).date;
    const weekStart = dateShift(weekEnd, -6);

    // Check uniqueness first so retried Sunday cron runs never call Groq twice.
    const { data: existing } = await db
      .from("weekly_digests")
      .select("id")
      .eq("user_id", u.id)
      .eq("week_start", weekStart)
      .maybeSingle();
    if (existing) {
      skipped += 1;
      continue;
    }

    const [medsRes, logsRes, calRes] = await Promise.all([
      db.from("medications").select("*").eq("user_id", u.id),
      db.from("medication_logs").select("*").eq("user_id", u.id).gte("date", weekStart).lte("date", weekEnd),
      db.from("calorie_logs").select("date, totals").eq("user_id", u.id).gte("date", weekStart).lte("date", weekEnd),
    ]);
    const meds = ((medsRes.data ?? []) as RawMedRow[]).map(mapMed);
    const logs = ((logsRes.data ?? []) as RawLogRow[]).map(mapLog);
    const meals = (calRes.data ?? []) as Array<{ date: string; totals?: { calories?: number } }>;

    let dosesScheduled = 0;
    let dosesTaken = 0;
    const missCounts: Record<"Morning" | "Afternoon" | "Evening" | "Night", number> = {
      Morning: 0,
      Afternoon: 0,
      Evening: 0,
      Night: 0,
    };
    for (let i = 0; i < 7; i++) {
      const day = dateShift(weekStart, i);
      for (const m of meds) {
        if (m.paused || m.isPrn || day < m.startDate || day >= dateShift(m.startDate, m.durationDays)) continue;
        for (const t of m.times) {
          dosesScheduled += 1;
          const l = logs.find((x) => x.medicationId === m.id && x.date === day && x.time === t);
          if (l?.status === "taken") dosesTaken += 1;
          else missCounts[doseBlock(t)] += 1;
        }
      }
    }
    const topMiss = (Object.entries(missCounts).sort((a, b) => b[1] - a[1])[0] ?? ["Morning", 0]);
    const mealDayTotals = new Map<string, number>();
    for (const row of meals) {
      const cal = Number(row.totals?.calories ?? 0);
      mealDayTotals.set(row.date, (mealDayTotals.get(row.date) ?? 0) + (Number.isFinite(cal) ? cal : 0));
    }
    const mealDays = mealDayTotals.size;
    const totalCal = [...mealDayTotals.values()].reduce((a, b) => a + b, 0);

    const stats: WeeklyDigestStats = {
      weekStart,
      weekEnd,
      dosesTaken,
      dosesScheduled,
      adherencePercent: dosesScheduled > 0 ? Math.round((dosesTaken / dosesScheduled) * 100) : null,
      mealsLogged: meals.length,
      mealDays,
      avgDailyCalories: mealDays > 0 ? Math.round(totalCal / mealDays) : null,
      topMissWindow: topMiss[1] > 0 ? (topMiss[0] as WeeklyDigestStats["topMissWindow"]) : null,
    };

    // Anonymized numeric-only JSON sent to Groq; NEVER sends name, email, userId, or raw logs.
    let bullets: string[] = deterministicDigestBullets(stats);
    let source: "groq" | "deterministic" = "deterministic";
    if (dosesScheduled > 0 || meals.length > 0) {
      const anonymized = buildAnonymizedDigestPayload(stats);
      const res = await callGroq(
        [
          {
            role: "system",
            content:
              'Write exactly 3 concise, calm care-coordination bullets from the anonymized 7-day numeric summary. Never alter numbers, never diagnose, never recommend changing medication doses. Return JSON only: {"bullets": [string, string, string]}.',
          },
          { role: "user", content: JSON.stringify(anonymized) },
        ],
        "json",
      );
      if (res.ok) {
        try {
          const parsed = digestBulletsSchema.safeParse(JSON.parse(res.data));
          if (parsed.success) {
            bullets = parsed.data.bullets;
            source = "groq";
          }
        } catch {
          // Keep deterministic fallback.
        }
      }
    }

    const delivered: string[] = ["in_app"];
    const channelRes = await deliverExternal(
      u.alert_channel ?? "in_app",
      u.alert_target ?? "",
      `ArogyaSync Weekly Digest (${weekStart} to ${weekEnd})`,
      bullets.map((b) => `- ${b}`).join("\n"),
    );
    if (channelRes.ok && u.alert_channel && u.alert_channel !== "in_app") {
      delivered.push(u.alert_channel);
    }

    const { error: insErr } = await db.from("weekly_digests").insert({
      user_id: u.id,
      week_start: weekStart,
      week_end: weekEnd,
      stats,
      bullets,
      source,
      delivered_channels: delivered,
    });
    if (!insErr) generated += 1;
  }

  return { ok: true, generated, skipped };
}

// ---------------- User-scoped Automation State, Preferences, Digest Archive & Lab Snapshots ----------------

export const loadAutomationPrefs = (db: PgClient, userId: string) =>
  attempt<{ prefs: AutomationPrefs }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("profiles")
        .select("timezone, digest_opt_in, alert_channel, alert_target, drift_dismissals")
        .eq("id", userId)
        .maybeSingle();
      if (error) throw new DbError("unavailable");
      const r = (data ?? {}) as {
        timezone?: string;
        digest_opt_in?: boolean;
        alert_channel?: AlertChannel;
        alert_target?: string;
        drift_dismissals?: Record<string, string>;
      };
      return {
        ok: true as const,
        prefs: {
          timezone: safeTimezone(r.timezone ?? DEFAULT_TIMEZONE),
          digestOptIn: r.digest_opt_in === true,
          alertChannel: r.alert_channel ?? "in_app",
          alertTarget: r.alert_target ?? "",
          driftDismissals:
            r.drift_dismissals && typeof r.drift_dismissals === "object" ? r.drift_dismissals : {},
        },
      };
    }),
  );

export const saveAutomationPrefs = (
  db: PgClient,
  userId: string,
  prefs: Pick<AutomationPrefs, "timezone" | "digestOptIn" | "alertChannel" | "alertTarget">,
) =>
  attempt<{ prefs: AutomationPrefs }>(() =>
    withPg(async () => {
      const cleanTz = safeTimezone(prefs.timezone);
      const { data, error } = await db
        .from("profiles")
        .update({
          timezone: cleanTz,
          digest_opt_in: prefs.digestOptIn,
          alert_channel: prefs.alertChannel,
          alert_target: prefs.alertTarget.trim().slice(0, 200),
          updated_at: new Date().toISOString(),
        })
        .eq("id", userId)
        .select("timezone, digest_opt_in, alert_channel, alert_target, drift_dismissals")
        .single();
      if (error || !data) throw new DbError("unavailable");
      const r = data as {
        timezone: string;
        digest_opt_in: boolean;
        alert_channel: AlertChannel;
        alert_target: string;
        drift_dismissals?: Record<string, string>;
      };
      return {
        ok: true as const,
        prefs: {
          timezone: r.timezone,
          digestOptIn: r.digest_opt_in,
          alertChannel: r.alert_channel,
          alertTarget: r.alert_target,
          driftDismissals: r.drift_dismissals ?? {},
        },
      };
    }),
  );

export const saveDriftDismissal = (db: PgClient, userId: string, slotKey: string, days = 14) =>
  attempt<object>(() =>
    withPg(async () => {
      const { data: cur } = await db
        .from("profiles")
        .select("drift_dismissals")
        .eq("id", userId)
        .maybeSingle();
      const map = {
        ...(((cur as { drift_dismissals?: Record<string, string> } | null)?.drift_dismissals) ?? {}),
        [slotKey]: new Date(Date.now() + days * 86_400_000).toISOString(),
      };
      const { error } = await db
        .from("profiles")
        .update({ drift_dismissals: map, updated_at: new Date().toISOString() })
        .eq("id", userId);
      if (error) throw new DbError("unavailable");
      return { ok: true as const };
    }),
  );

export const shiftAllSchedulesForTimezone = (db: PgClient, userId: string, fromTz: string, toTz: string) =>
  attempt<{ shiftedCount: number; timezone: string }>(() =>
    withPg(async () => {
      const safeFrom = safeTimezone(fromTz);
      const safeTo = safeTimezone(toTz);
      const delta = timezoneOffsetDeltaMinutes(safeFrom, safeTo, new Date());
      const { data: meds, error } = await db
        .from("medications")
        .select("id, times, meal_anchor, paused")
        .eq("user_id", userId);
      if (error) throw new DbError("unavailable");

      let shiftedCount = 0;
      for (const m of (meds ?? []) as Array<{ id: string; times: string[]; meal_anchor?: string | null; paused?: boolean }>) {
        if (m.paused || m.meal_anchor || !Array.isArray(m.times) || m.times.length === 0) continue;
        const nextTimes = shiftTimesByOffset(m.times, delta);
        await db
          .from("medications")
          .update({ times: nextTimes, updated_at: new Date().toISOString() })
          .eq("id", m.id)
          .eq("user_id", userId);
        shiftedCount += 1;
      }
      await db
        .from("profiles")
        .update({ timezone: safeTo, updated_at: new Date().toISOString() })
        .eq("id", userId);
      return { ok: true as const, shiftedCount, timezone: safeTo };
    }),
  );

export const loadWeeklyDigests = (db: PgClient, userId: string) =>
  attempt<{ digests: WeeklyDigestRecord[] }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("weekly_digests")
        .select("id, week_start, week_end, stats, bullets, source, delivered_channels, created_at")
        .eq("user_id", userId)
        .order("week_start", { ascending: false })
        .limit(12);
      if (error) throw new DbError("unavailable");
      return {
        ok: true as const,
        digests: ((data ?? []) as Array<{
          id: string;
          week_start: string;
          week_end: string;
          stats: WeeklyDigestStats;
          bullets: string[];
          source: "groq" | "deterministic";
          delivered_channels: string[];
          created_at: string;
        }>).map((r) => ({
          id: r.id,
          weekStart: r.week_start,
          weekEnd: r.week_end,
          stats: r.stats,
          bullets: Array.isArray(r.bullets) ? r.bullets : [],
          source: r.source,
          deliveredChannels: Array.isArray(r.delivered_channels) ? r.delivered_channels : [],
          createdAt: r.created_at,
        })),
      };
    }),
  );

export const loadLabSnapshots = (db: PgClient, userId: string) =>
  attempt<{ snapshots: LabSnapshotRecord[] }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("lab_report_snapshots")
        .select("id, report_date, title, biomarkers")
        .eq("user_id", userId)
        .order("report_date", { ascending: true })
        .limit(100);
      if (error) throw new DbError("unavailable");
      return {
        ok: true as const,
        snapshots: ((data ?? []) as Array<{
          id: string;
          report_date: string;
          title: string;
          biomarkers: unknown;
        }>).map((r) => ({
          id: r.id,
          reportDate: r.report_date,
          title: r.title,
          biomarkers: Array.isArray(r.biomarkers)
            ? r.biomarkers.flatMap((b) => {
                const p = extractedBiomarkerSchema.safeParse(b);
                return p.success ? [p.data] : [];
              })
            : [],
        })),
      };
    }),
  );

export const insertLabSnapshot = (
  db: PgClient,
  userId: string,
  input: {
    contentHash: string;
    reportDate: string;
    title: string;
    sourceName: string;
    biomarkers: ExtractedBiomarker[];
  },
) =>
  attempt<{ snapshot: LabSnapshotRecord }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("lab_report_snapshots")
        .insert({
          user_id: userId,
          content_hash: input.contentHash,
          report_date: input.reportDate,
          title: input.title.trim().slice(0, 80) || "Lab report",
          source_name: input.sourceName.trim().slice(0, 80),
          biomarkers: input.biomarkers,
        })
        .select("id, report_date, title, biomarkers")
        .single();
      if (error) {
        if (pgErrorCode(error) === "23505") return { ok: false as const, reason: "already_saved" as const };
        throw new DbError("unavailable");
      }
      const r = data as { id: string; report_date: string; title: string; biomarkers: ExtractedBiomarker[] };
      return {
        ok: true as const,
        snapshot: { id: r.id, reportDate: r.report_date, title: r.title, biomarkers: r.biomarkers },
      };
    }),
  );
