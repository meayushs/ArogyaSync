import { DbError, pgErrorCode, withPg, type PgClient } from "./db.server";
import { resolveAccessibleProfileId } from "./family.server";
import type { CreateTimelineEventInput, TimelineEvent } from "./health/timeline-markers";
import { attempt } from "./records.server";

interface TimelineRow {
  id: string;
  kind: TimelineEvent["kind"];
  label: string;
  detail: string;
  event_date: string;
  medication_id: string | null;
}

const isMissingTable = (err: unknown) => {
  const code = pgErrorCode(err);
  return code === "42P01" || code === "PGRST205";
};

const present = (r: TimelineRow): TimelineEvent => ({
  id: r.id,
  kind: r.kind,
  label: r.label,
  detail: r.detail ?? "",
  eventDate: r.event_date,
  medicationId: r.medication_id,
});

export const loadTimelineEvents = (db: PgClient, userId: string, profileId?: string | null) =>
  attempt<{ events: TimelineEvent[] }>(() =>
    withPg(async () => {
      const resolved = await resolveAccessibleProfileId(db, userId, profileId).catch(() => null);
      let query = db
        .from("timeline_events")
        .select("id, kind, label, detail, event_date, medication_id")
        .order("event_date", { ascending: true })
        .limit(200);
      query = resolved ? query.eq("profile_id", resolved) : query.eq("user_id", userId);
      const { data, error } = await query;
      if (error) {
        if (isMissingTable(error)) return { ok: true as const, events: [] };
        throw new DbError("unavailable");
      }
      return { ok: true as const, events: ((data ?? []) as TimelineRow[]).map(present) };
    }),
  );

export const insertTimelineEvent = (
  db: PgClient,
  userId: string,
  input: CreateTimelineEventInput,
) =>
  attempt<{ event: TimelineEvent }>(() =>
    withPg(async () => {
      const resolved = await resolveAccessibleProfileId(db, userId, input.profileId);
      if (!resolved) throw new DbError("unavailable");
      const { data, error } = await db
        .from("timeline_events")
        .insert({
          user_id: userId,
          profile_id: resolved,
          medication_id: input.medicationId ?? null,
          kind: input.kind,
          label: input.label.trim(),
          detail: input.detail.trim(),
          event_date: input.eventDate,
        })
        .select("id, kind, label, detail, event_date, medication_id")
        .single();
      if (error || !data) throw new DbError("unavailable");
      return { ok: true as const, event: present(data as TimelineRow) };
    }),
  );

export const removeTimelineEvent = (db: PgClient, userId: string, id: string) =>
  attempt<{ deletedId: string }>(() =>
    withPg(async () => {
      const { data, error } = await db
        .from("timeline_events")
        .delete()
        .eq("id", id)
        .eq("user_id", userId)
        .select("id");
      if (error) throw new DbError("unavailable");
      return data && data.length > 0
        ? { ok: true as const, deletedId: id }
        : { ok: false as const, reason: "not_found" as const };
    }),
  );
