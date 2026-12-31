import { PAGE_SIZE, type RecordCursor } from "./production";
import { logEvent } from "./production.server";
import { PANEL_NAMES, checkupSchema, type Checkup, type PanelName } from "./health/rows";
import { profileFromStored, settingsFromStored, type ProfileFields, type Settings } from "./health/profile";
import { DbError, pgErrorCode, withPg, type DbFailure, type PgClient } from "./db.server";

// Tables: profiles, checkups, ai_consultations (Supabase Postgres with strict RLS auth.uid() = user_id).

interface CheckupRow {
  id: string;
  user_id?: string;
  recorded_at: string;
  source: Checkup["source"];
  panels: Checkup["panels"];
  raw_file_name: string | null;
  kind: Checkup["kind"];
  title: string | null;
  origin: Checkup["origin"] | null;
  note: string | null;
  report_storage_path?: string | null;
  report_page_count?: number | null;
  ocr_boxes?: Checkup["ocrBoxes"];
}

export interface UserProfile extends ProfileFields {
  userId: string;
  email: string;
  createdAt: string | null;
  settings: Settings;
}

export type RecordsFailure = DbFailure | "not_found" | "already_saved";
export type RecordsResult<T> = ({ ok: true } & T) | { ok: false; reason: RecordsFailure };

const CHECKUP_SELECT =
  "id, recorded_at, source, panels, raw_file_name, kind, title, origin, note, report_storage_path, report_page_count, ocr_boxes";

function present(row: CheckupRow): Checkup {
  return {
    id: row.id,
    recordedAt: row.recorded_at,
    source: row.source,
    panels: row.panels,
    rawFileName: row.raw_file_name ?? null,
    kind: row.kind,
    title: row.title ?? null,
    origin: row.origin ?? null,
    note: row.note ?? null,
    ...(row.report_storage_path ? { reportStoragePath: row.report_storage_path } : {}),
    ...(row.report_page_count ? { reportPageCount: row.report_page_count } : {}),
    ...(row.ocr_boxes && Object.keys(row.ocr_boxes).length ? { ocrBoxes: row.ocr_boxes } : {}),
  };
}

/** Turns a database failure into a result the page can show; anything else is a bug and is rethrown. */
export async function attempt<T extends object>(
  run: () => Promise<RecordsResult<T>>,
): Promise<RecordsResult<T>> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof DbError) return { ok: false, reason: error.reason };
    throw error;
  }
}

export async function readCheckups(db: PgClient, userId: string, limit = 5000): Promise<Checkup[]> {
  const { data, error } = await db
    .from("checkups")
    .select(CHECKUP_SELECT)
    .eq("user_id", userId)
    .order("recorded_at", { ascending: false })
    .order("id", { ascending: false })
    .limit(limit);
  if (error) throw new DbError("unavailable");
  return ((data ?? []) as CheckupRow[]).map(present);
}

interface Claims {
  email?: unknown;
  user_metadata?: unknown;
}

function profileFieldsFromRow(row: Record<string, unknown>, fallbackName: string): UserProfile {
  const stored: Record<string, unknown> = {
    name: row["full_name"] ?? row["name"] ?? fallbackName,
    age: row["age"],
    sex: row["sex"],
    heightCm: row["height_cm"],
    weightKg: row["weight_kg"],
    bloodGroup: row["blood_group"],
    conditions: row["conditions"],
    medications: row["medications"],
    allergies: row["allergies"],
    diet: row["diet"],
    avatar: row["avatar"],
  };
  const fields = profileFromStored(stored);
  return {
    ...fields,
    name: fields.name || fallbackName,
    userId: String(row["id"] ?? ""),
    email: typeof row["email"] === "string" ? row["email"] : "",
    createdAt: typeof row["created_at"] === "string" ? row["created_at"] : null,
    settings: settingsFromStored(row["settings"]),
  };
}

/** Reads the user's profile, creating it from their sign-up details on first use. */
export async function readProfile(db: PgClient, userId: string, claims: Claims): Promise<UserProfile> {
  const meta =
    typeof claims.user_metadata === "object" && claims.user_metadata !== null
      ? (claims.user_metadata as Record<string, unknown>)
      : {};
  const name = typeof meta["full_name"] === "string" ? meta["full_name"].trim().slice(0, 80) : "";
  const age = Number(meta["age"]);
  const sex = meta["sex"];
  const email = typeof claims.email === "string" ? claims.email : "";

  const { data: existing, error: readErr } = await db
    .from("profiles")
    .select("*")
    .eq("id", userId)
    .maybeSingle();
  if (readErr) throw new DbError("unavailable");

  if (!existing) {
    const insertRow = {
      id: userId,
      full_name: name,
      email,
      ...(Number.isInteger(age) && age > 0 && age < 130 ? { age } : {}),
      ...(sex === "female" || sex === "male" || sex === "other" ? { sex } : {}),
    };
    const { data: created, error: insErr } = await db
      .from("profiles")
      .upsert(insertRow, { onConflict: "id" })
      .select("*")
      .single();
    if (insErr) throw new DbError("unavailable");
    return { ...profileFieldsFromRow(created as Record<string, unknown>, name), userId, email };
  }

  const row = existing as Record<string, unknown>;
  if (email && row["email"] !== email) {
    await db.from("profiles").update({ email, updated_at: new Date().toISOString() }).eq("id", userId);
    row["email"] = email;
  }
  return { ...profileFieldsFromRow(row, name), userId, email: email || String(row["email"] ?? "") };
}

export const loadProfile = (db: PgClient, userId: string, claims: Claims) =>
  attempt(() => withPg(async () => ({ ok: true as const, profile: await readProfile(db, userId, claims) })));

export const listCheckups = (db: PgClient, userId: string, cursor?: RecordCursor | null, profileId?: string | null) =>
  attempt(() =>
    withPg(async () => {
      let query = db
        .from("checkups")
        .select(CHECKUP_SELECT)
        .order("recorded_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(PAGE_SIZE + 1);
      query = profileId ? query.eq("profile_id", profileId) : query.eq("user_id", userId);
      if (cursor) {
        query = query.or(
          `recorded_at.lt.${cursor.at},and(recorded_at.eq.${cursor.at},id.lt.${cursor.id})`,
        );
      }
      const { data, error } = await query;
      if (error) throw new DbError("unavailable");
      const rows = (data ?? []) as CheckupRow[];
      const page = rows.slice(0, PAGE_SIZE);
      const last = page.at(-1);
      return {
        ok: true as const,
        checkups: page.map(present),
        nextCursor: rows.length > PAGE_SIZE && last ? { at: last.recorded_at, id: last.id } : null,
      };
    }),
  );

export const listConsultations = (db: PgClient, userId: string, cursor?: RecordCursor | null) =>
  attempt(() =>
    withPg(async () => {
      let query = db
        .from("ai_consultations")
        .select("id, prompt, response, created_at")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .order("id", { ascending: false })
        .limit(21);
      if (cursor) {
        query = query.or(
          `created_at.lt.${cursor.at},and(created_at.eq.${cursor.at},id.lt.${cursor.id})`,
        );
      }
      const { data, error } = await query;
      if (error) throw new DbError("unavailable");
      const rows = (data ?? []) as Array<{ id: string; prompt: string; response: string; created_at: string }>;
      const page = rows.slice(0, 20);
      const last = page.at(-1);
      return {
        ok: true as const,
        conversations: page.map((d) => ({
          id: d.id,
          prompt: d.prompt ?? "",
          response: d.response ?? "",
          at: d.created_at ?? "",
        })),
        nextCursor: rows.length > 20 && last ? { at: last.created_at, id: last.id } : null,
      };
    }),
  );

export const latestCheckup = (db: PgClient, userId: string) =>
  attempt(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("checkups")
        .select(CHECKUP_SELECT)
        .eq("user_id", userId)
        .order("recorded_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (error) throw new DbError("unavailable");
      return { ok: true as const, checkup: data ? present(data as CheckupRow) : null };
    }),
  );

export const insertCheckups = (db: PgClient, userId: string, list: Checkup[], profileId?: string | null) =>
  attempt<{ saved: number }>(() =>
    withPg(async () => {
      const now = new Date().toISOString();
      const rows = list.map((c) => ({
        id: c.id.toLowerCase(),
        user_id: userId,
        ...(profileId ? { profile_id: profileId } : {}),
        recorded_at: c.recordedAt,
        source: c.source,
        kind: c.kind,
        title: c.title ?? null,
        origin: c.origin ?? null,
        note: c.note ?? null,
        raw_file_name: c.rawFileName ?? null,
        panels: c.panels,
        ...(c.reportStoragePath ? { report_storage_path: c.reportStoragePath } : {}),
        ...(c.reportPageCount ? { report_page_count: c.reportPageCount } : {}),
        ...(c.ocrBoxes && Object.keys(c.ocrBoxes).length ? { ocr_boxes: c.ocrBoxes } : {}),
        created_at: now,
        updated_at: now,
      }));
      const { error } = await db.from("checkups").insert(rows);
      if (error) {
        if (pgErrorCode(error) === "23505") return { ok: false as const, reason: "already_saved" as const };
        throw new DbError("unavailable");
      }
      return { ok: true as const, saved: rows.length };
    }),
  );

export interface CheckupPatch {
  id: string;
  /** A number sets the metric; null removes it. */
  panels?: Partial<Record<PanelName, Record<string, number | null> | undefined>> | undefined;
  recordedAt?: string | undefined;
  title?: string | undefined;
  note?: string | undefined;
}

export const patchCheckup = (db: PgClient, userId: string, patch: CheckupPatch) =>
  attempt<{ checkup: Checkup }>(() =>
    withPg(async () => {
      const { data: current, error: readErr } = await db
        .from("checkups")
        .select(CHECKUP_SELECT)
        .eq("id", patch.id.toLowerCase())
        .eq("user_id", userId)
        .maybeSingle();
      if (readErr) throw new DbError("unavailable");
      if (!current) return { ok: false as const, reason: "not_found" as const };

      const prev = current as CheckupRow;
      const mergedPanels: Record<string, Record<string, number>> = {
        ...((prev.panels as unknown as Record<string, Record<string, number>>) ?? {}),
      };
      for (const panel of PANEL_NAMES) {
        const updates = patch.panels?.[panel];
        if (!updates) continue;
        const copy: Record<string, number> = { ...(mergedPanels[panel] ?? {}) };
        for (const [field, value] of Object.entries(updates)) {
          if (value === null) delete copy[field];
          else copy[field] = value;
        }
        mergedPanels[panel] = copy;
      }

      const update: Record<string, unknown> = {
        panels: mergedPanels,
        updated_at: new Date().toISOString(),
      };
      if (patch.recordedAt !== undefined) update["recorded_at"] = patch.recordedAt;
      if (patch.title !== undefined) update["title"] = patch.title.trim() || null;
      if (patch.note !== undefined) update["note"] = patch.note.trim() || null;

      const { data: updated, error: updErr } = await db
        .from("checkups")
        .update(update)
        .eq("id", patch.id.toLowerCase())
        .eq("user_id", userId)
        .select(CHECKUP_SELECT)
        .single();
      if (updErr || !updated) throw new DbError("unavailable");
      const checked = checkupSchema.safeParse(present(updated as CheckupRow));
      return checked.success
        ? { ok: true as const, checkup: checked.data }
        : { ok: false as const, reason: "unavailable" as const };
    }),
  );

export const removeCheckup = (db: PgClient, userId: string, id: string) =>
  attempt<{ deleted: string }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("checkups")
        .delete()
        .eq("id", id.toLowerCase())
        .eq("user_id", userId)
        .select("id");
      if (error) throw new DbError("unavailable");
      return data && data.length > 0
        ? { ok: true as const, deleted: id }
        : { ok: false as const, reason: "not_found" as const };
    }),
  );

/** Keeps a KayaSaiyam AI exchange. A failure here is logged and never blocks the answer. */
export async function saveConsultation(db: PgClient, userId: string, prompt: string, response: unknown) {
  try {
    await db.from("ai_consultations").insert({
      user_id: userId,
      prompt: prompt.slice(0, 4000),
      response: (typeof response === "string" ? response : JSON.stringify(response)).slice(0, 12000),
    });
  } catch {
    logEvent("error", "consultation", "save_failed");
  }
}

/** Saves the health profile. The picture is only ever written by writeAvatar, after its safety check. */
export const writeProfile = (db: PgClient, userId: string, claims: Claims, fields: ProfileFields) =>
  attempt<{ profile: UserProfile }>(() =>
    withPg(async () => {
      const row = {
        id: userId,
        full_name: fields.name,
        age: fields.age,
        sex: fields.sex,
        height_cm: fields.heightCm,
        weight_kg: fields.weightKg,
        blood_group: fields.bloodGroup,
        conditions: fields.conditions,
        medications: fields.medications,
        allergies: fields.allergies,
        diet: fields.diet,
        updated_at: new Date().toISOString(),
      };
      const { error } = await db.from("profiles").upsert(row, { onConflict: "id" });
      if (error) throw new DbError("unavailable");
      return { ok: true as const, profile: await readProfile(db, userId, claims) };
    }),
  );

/** Sets or removes the profile picture. Called only after the picture has passed its safety check. */
export const writeAvatar = (db: PgClient, userId: string, claims: Claims, avatar: string | null) =>
  attempt<{ profile: UserProfile }>(() =>
    withPg(async () => {
      const { error } = await db
        .from("profiles")
        .upsert({ id: userId, avatar, updated_at: new Date().toISOString() }, { onConflict: "id" });
      if (error) throw new DbError("unavailable");
      return { ok: true as const, profile: await readProfile(db, userId, claims) };
    }),
  );

export const writeSettings = (db: PgClient, userId: string, settings: Settings) =>
  attempt<{ settings: Settings }>(() =>
    withPg(async () => {
      const { error } = await db
        .from("profiles")
        .upsert({ id: userId, settings, updated_at: new Date().toISOString() }, { onConflict: "id" });
      if (error) throw new DbError("unavailable");
      return { ok: true as const, settings };
    }),
  );

/** Export metadata only; the browser assembles paginated records and conversations without truncation. */
export const exportEverything = (db: PgClient, userId: string, claims: Claims) =>
  attempt(() =>
    withPg(async () => ({
      ok: true as const,
      json: JSON.stringify({
        app: "ArogyaSync",
        exportedAt: new Date().toISOString(),
        profile: await readProfile(db, userId, claims),
        checkups: [],
        aiConsultations: [],
      }),
      paginated: true as const,
    })),
  );

export const clearConsultations = (db: PgClient, userId: string) =>
  attempt<{ deleted: number }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("ai_consultations")
        .delete()
        .eq("user_id", userId)
        .select("id");
      if (error) throw new DbError("unavailable");
      return { ok: true as const, deleted: (data ?? []).length };
    }),
  );
