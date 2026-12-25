import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { assertSafeKeys, pageSchema } from "./production";
import { cachedRead, deduplicate, invalidateReadCache } from "./production.server";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { eraseAccount } from "./account.server";
import { profileFieldsSchema, settingsSchema } from "./health/profile";
import { PANEL_NAMES, checkupSchema } from "./health/rows";
import {
  clearConsultations,
  exportEverything,
  insertCheckups,
  latestCheckup,
  listCheckups,
  listConsultations,
  loadProfile,
  patchCheckup,
  removeCheckup,
  writeProfile,
  writeSettings,
} from "./records.server";

// The MongoDB API. Every function needs a signed-in user and only ever touches that user's documents.
// Each returns { ok: false, reason } when the database cannot be reached, so the page can say so.

const id = z.object({ id: z.string().uuid() }).strict();
const field = z.string().regex(/^[A-Za-z][A-Za-z0-9_]{0,39}$/);
const edits = z.record(field, z.number().finite().nullable());

export const getProfile = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadProfile(context.userId, context.claims));

export const getCheckups = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => pageSchema.parse(d))
  .handler(({ context, data }) => cachedRead(context.userId, JSON.stringify(data ?? {}), () => listCheckups(context.userId, data?.cursor)));

export const getConsultations = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => pageSchema.parse(d))
  .handler(({ context, data }) => listConsultations(context.userId, data?.cursor));

export const getLatestCheckup = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => latestCheckup(context.userId));

export const saveCheckups = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => { assertSafeKeys(d); return z.object({ checkups: z.array(checkupSchema).min(1).max(200) }).strict().parse(d); })
  .handler(({ data, context }) => deduplicate(context.userId, "save-checkups", data, async () => { const result = await insertCheckups(context.userId, data.checkups); if (result.ok) await invalidateReadCache(context.userId); return result; }));

export const editCheckup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => {
    assertSafeKeys(d);
    return id
      .extend({
        panels: z
          .object(
            Object.fromEntries(PANEL_NAMES.map((p) => [p, edits.optional()])) as Record<
              (typeof PANEL_NAMES)[number],
              z.ZodOptional<typeof edits>
            >,
          )
          .optional(),
        recordedAt: z.string().datetime().optional(),
        title: z.string().max(120).optional(),
        note: z.string().max(200).optional(),
      })
      .strict()
      .refine(
        (p) =>
          p.panels !== undefined ||
          p.recordedAt !== undefined ||
          p.title !== undefined ||
          p.note !== undefined,
        "Nothing to change",
      )
      .parse(d);
  })
  .handler(({ data, context }) => deduplicate(context.userId, "edit-checkup", data, async () => { const result = await patchCheckup(context.userId, data); if (result.ok) await invalidateReadCache(context.userId); return result; }));

export const deleteCheckup = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => id.parse(d))
  .handler(({ data, context }) => deduplicate(context.userId, "delete-checkup", data, async () => { const result = await removeCheckup(context.userId, data.id); if (result.ok) await invalidateReadCache(context.userId); return result; }));

export const updateProfile = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => { assertSafeKeys(d); return profileFieldsSchema.strict().parse(d); })
  .handler(({ data, context }) => deduplicate(context.userId, "profile", data, async () => { const result = await writeProfile(context.userId, context.claims, data); if (result.ok) await invalidateReadCache(context.userId); return result; }));

export const updateSettings = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) => { assertSafeKeys(d); return settingsSchema.strict().parse(d); })
  .handler(({ data, context }) => deduplicate(context.userId, "settings", data, async () => { const result = await writeSettings(context.userId, data); if (result.ok) await invalidateReadCache(context.userId); return result; }));

export const exportMyData = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => exportEverything(context.userId, context.claims));

export const clearAiHistory = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => clearConsultations(context.userId));

// Removes the caller's own account. The id comes from their verified token only; nothing is read from the request.
export const deleteAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => eraseAccount(context.userId));
