import { DbError, pgErrorCode, withPg, type PgClient } from "./db.server";
import { attempt } from "./records.server";
import {
  adherence,
  dateShift,
  doseId,
  scheduledOn,
  DEFAULT_REMINDERS,
  type Medication,
  type DoseAction,
  type DoseLog,
} from "./health/medications";

interface MedRow {
  id: string;
  user_id?: string;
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
}

interface LogRow {
  id: string;
  user_id?: string;
  medication_id: string;
  date: string;
  time: string;
  status: DoseLog["status"];
  snoozed_until: string | null;
  updated_at: string;
}

const presentMed = (r: MedRow): Medication => ({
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
});

const presentLog = (r: LogRow): DoseLog => ({
  id: r.id,
  medicationId: r.medication_id,
  date: r.date,
  time: r.time,
  status: r.status,
  snoozedUntil: r.snoozed_until ?? null,
  updatedAt: r.updated_at,
});

export async function readCare(db: PgClient, userId: string, date: string) {
  const [medRes, logRes, profileRes] = await Promise.all([
    db.from("medications").select("*").eq("user_id", userId).limit(100),
    db
      .from("medication_logs")
      .select("*")
      .eq("user_id", userId)
      .gte("date", dateShift(date, -6))
      .lte("date", date)
      .limit(2800),
    db.from("profiles").select("reminders").eq("id", userId).maybeSingle(),
  ]);
  if (medRes.error || logRes.error || profileRes.error) throw new DbError("unavailable");

  const medications = ((medRes.data ?? []) as MedRow[]).map(presentMed);
  let logs = ((logRes.data ?? []) as LogRow[]).map(presentLog);

  // Snapshot today's planned doses once so pausing/deleting a medicine cannot erase today's denominator.
  const known = new Set(logs.map((l) => l.id));
  const pending: Array<Record<string, unknown>> = [];
  const nowIso = new Date().toISOString();
  for (const m of medications.filter((m) => scheduledOn(m, date))) {
    for (const time of m.times) {
      const id = doseId(userId, m.id, date, time);
      if (!known.has(id)) {
        pending.push({
          id,
          user_id: userId,
          medication_id: m.id,
          date,
          time,
          status: "pending",
          snoozed_until: null,
          updated_at: nowIso,
        });
      }
    }
  }
  if (pending.length) {
    await db.from("medication_logs").upsert(pending, { onConflict: "id", ignoreDuplicates: true });
    // Re-read today's rows so a concurrent Taken action wins over this snapshot.
    const { data: latest, error: latestErr } = await db
      .from("medication_logs")
      .select("*")
      .eq("user_id", userId)
      .eq("date", date)
      .limit(400);
    if (!latestErr && latest) {
      logs = [...logs.filter((l) => l.date !== date), ...(latest as LogRow[]).map(presentLog)];
    }
  }

  const storedReminders = (profileRes.data as { reminders?: unknown } | null)?.reminders;
  const reminders =
    storedReminders && typeof storedReminders === "object" && Object.keys(storedReminders).length > 0
      ? storedReminders
      : DEFAULT_REMINDERS;

  return { medications, logs, summary: adherence(medications, logs, date), reminders };
}

export const loadCare = (db: PgClient, userId: string, date: string) =>
  attempt(() => withPg(async () => ({ ok: true as const, ...(await readCare(db, userId, date)) })));

export const putMedication = (db: PgClient, userId: string, m: Medication) =>
  attempt<object>(() =>
    withPg(async () => {
      const { data: existing, error: exErr } = await db
        .from("medications")
        .select("id")
        .eq("id", m.id)
        .eq("user_id", userId)
        .maybeSingle();
      if (exErr) throw new DbError("unavailable");
      if (!existing) {
        const { count, error: cntErr } = await db
          .from("medications")
          .select("id", { count: "exact", head: true })
          .eq("user_id", userId);
        if (cntErr) throw new DbError("unavailable");
        if ((count ?? 0) >= 100) return { ok: false as const, reason: "already_saved" as const };
      }

      const row = {
        id: m.id,
        user_id: userId,
        name: m.name,
        dosage: m.dosage,
        dose_pattern: m.dosePattern,
        meal_timing: m.mealTiming,
        times: m.times,
        start_date: m.startDate,
        duration_days: m.durationDays,
        notes: m.notes,
        paused: m.paused,
        sample: m.sample,
        updated_at: new Date().toISOString(),
      };
      const { error } = existing
        ? await db.from("medications").update(row).eq("id", m.id).eq("user_id", userId)
        : await db.from("medications").insert(row);
      if (error) {
        if (pgErrorCode(error) === "23505") return { ok: false as const, reason: "not_found" as const };
        throw new DbError("unavailable");
      }
      return { ok: true as const };
    }),
  );

export const dropMedication = (db: PgClient, userId: string, id: string) =>
  attempt<object>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("medications")
        .delete()
        .eq("id", id)
        .eq("user_id", userId)
        .select("id");
      if (error) throw new DbError("unavailable");
      return data && data.length > 0
        ? { ok: true as const }
        : { ok: false as const, reason: "not_found" as const };
    }),
  );

export const logDose = (db: PgClient, userId: string, action: DoseAction) =>
  attempt<{ log: DoseLog }>(() =>
    withPg(async () => {
      const { data: medRow, error: medErr } = await db
        .from("medications")
        .select("*")
        .eq("id", action.medicationId)
        .eq("user_id", userId)
        .maybeSingle();
      if (medErr) throw new DbError("unavailable");
      if (!medRow) return { ok: false as const, reason: "not_found" as const };
      const m = presentMed(medRow as MedRow);
      if (!scheduledOn(m, action.date) || !m.times.includes(action.time)) {
        return { ok: false as const, reason: "not_found" as const };
      }

      const now = new Date();
      const log: DoseLog = {
        ...action,
        id: doseId(userId, m.id, action.date, action.time),
        snoozedUntil: action.status === "snoozed" ? new Date(now.getTime() + 900_000).toISOString() : null,
        updatedAt: now.toISOString(),
      };
      const { error } = await db.from("medication_logs").upsert(
        {
          id: log.id,
          user_id: userId,
          medication_id: log.medicationId,
          date: log.date,
          time: log.time,
          status: log.status,
          snoozed_until: log.snoozedUntil,
          updated_at: log.updatedAt,
        },
        { onConflict: "id" },
      );
      if (error) throw new DbError("unavailable");
      if (action.status === "skipped") {
        // Non-blocking best-effort broadcast; awaited so Cloudflare Workers finishes before returning.
        const { emitCaregiverDoseAlert } = await import("./caregiver.server");
        await emitCaregiverDoseAlert({
          patientId: userId,
          medicationId: m.id,
          medicationName: m.name,
          scheduledDate: action.date,
          scheduledTime: action.time,
          alertType: "skipped",
        }).catch(() => undefined);
      }
      return { ok: true as const, log };
    }),
  );

export const careExportPage = (
  db: PgClient,
  userId: string,
  table: "medications" | "medication_logs",
  cursor?: string,
) =>
  attempt(() =>
    withPg(async () => {
      let query = db.from(table).select("*").eq("user_id", userId).order("id", { ascending: true }).limit(101);
      if (cursor) query = query.gt("id", cursor);
      const { data, error } = await query;
      if (error) throw new DbError("unavailable");
      const rows = (data ?? []) as Array<MedRow | LogRow>;
      const page = rows.slice(0, 100);
      return {
        ok: true as const,
        items:
          table === "medications"
            ? (page as MedRow[]).map(presentMed)
            : (page as LogRow[]).map(presentLog),
        nextCursor: rows.length > 100 ? page.at(-1)?.id ?? null : null,
      };
    }),
  );
