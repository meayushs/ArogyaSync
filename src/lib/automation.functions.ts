import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import {
  insertLabSnapshot,
  loadAutomationPrefs,
  loadLabSnapshots,
  loadWeeklyDigests,
  saveAutomationPrefs,
  saveDriftDismissal,
  shiftAllSchedulesForTimezone,
} from "./automation.server";
import { asPgClient } from "./db.server";
import { ALERT_CHANNELS, extractedBiomarkerSchema } from "./health/automation";
import { dateSchema } from "./health/medications";

export const getAutomationPrefs = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadAutomationPrefs(asPgClient(context.supabase), context.userId));

export const updateAutomationPrefs = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        timezone: z.string().trim().min(1).max(80),
        digestOptIn: z.boolean(),
        alertChannel: z.enum(ALERT_CHANNELS),
        alertTarget: z.string().trim().max(200),
      })
      .strict()
      .parse(d),
  )
  .handler(({ context, data }) =>
    saveAutomationPrefs(asPgClient(context.supabase), context.userId, data),
  );

export const dismissDriftSuggestion = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ slotKey: z.string().trim().min(3).max(120), days: z.number().int().min(1).max(90).default(14) }).strict().parse(d),
  )
  .handler(({ context, data }) =>
    saveDriftDismissal(asPgClient(context.supabase), context.userId, data.slotKey, data.days),
  );

export const applyTimezoneShift = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z.object({ fromTz: z.string().trim().min(1).max(80), toTz: z.string().trim().min(1).max(80) }).strict().parse(d),
  )
  .handler(({ context, data }) =>
    shiftAllSchedulesForTimezone(asPgClient(context.supabase), context.userId, data.fromTz, data.toTz),
  );

export const getWeeklyDigests = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadWeeklyDigests(asPgClient(context.supabase), context.userId));

export const getLabSnapshots = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .handler(({ context }) => loadLabSnapshots(asPgClient(context.supabase), context.userId));

export const saveLabSnapshot = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d) =>
    z
      .object({
        contentHash: z.string().regex(/^[0-9a-f]{64}$/),
        reportDate: dateSchema,
        title: z.string().trim().min(1).max(80),
        sourceName: z.string().trim().max(80).default(""),
        biomarkers: z.array(extractedBiomarkerSchema).min(1).max(80),
      })
      .strict()
      .parse(d),
  )
  .handler(({ context, data }) =>
    insertLabSnapshot(asPgClient(context.supabase), context.userId, data),
  );
