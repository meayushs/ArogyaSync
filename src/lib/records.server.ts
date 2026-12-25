import type { Db } from "mongodb";
import { PAGE_SIZE, cursorFilter, type RecordCursor } from "./production";
import { logEvent } from "./production.server";
import { PANEL_NAMES, checkupSchema, type Checkup, type PanelName } from "./health/rows";
import { profileFromStored, settingsFromStored, type ProfileFields, type Settings } from "./health/profile";
import { MongoError, withDb, type MongoFailure } from "./mongo.server";

// Collections: users { userId, email, createdAt, the health profile fields, settings }, checkups, ai_consultations.
// Every query is filtered by the signed-in user's id, which comes from their verified token.

interface CheckupDoc extends Omit<Checkup, "id" | "recordedAt"> {
  _id: string;
  userId: string;
  recordedAt: Date;
  createdAt: Date;
  updatedAt: Date;
}

export interface UserProfile extends ProfileFields {
  userId: string;
  email: string;
  createdAt: string | null;
  settings: Settings;
}

export type RecordsFailure = MongoFailure | "not_found" | "already_saved";
export type RecordsResult<T> = ({ ok: true } & T) | { ok: false; reason: RecordsFailure };

const checkups = (db: Db) => db.collection<CheckupDoc>("checkups");

function present(doc: CheckupDoc): Checkup {
  return {
    id: doc._id,
    recordedAt: doc.recordedAt.toISOString(),
    source: doc.source,
    panels: doc.panels,
    rawFileName: doc.rawFileName ?? null,
    kind: doc.kind,
    title: doc.title ?? null,
    origin: doc.origin ?? null,
    note: doc.note ?? null,
  };
}

/** Turns a database failure into a result the page can show; anything else is a bug and is rethrown. */
export async function attempt<T extends object>(
  run: () => Promise<RecordsResult<T>>,
): Promise<RecordsResult<T>> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof MongoError) return { ok: false, reason: error.reason };
    throw error;
  }
}

// Wide enough for years of daily watch records, so "All" on Vitals Trends is never cut short.
export async function readCheckups(db: Db, userId: string, limit = 5000) {
  const docs = await checkups(db).find({ userId }).sort({ recordedAt: -1 }).limit(limit).toArray();
  return docs.map(present);
}

interface Claims {
  email?: unknown;
  user_metadata?: unknown;
}

/** Reads the user's profile, creating it from their sign-up details on first use. */
export async function readProfile(db: Db, userId: string, claims: Claims): Promise<UserProfile> {
  const meta =
    typeof claims.user_metadata === "object" && claims.user_metadata !== null
      ? (claims.user_metadata as Record<string, unknown>)
      : {};
  const name = typeof meta["full_name"] === "string" ? meta["full_name"].trim().slice(0, 80) : "";
  const age = Number(meta["age"]);
  const sex = meta["sex"];
  const email = typeof claims.email === "string" ? claims.email : "";
  const doc = await db.collection("users").findOneAndUpdate(
    { userId },
    {
      $set: { email },
      $setOnInsert: {
        userId,
        name,
        ...(Number.isInteger(age) && age > 0 && age < 130 ? { age } : {}),
        ...(sex === "female" || sex === "male" || sex === "other" ? { sex } : {}),
        createdAt: new Date(),
      },
    },
    { upsert: true, returnDocument: "after" },
  );
  const stored: Record<string, unknown> = doc ?? {};
  const fields = profileFromStored(stored);
  return {
    ...fields,
    name: fields.name || name,
    userId,
    email,
    createdAt: stored["createdAt"] instanceof Date ? stored["createdAt"].toISOString() : null,
    settings: settingsFromStored(stored["settings"]),
  };
}

export const loadProfile = (userId: string, claims: Claims) =>
  attempt(() =>
    withDb(async (db) => ({ ok: true as const, profile: await readProfile(db, userId, claims) })),
  );

export const listCheckups = (userId: string, cursor?: RecordCursor | null) =>
  attempt(() => withDb(async db => {
    const docs = await checkups(db).find(cursorFilter(userId, cursor)).sort({ recordedAt: -1, _id: -1 }).limit(PAGE_SIZE + 1).toArray();
    const page = docs.slice(0, PAGE_SIZE);
    const last = page.at(-1);
    return { ok: true as const, checkups: page.map(present), nextCursor: docs.length > PAGE_SIZE && last ? { at: last.recordedAt.toISOString(), id: last._id } : null };
  }));

export const listConsultations = (userId: string, cursor?: RecordCursor | null) =>
  attempt(() => withDb(async db => {
    // Legacy ObjectIds are converted to strings in the DTO, then back for cursor comparison.
    const { ObjectId } = await import("mongodb");
    const filter = { userId, ...(cursor ? { $or: [{ createdAt: { $lt: new Date(cursor.at) } }, { createdAt: new Date(cursor.at), _id: { $lt: new ObjectId(cursor.id) } }] } : {}) };
    const docs = await db.collection("ai_consultations").find(filter, { projection: { prompt: 1, response: 1, createdAt: 1 } }).sort({ createdAt: -1, _id: -1 }).limit(21).toArray();
    const rows = docs.slice(0, 20);
    const last = rows.at(-1);
    return { ok: true as const, conversations: rows.map(d => ({ id: String(d._id), prompt: String(d["prompt"] ?? ""), response: String(d["response"] ?? ""), at: d["createdAt"] instanceof Date ? d["createdAt"].toISOString() : "" })), nextCursor: docs.length > 20 && last && last["createdAt"] instanceof Date ? { at: last["createdAt"].toISOString(), id: String(last._id) } : null };
  }));

export const latestCheckup = (userId: string) =>
  attempt(() =>
    withDb(async (db) => {
      const doc = await checkups(db).find({ userId }).sort({ recordedAt: -1 }).limit(1).next();
      return { ok: true as const, checkup: doc ? present(doc) : null };
    }),
  );

export const insertCheckups = (userId: string, list: Checkup[]) =>
  attempt<{ saved: number }>(() =>
    withDb(async (db) => {
      const now = new Date();
      const docs = list.map(({ id, recordedAt, ...rest }): CheckupDoc => ({
        ...rest,
        _id: id.toLowerCase(),
        userId,
        recordedAt: new Date(recordedAt),
        createdAt: now,
        updatedAt: now,
      }));
      try {
        const res = await checkups(db).insertMany(docs, { ordered: true });
        return { ok: true as const, saved: res.insertedCount };
      } catch (error) {
        if (typeof error === "object" && error !== null && "code" in error && error.code === 11000)
          return { ok: false as const, reason: "already_saved" as const };
        throw error;
      }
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

export const patchCheckup = (userId: string, patch: CheckupPatch) =>
  attempt<{ checkup: Checkup }>(() =>
    withDb(async (db) => {
      const set: Record<string, unknown> = { updatedAt: new Date() };
      const unset: Record<string, ""> = {};
      for (const panel of PANEL_NAMES) {
        for (const [field, value] of Object.entries(patch.panels?.[panel] ?? {})) {
          if (value === null) unset[`panels.${panel}.${field}`] = "";
          else set[`panels.${panel}.${field}`] = value;
        }
      }
      if (patch.recordedAt !== undefined) set["recordedAt"] = new Date(patch.recordedAt);
      if (patch.title !== undefined) set["title"] = patch.title.trim() || null;
      if (patch.note !== undefined) set["note"] = patch.note.trim() || null;
      const doc = await checkups(db).findOneAndUpdate(
        { _id: patch.id.toLowerCase(), userId },
        { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}) },
        { returnDocument: "after" },
      );
      if (!doc) return { ok: false as const, reason: "not_found" as const };
      // A stored record that no longer reads cleanly is reported rather than returned half-formed.
      const checked = checkupSchema.safeParse(present(doc));
      return checked.success
        ? { ok: true as const, checkup: checked.data }
        : { ok: false as const, reason: "unavailable" as const };
    }),
  );

export const removeCheckup = (userId: string, id: string) =>
  attempt<{ deleted: string }>(() =>
    withDb(async (db) => {
      const res = await checkups(db).deleteOne({ _id: id.toLowerCase(), userId });
      return res.deletedCount
        ? { ok: true as const, deleted: id }
        : { ok: false as const, reason: "not_found" as const };
    }),
  );

/** Keeps a KayaSaiyam AI exchange. A failure here is logged and never blocks the answer. */
export async function saveConsultation(userId: string, prompt: string, response: unknown) {
  try {
    await withDb((db) =>
      db
        .collection("ai_consultations")
        .insertOne({
          userId,
          prompt: prompt.slice(0, 4000),
          response: (typeof response === "string" ? response : JSON.stringify(response)).slice(0, 12000),
          createdAt: new Date(),
        }),
    );
  } catch {
    logEvent("error", "consultation", "save_failed");
  }
}

/** Saves the health profile. A field left empty is removed from the document rather than stored as a blank. */
export const writeProfile = (userId: string, claims: Claims, fields: ProfileFields) =>
  attempt<{ profile: UserProfile }>(() =>
    withDb(async (db) => {
      const set: Record<string, unknown> = { updatedAt: new Date() };
      const unset: Record<string, ""> = {};
      for (const [key, value] of Object.entries(fields)) {
        // The picture is only ever written by writeAvatar, after its safety check.
        if (key === "avatar") continue;
        if (value === null || (Array.isArray(value) && value.length === 0)) unset[key] = "";
        else set[key] = value;
      }
      await db
        .collection("users")
        .updateOne(
          { userId },
          { $set: set, ...(Object.keys(unset).length ? { $unset: unset } : {}), $setOnInsert: { userId, createdAt: new Date() } },
          { upsert: true },
        );
      return { ok: true as const, profile: await readProfile(db, userId, claims) };
    }),
  );

/** Sets or removes the profile picture. Called only after the picture has passed its safety check. */
export const writeAvatar = (userId: string, claims: Claims, avatar: string | null) =>
  attempt<{ profile: UserProfile }>(() =>
    withDb(async (db) => {
      await db
        .collection("users")
        .updateOne(
          { userId },
          { ...(avatar ? { $set: { avatar, updatedAt: new Date() } } : { $set: { updatedAt: new Date() }, $unset: { avatar: "" } }), $setOnInsert: { userId, createdAt: new Date() } },
          { upsert: true },
        );
      return { ok: true as const, profile: await readProfile(db, userId, claims) };
    }),
  );

export const writeSettings = (userId: string, settings: Settings) =>
  attempt<{ settings: Settings }>(() =>
    withDb(async (db) => {
      await db
        .collection("users")
        .updateOne({ userId }, { $set: { settings, updatedAt: new Date() }, $setOnInsert: { userId, createdAt: new Date() } }, { upsert: true });
      return { ok: true as const, settings };
    }),
  );

function parsed(text: unknown): unknown {
  if (typeof text !== "string") return null;
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Everything kept about this user, for their own backup file. */
export const exportEverything = (userId: string, claims: Claims) =>
  attempt(() =>
    withDb(async (db) => {
      const [profile, list, talks] = await Promise.all([
        readProfile(db, userId, claims),
        readCheckups(db, userId, 5000),
        db.collection("ai_consultations").find({ userId }).sort({ createdAt: -1 }).limit(2000).toArray(),
      ]);
      return {
        ok: true as const,
        // Built as text here so the answers, whatever their shape, travel as one plain value.
        json: JSON.stringify(
          {
            app: "ArogyaSync",
            exportedAt: new Date().toISOString(),
            profile,
            checkups: list,
            aiConsultations: talks.map((t) => ({
              prompt: typeof t["prompt"] === "string" ? t["prompt"] : "",
              response: parsed(t["response"]),
              createdAt: t["createdAt"] instanceof Date ? t["createdAt"].toISOString() : null,
            })),
          },
          null,
          2,
        ),
      };
    }),
  );

export const clearConsultations = (userId: string) =>
  attempt<{ deleted: number }>(() =>
    withDb(async (db) => {
      const res = await db.collection("ai_consultations").deleteMany({ userId });
      return { ok: true as const, deleted: res.deletedCount };
    }),
  );
