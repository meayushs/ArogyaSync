import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { asPgClient } from "./db.server";
import { medicationSchema, doseActionSchema, dateSchema, reminderSettingsSchema } from "./health/medications";
import { assertSafeKeys } from "./production";
import { deduplicate, invalidateReadCache } from "./production.server";
import { loadCare, putMedication, dropMedication, logDose, careExportPage } from "./care.server";

export const getDailyCare = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ date: dateSchema }).strict().parse(d))
  .handler(({ context, data }) => loadCare(asPgClient(context.supabase), context.userId, data.date));

export const saveMedication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return medicationSchema.parse(d);
  })
  .handler(({ context, data }) =>
    deduplicate(context.userId, "medication-save", data, async () => {
      const r = await putMedication(asPgClient(context.supabase), context.userId, data);
      if (r.ok) await invalidateReadCache(context.userId);
      return r;
    }),
  );

export const deleteMedication = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => z.object({ id: z.string().uuid() }).strict().parse(d))
  .handler(({ context, data }) =>
    deduplicate(context.userId, "medication-delete", data, async () => {
      const r = await dropMedication(asPgClient(context.supabase), context.userId, data.id);
      if (r.ok) await invalidateReadCache(context.userId);
      return r;
    }),
  );

export const recordDose = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => doseActionSchema.parse(d))
  .handler(({ context, data }) =>
    deduplicate(context.userId, "dose-log", data, async () => {
      const r = await logDose(asPgClient(context.supabase), context.userId, data);
      if (r.ok) await invalidateReadCache(context.userId);
      return r;
    }),
  );

export const saveReminders = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => reminderSettingsSchema.parse(d))
  .handler(({ context, data }) =>
    deduplicate(context.userId, "reminder-settings", data, async () => {
      const db = asPgClient(context.supabase);
      const { error } = await db
        .from("profiles")
        .upsert({ id: context.userId, reminders: data, updated_at: new Date().toISOString() }, { onConflict: "id" });
      if (error) return { ok: false as const, reason: "unavailable" as const };
      return { ok: true as const };
    }),
  );

export const getCareExport = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        collection: z.enum(["medications", "medication_logs"]),
        cursor: z.string().max(180).regex(/^[a-zA-Z0-9:_-]+$/).optional(),
      })
      .strict()
      .parse(d),
  )
  .handler(({ context, data }) =>
    careExportPage(asPgClient(context.supabase), context.userId, data.collection, data.cursor),
  );
